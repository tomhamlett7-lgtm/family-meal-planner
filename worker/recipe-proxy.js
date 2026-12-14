// Recipe helper: a tiny free Cloudflare Worker.
//
// WHY: browsers don't let our app download other websites directly. This helper fetches
// the recipe page for us and sends back ONLY the recipe (name, serves, ingredients, steps)
// that the website itself publishes for search engines ("schema.org Recipe" data).
// It never sends back the full page, so it's useless as a general web proxy.
//
// SETUP: see README.md → "Website recipe import: one-off setup". You paste this whole
// file into the Cloudflare dashboard.

// Only our app may use this helper from a browser.
const ALLOWED_ORIGINS = [
  'https://tomhamlett7-lgtm.github.io',
  'http://localhost:8000', // for testing on your computer
];
const MAX_BYTES = 3_000_000; // ignore pages bigger than ~3 MB
const TIMEOUT_MS = 10_000;

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') ?? '';
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return reply({ error: 'bad-request' }, 405, cors);
    if (!ALLOWED_ORIGINS.includes(origin)) return reply({ error: 'not-allowed' }, 403, cors);

    const target = checkTargetUrl(new URL(request.url).searchParams.get('url'));
    if (!target) return reply({ error: 'bad-url' }, 400, cors);

    let html;
    try {
      const res = await fetch(target, {
        headers: { 'User-Agent': 'FamilyMealsRecipeImport/1.0', Accept: 'text/html' },
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return reply({ error: 'site-error', status: res.status }, 502, cors);
      html = await readLimited(res, MAX_BYTES);
    } catch {
      return reply({ error: 'unreachable' }, 502, cors);
    }

    const recipe = extractRecipe(html);
    if (!recipe) return reply({ error: 'no-recipe' }, 404, cors);
    return reply({ recipe: { ...recipe, url: target } }, 200, cors);
  },
};

function reply(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function readLimited(res, max) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel(); break; }
    chunks.push(value);
  }
  return new TextDecoder().decode(concat(chunks));
}
function concat(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let i = 0;
  for (const c of chunks) { out.set(c, i); i += c.length; }
  return out;
}

// Only normal public web addresses: no "localhost", no bare IP addresses, no odd ports.
export function checkTargetUrl(raw) {
  let u;
  try { u = new URL(String(raw ?? '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '80' && u.port !== '443') return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return null; // IP addresses
  return u.toString();
}

// ---------- Finding the recipe in the page ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°' };
export function cleanText(s) {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const isRecipe = o => o && typeof o === 'object' &&
  (o['@type'] === 'Recipe' || (Array.isArray(o['@type']) && o['@type'].includes('Recipe')));

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (isRecipe(node)) return node;
  const kids = Array.isArray(node) ? node : [node['@graph'], node.mainEntity, node.mainEntityOfPage, node.itemListElement];
  for (const k of kids) {
    const found = findRecipe(k, depth + 1);
    if (found) return found;
  }
  return null;
}

function steps(instr) {
  if (!instr) return [];
  if (typeof instr === 'string') {
    return instr.split(/\n+|(?<=\.)\s+(?=\d+\.\s)/).map(cleanText).filter(Boolean);
  }
  if (Array.isArray(instr)) return instr.flatMap(steps);
  if (typeof instr === 'object') {
    if (instr.itemListElement) return steps(instr.itemListElement); // HowToSection
    return steps(instr.text ?? instr.name ?? '');                    // HowToStep
  }
  return [];
}

// HTML page -> { name, yield, ingredients: [text], instructions: [text] } or null
export function extractRecipe(html) {
  const blocks = String(html).matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of blocks) {
    let data;
    try { data = JSON.parse(body.trim()); } catch {
      try { data = JSON.parse(body.trim().replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; }
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.ingredients ?? [])
      .map(cleanText).filter(Boolean);
    if (!ingredients.length) continue;
    const y = r.recipeYield;
    return {
      name: cleanText(r.name),
      yield: Array.isArray(y) ? y.map(cleanText) : cleanText(y),
      ingredients: ingredients.slice(0, 100),
      instructions: steps(r.recipeInstructions).slice(0, 60),
    };
  }
  return null;
}
