// Turning recipe text (pasted, read from a photo, or from a website) into a recipe
// for the family to CHECK. No screens here, so it can be tested.
//
// Rules:
// - Never guess unit conversions. oz and lb convert exactly to grams (they're defined
//   that way). Cups and fl oz are different sizes in the UK and US, so they're left
//   blank for a person to pick, with a warning.
// - If something's unclear, leave it for the person and say so in `warnings`.

import { normaliseName } from './shopping.js';

// What people write -> our unit ids.
const UNIT_WORDS = {
  g: 'g', gram: 'g', grams: 'g', gr: 'g', grm: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  ml: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  l: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l', ltr: 'l',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  // common photo-reading slips
  thsp: 'tbsp', tblsp: 'tbsp', tbsn: 'tbsp', tsn: 'tsp', isp: 'tsp',
  clove: 'clove', cloves: 'clove',
  tin: 'tin', tins: 'tin', can: 'tin', cans: 'tin',
  pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack', pkt: 'pack',
  pinch: 'pinch', pinches: 'pinch',
};
// Exact by definition (international avoirdupois): 1 oz = 28.349523125 g, 1 lb = 453.59237 g.
const EXACT_TO_GRAMS = { oz: 28.349523125, ounce: 28.349523125, ounces: 28.349523125, lb: 453.59237, lbs: 453.59237, pound: 453.59237, pounds: 453.59237 };
// Different sizes in different countries: never guessed.
const AMBIGUOUS = ['cup', 'cups', 'fl oz', 'fl. oz', 'fluid ounce', 'fluid ounces', 'pint', 'pints', 'stick', 'sticks', 'handful', 'handfuls', 'bunch', 'bunches', 'slice', 'slices', 'dash', 'splash', 'knob', 'sprig', 'sprigs'];

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅕': 0.2 };
const NUM = String.raw`(?:\d+\s*[½¼¾⅓⅔⅛⅕]|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:\.\d+)?|\.\d+|[½¼¾⅓⅔⅛⅕])`;

export function numberFrom(text) {
  const s = text.trim();
  let m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛⅕])$/);
  if (m) return Number(m[1]) + FRACTIONS[m[2]];
  if (FRACTIONS[s] !== undefined) return FRACTIONS[s];
  m = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (m) return Number(m[3]) === 0 ? null : (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3]);
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return Number(s);
  return null;
}

const tidy = n => String(Math.round(n * 100) / 100);
const capitalise = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Clean an ingredient name: "finely chopped onions, peeled (about 2)" -> "onions"
function cleanName(raw) {
  let s = raw
    .replace(/\([^)]*\)/g, ' ')            // (notes in brackets)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(of|x)\s+/i, '')
    .replace(/^(a|an)\s+/i, '');
  s = s.split(/\s*[,;]\s*|\s+[-–]\s+/)[0];   // drop ", finely chopped" / " - to serve"
  // Drop describing words at the start ("large finely chopped onion" -> "onion"), but keep
  // words that are part of what you buy ("chopped tomatoes", "grated parmesan").
  const DESCRIBING = /^(large|medium|small|big|fresh|freshly|ripe|good-quality|(?:finely|roughly|thinly|freshly)\s+\w+)\s+/i;
  while (DESCRIBING.test(s)) s = s.replace(DESCRIBING, '');
  return capitalise(s.trim());
}

// One ingredient line -> { name, amount (text for the form), unit, warning? }
export function parseIngredientLine(line, knownNames = []) {
  let s = line.replace(/^[\s•·*▢☐▪◦●○✓✔‘’'"|_-]+/, '').replace(/\s+/g, ' ').trim();
  const out = { name: '', amount: '', unit: '', warning: null, original: s };
  if (!s) return null;

  // "to taste", "for frying", or no number at all -> "as needed"
  const numStart = s.match(new RegExp(`^(${NUM})(?:\\s*(?:-|–|to)\\s*(${NUM}))?\\s*`));
  if (!numStart) {
    out.name = cleanName(s.replace(/\b(to taste|to serve|for frying|for greasing|as needed|optional)\b.*$/i, ''));
    if (!out.name) return null;
    return finish(out, knownNames);
  }

  let amount = numberFrom(numStart[1]);
  if (numStart[2]) {
    // A range like "2-3": use the larger amount so the shopping list has enough.
    const hi = numberFrom(numStart[2]);
    if (hi !== null) { out.warning = `“${s}”: used ${tidy(hi)} (the larger amount).`; amount = hi; }
  }
  let rest = s.slice(numStart[0].length);

  // "2 x 400g tins chopped tomatoes" -> 2 tins
  const times = rest.match(new RegExp(`^(?:xx?|×)\\s*${NUM}\\s*(g|ml|kg|l)\\b\\s*`, 'i'));
  if (times) rest = rest.slice(times[0].length);

  // Exact imperial weights: convert to grams.
  const imp = rest.match(/^(oz|ounces?|lbs?|pounds?)\b\.?\s*/i);
  if (imp) {
    out.amount = tidy(amount * EXACT_TO_GRAMS[imp[1].toLowerCase()]);
    out.unit = 'g';
    out.name = cleanName(rest.slice(imp[0].length));
    return finish(out, knownNames);
  }

  // Cups, fl oz, pints…: leave the unit blank, never guess.
  const amb = AMBIGUOUS.find(w => new RegExp(`^${w.replace('.', '\\.')}\\b`, 'i').test(rest));
  if (amb) {
    out.amount = tidy(amount);
    out.unit = '';
    out.name = cleanName(rest.slice(amb.length));
    out.warning = `“${s}”: ${amb} isn’t a fixed size, so pick a unit yourself.`;
    return finish(out, knownNames);
  }

  // Our units, written any common way ("tbsp", "tablespoons", "400g").
  const unitMatch = rest.match(/^([A-Za-z]+)\.?(?=\s|$|[^A-Za-z])\s*/);
  const unitWord = unitMatch?.[1];
  const unit = unitWord && UNIT_WORDS[unitWord.toLowerCase()];
  // "400g tin butter beans" = one 400 g tin: count the tin (that's what you buy).
  const container = unit && ['g', 'kg', 'ml', 'l'].includes(unit) &&
    rest.slice(unitMatch[0].length).match(/^(tins?|cans?|packs?|packets?)\b\s*/i);
  if (container) {
    out.amount = '1';
    out.unit = UNIT_WORDS[container[1].toLowerCase()];
    out.name = cleanName(rest.slice(unitMatch[0].length + container[0].length));
    if (!out.name) return null;
    return finish(out, knownNames);
  }
  if (unit) {
    out.amount = tidy(amount);
    out.unit = unit;
    out.name = cleanName(rest.slice(unitMatch[0].length));
    if (!out.name) return null;
    return finish(out, knownNames);
  }

  // Just a number: "2 onions", "3 eggs" -> whole items.
  out.amount = tidy(amount);
  out.unit = 'whole';
  out.name = cleanName(rest);
  if (!out.name) return null;
  return finish(out, knownNames);
}

// If the family already uses a name for this food (e.g. "Onion" for "onions"), use theirs
// so the shopping list adds them up. Only when it matches one of THEIR names.
function finish(out, knownNames) {
  const n = normaliseName(out.name);
  const variants = [n, n.replace(/es$/, ''), n.replace(/s$/, '')];
  const match = knownNames.find(k => variants.includes(normaliseName(k)));
  if (match) out.name = match;
  return out;
}

// "Serves 4", "Makes 6 portions", "4 servings", "Feeds 4-6" -> number (null if not found)
export function parseServes(text) {
  if (text === null || text === undefined) return null;
  if (Array.isArray(text)) {
    for (const t of text) { const n = parseServes(t); if (n !== null) return n; }
    return null;
  }
  const s = String(text);
  const m = s.match(/(?:serves|servings?|makes|feeds|portions?|yield(?:s)?)\s*:?\s*(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/i)
    ?? s.match(/(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(?:servings?|portions?|people|persons)/i)
    ?? s.match(/^\s*(\d+)\s*$/);
  if (!m) return null;
  const n = Number(m[2] ?? m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : null;
}

// ---------------------------------------------------------------------------------------
// Sorting a whole recipe's text into name / ingredients / method / left out.
//
// Cookbook pages are messy: an intro, "Prep 10 mins", page numbers, sentences wrapped
// over several lines, sometimes no headings at all. So we work in PARAGRAPHS (blocks of
// lines with a blank line between), not single lines:
// - a block that's mostly "amount + food" lines is an ingredient list;
// - a block of sentences is joined back up into steps;
// - sentences BEFORE the ingredients are the intro and are left out (unless they read
//   like a step, e.g. "Preheat the oven…").
// The person always sees the result sorted into boxes and can move things.

const INGREDIENT_HEADING = /^(ingredients?|you(?:'|’)ll need|you will need|what you need)\s*:?$/i;
const METHOD_HEADING = /^(method|instructions?|directions?|steps?|preparation|how to make( it)?)\s*:?$/i;
const TIME_LINE = /^(prep(aration)?|cook(ing)?|total|ready in|takes|time|difficulty|hands[- ]on|active|oven)\b[^.]{0,40}\b(mins?|minutes?|hrs?|hours?|easy|medium|hard)\b|^(prep|cook|total)\s*(time)?\s*:/i;
const SUBHEADING = /^(for the|to serve|to finish|to garnish|for serving)\b.{0,30}:?$/i;
const isAmountLine = l => new RegExp(`^[\\s•·*▢☐▪◦●○✓✔-]*${NUM}`).test(l);
const looksLikeStepNumber = l => /^\s*(step\s*)?\d{1,2}\s*[.)]\s+\S/i.test(l) || /^\s*step\s*\d{1,2}\b/i.test(l);
// "200g", "2 tbsp", "½": an amount with no food after it (ingredients laid out as a table).
const AMOUNT_ONLY = new RegExp(`^${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?\\s*([A-Za-z]{1,12}\\.?)?$`);
const isAmountOnly = l => {
  const m = l.match(AMOUNT_ONLY);
  if (!m) return false;
  const w = m[1]?.replace('.', '').toLowerCase();
  return !w || w in UNIT_WORDS || w in EXACT_TO_GRAMS || AMBIGUOUS.includes(w);
};
// Words that start a cooking step: catches the method even if it comes before the ingredients.
const STEP_START = /^(preheat|pre-heat|heat|warm|put|place|add|mix|stir|cook|fry|bake|roast|boil|bring|simmer|melt|whisk|beat|combine|cut|chop|slice|dice|peel|pour|remove|meanwhile|tip|toss|blitz|blend|drain|line|grease|make|transfer|spoon|scatter|sprinkle|season|serve|cream|fold|rub|lay|leave|return|divide|finish|turn|reduce|pop|set|using|use|in a|in the|once|when|while|first|next|then|finally|to make|rinse|wash|soak|marinate|grill|toast|spread|brush|cover|knead|roll|shape|crack|squeeze|grate|halve|quarter|trim|arrange|stuff|wrap|dust|press|pulse|sift|lightly|gently|carefully)\b/i;
const endsSentence = l => /[.!?:]["”’)]?$/.test(l);
const wordCount = l => l.split(/\s+/).filter(Boolean).length;
const letters = l => (l.match(/[A-Za-z]/g) ?? []).length;

// Junk from photos: stray marks, page numbers, "~ = ,".
function isJunk(line, paragraphSize) {
  const alnum = (line.match(/[A-Za-z0-9½¼¾⅓⅔⅛]/g) ?? []).length;
  if (alnum < 2 && !/^[½¼¾⅓⅔⅛\d]$/.test(line)) return true;
  if (alnum / line.replace(/\s/g, '').length < 0.5) return true;
  if (paragraphSize === 1 && /^(page\s*)?\d{1,3}$/i.test(line)) return true; // a page number on its own
  return false;
}

// 'step' (numbered), 'amt' (starts with an amount), 'prose' (a sentence) or 'short'.
function lineType(l) {
  if (looksLikeStepNumber(l)) return 'step';
  if (isAmountLine(l)) return 'amt';
  if (endsSentence(l) && wordCount(l) >= 3) return 'prose';
  if (l.length >= 55 || wordCount(l) >= 8) return 'prose';
  return 'short';
}

// Join a wrapped sentence back together ("Heat the oil in a" + "large pan.").
const joinWrapped = lines => lines.reduce((acc, l) => {
  if (!acc) return l;
  if (/[A-Za-z]-$/.test(acc) && /^[a-z]/.test(l)) return acc.slice(0, -1) + l; // hyphen at line end
  return `${acc} ${l}`;
}, '');

// A prose block -> steps (a new step starts at each "1." / "Step 2").
function toSteps(lines) {
  const steps = [];
  let cur = [];
  const numbered = lines.some(looksLikeStepNumber);
  for (const l of lines) {
    // New step at "1." / "Step 2", or where a line ended a sentence and the next starts a new
    // one with a cooking word (steps typed one per line).
    const prev = cur[cur.length - 1];
    const newStep = looksLikeStepNumber(l) || (!numbered && prev && endsSentence(prev) && STEP_START.test(l));
    if (newStep && cur.length) { steps.push(joinWrapped(cur)); cur = []; }
    cur.push(l);
  }
  if (cur.length) steps.push(joinWrapped(cur));
  return steps;
}

// An ingredient block -> one line per ingredient (joining wrapped ones:
// "2 tbsp olive oil, plus extra for" + "drizzling").
function toIngredientLines(lines) {
  const out = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    const open = prev && (prev.split('(').length > prev.split(')').length);
    if (prev && !isAmountLine(l) && (open || /(,|-|–|\band|\bor|\bfor|\bplus|\bof|\bwith)$/i.test(prev))) {
      out[out.length - 1] = `${prev} ${l}`;
    } else out.push(l);
  }
  return out;
}

// Split one block into pieces of the same kind. Most blocks are one piece; text pasted
// with no blank lines (e.g. copied from a phone photo) needs splitting line by line.
function splitBlock(lines) {
  const types = lines.map(lineType);
  const amt = types.filter(t => t === 'amt').length;
  const prose = types.filter(t => t === 'prose' || t === 'step').length;
  if (!amt && !prose) return [{ kind: 'short', lines }];
  if (!amt && !types.includes('step') && lines.length > 1 && prose >= lines.length / 2) return [{ kind: 'prose', lines }];
  if (amt >= lines.length * 0.6 && !types.includes('step') && types.filter(t => t === 'prose').length <= 1) {
    return [{ kind: 'list', lines }];
  }
  const pieces = [];
  let cur = null;
  lines.forEach((l, i) => {
    const t = types[i];
    const last = cur?.lines[cur.lines.length - 1];
    if (t === 'step') cur = null;
    else if (cur?.kind === 'prose' && !endsSentence(last)) { cur.lines.push(l); return; } // wrapped sentence
    if (t === 'step' || t === 'prose') {
      if (cur?.kind === 'prose' && t === 'prose') { cur.lines.push(l); return; }
      cur = { kind: 'prose', lines: [l] }; pieces.push(cur); return;
    }
    if (t === 'amt') {
      if (cur?.kind === 'list') { cur.lines.push(l); return; }
      cur = { kind: 'list', lines: [l] }; pieces.push(cur); return;
    }
    // short line
    if (cur?.kind === 'list' && !SUBHEADING.test(l)) { cur.lines.push(l); return; }
    if (cur?.kind === 'short') { cur.lines.push(l); return; }
    cur = { kind: 'short', lines: [l] }; pieces.push(cur);
  });
  return pieces;
}

// Ingredients printed as a table come out as a block of amounts, then a block of foods.
function zipTables(pieces) {
  for (let i = 0; i < pieces.length - 1; i++) {
    const a = pieces[i];
    const b = pieces[i + 1];
    if (a.kind !== 'prose' && a.lines.length >= 2 && a.lines.every(isAmountOnly) &&
        b.kind !== 'prose' && b.lines.length === a.lines.length && !b.lines.some(isAmountLine)) {
      pieces.splice(i, 2, { kind: 'list', lines: a.lines.map((x, k) => `${x} ${b.lines[k]}`) });
    }
  }
  return pieces;
}

// text -> { name, serves, ingredients: [lines], method: 'text', leftOut: [lines] }
// hints.title: the recipe name if we already know it (e.g. the biggest words in a photo).
export function sortRecipeText(text, hints = {}) {
  const blocks = String(text ?? '').replace(/\r/g, '').split(/\n\s*\n/)
    .map(b => b.split('\n').map(l => l.replace(/\s+/g, ' ').trim().replace(/^[‘’'"“”|_~]+\s*(?=[A-Za-z0-9])/, '')).filter(Boolean))
    .filter(b => b.length);

  let name = hints.title ? hints.title.replace(/\s+/g, ' ').trim() : '';
  let titleToSkip = name ? normaliseName(name) : '';
  let serves = null;
  const leftOut = [];
  const ingredients = [];
  const steps = [];

  // 1. Pull out headings, "Serves 4", times and junk; headings also split blocks.
  const pieces = []; // { kind, lines, forced: 'ingredients' | 'method' | null }
  let forced = null;
  for (const block of blocks) {
    let run = [];
    const flush = () => { if (run.length) for (const p of splitBlock(run)) pieces.push({ ...p, forced }); run = []; };
    for (const line of block) {
      if (isJunk(line, block.length)) continue;
      if (titleToSkip && normaliseName(line) && titleToSkip.includes(normaliseName(line))) {
        titleToSkip = titleToSkip.replace(normaliseName(line), '').trim();
        continue;
      }
      if (INGREDIENT_HEADING.test(line)) { flush(); forced = 'ingredients'; continue; }
      if (METHOD_HEADING.test(line)) { flush(); forced = 'method'; continue; }
      if (line.length < 60 && /serves|servings|makes|feeds|portions|yield/i.test(line)) {
        const sv = parseServes(line);
        if (sv !== null) { if (serves === null) serves = sv; continue; }
      }
      if (TIME_LINE.test(line) && line.length < 70) { leftOut.push(line); continue; }
      run.push(line);
    }
    flush();
  }
  zipTables(pieces);

  // 2. The name: the first short line before any ingredients (if not known already).
  if (!name) {
    for (const p of pieces) {
      if (p.kind === 'list' || p.forced) break;
      const i = p.kind === 'short' ? p.lines.findIndex(l => letters(l) >= 3 && !SUBHEADING.test(l) && l.length <= 70) : -1;
      if (i >= 0) {
        name = p.lines[i];
        leftOut.push(...p.lines.slice(0, i));
        p.lines = p.lines.slice(i + 1);
        break;
      }
    }
  }

  // 3. Everything else, in reading order.
  let seenList = false;
  let methodStarted = false;
  let last = null;
  for (const p of pieces) {
    if (!p.lines.length) continue;
    const zone = p.forced === 'method' ? 'method' : p.forced === 'ingredients' && !methodStarted ? 'ingredients' : null;
    if (zone === 'method') {
      steps.push(...(p.kind === 'list' || p.kind === 'short' ? p.lines : toSteps(p.lines)));
      methodStarted = true; last = 'method'; continue;
    }
    if (p.kind === 'list') {
      for (const l of toIngredientLines(p.lines)) (SUBHEADING.test(l) ? leftOut : ingredients).push(l);
      seenList = true; last = 'ingredients'; continue;
    }
    if (p.kind === 'prose') {
      const isStep = looksLikeStepNumber(p.lines[0]) || STEP_START.test(p.lines[0]);
      if (zone === 'ingredients' || seenList || isStep || methodStarted) {
        steps.push(...toSteps(p.lines)); methodStarted = true; last = 'method';
      } else { leftOut.push(joinWrapped(p.lines)); last = 'intro'; } // the intro
      continue;
    }
    // Short lines: subheadings are left out; otherwise they belong to whatever they follow
    // (e.g. "Salt and pepper" after the ingredient list).
    for (const l of p.lines) {
      if (SUBHEADING.test(l) || /:$/.test(l)) leftOut.push(l);
      else if (zone === 'ingredients' || (last === 'ingredients' && !endsSentence(l))) ingredients.push(l);
      else if (last === 'method') steps.push(l);
      else leftOut.push(l);
    }
  }

  return { name, serves, ingredients, method: steps.join('\n'), leftOut };
}

// Sorted boxes (as the person left them) -> { name, serves, ingredients, method, warnings }
export function recipeFromSorted(sorted, knownNames = []) {
  const warnings = [];
  const ingredients = [];
  const lines = Array.isArray(sorted.ingredients) ? sorted.ingredients : String(sorted.ingredients ?? '').split('\n');
  for (const l of lines) {
    const ing = parseIngredientLine(l, knownNames);
    if (!ing) continue;
    if (ing.warning) warnings.push(ing.warning);
    ingredients.push({ name: ing.name, amount: ing.amount, unit: ing.unit });
  }
  const name = String(sorted.name ?? '').trim();
  if (!name) warnings.push('Couldn’t spot the recipe name: please add it.');
  if (sorted.serves == null) warnings.push('Couldn’t spot how many it feeds: we’ve put 4, please check.');
  if (!ingredients.length) warnings.push('Couldn’t spot any ingredients: please add them.');
  return {
    name: capitalise(name),
    serves: sorted.serves ?? 4,
    ingredients,
    method: String(sorted.method ?? '').split('\n').map(l => l.trim()).filter(Boolean).join('\n'),
    warnings,
  };
}

// Whole recipe text -> { name, serves, ingredients, method, warnings } in one go.
export function parseRecipeText(text, knownNames = []) {
  return recipeFromSorted(sortRecipeText(text), knownNames);
}

// Recipe data from a website (schema.org "Recipe", via our helper server) -> same shape.
// Websites already label the parts, so no sorting is needed.
export function recipeFromWebData(web, knownNames = []) {
  const parsed = recipeFromSorted({
    name: web.name ?? '',
    serves: 0, // worked out below
    ingredients: web.ingredients ?? [],
    method: (web.instructions ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n'),
  }, knownNames);
  let serves = parseServes(web.yield);
  if (serves === null) {
    // Websites often say "12 squares" or "1 loaf": use the number, but ask them to check.
    const said = [web.yield].flat().find(y => /^\s*\d+/.test(String(y ?? '')));
    const n = said ? parseInt(said, 10) : NaN;
    if (n >= 1 && n <= 50) {
      serves = n;
      parsed.warnings.push(`The website says it makes “${String(said).trim()}”: we’ve put ${n} portions, please check.`);
    } else {
      parsed.warnings.push('Couldn’t spot how many it feeds: we’ve put 4, please check.');
    }
  }
  parsed.serves = serves ?? 4;
  return parsed;
}

// ---------------------------------------------------------------------------------------
// Photo layout -> text. The photo reader (Tesseract) gives each line and word with its
// position on the page. We use those positions to:
// - split two-column pages (ingredients on the left, method on the right) and read each
//   column top to bottom, instead of straight across both;
// - put a blank line wherever there's a gap on the page (that's where paragraphs end);
// - find the recipe name: the biggest words on the page.

// Tesseract's blocks -> simple lines [{ text, conf, bbox, words: [{ text, bbox }] }].
// `scale` maps positions back to the full-size photo (for the shrunk "big text" read).
export function linesFromBlocks(blocks, scale = 1) {
  const box = b => ({ x0: b.x0 * scale, y0: b.y0 * scale, x1: b.x1 * scale, y1: b.y1 * scale });
  const out = [];
  for (const block of blocks ?? []) for (const para of block.paragraphs ?? []) for (const line of para.lines ?? []) {
    const words = (line.words ?? []).filter(w => w.text?.trim()).map(w => ({ text: w.text.trim(), bbox: box(w.bbox) }));
    if (words.length) out.push({ text: words.map(w => w.text).join(' '), conf: line.confidence ?? 100, bbox: box(line.bbox), words });
  }
  return out;
}

const median = arr => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const heightOf = l => l.bbox.y1 - l.bbox.y0;

// lines: from the normal read. bigLines: from a read of a shrunk copy, which catches large
// headings the normal read misses. Returns { text, title }.
export function layoutToText(lines, bigLines = []) {
  const overlap = (a, b) => {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? (w * h) / ((a.x1 - a.x0) * (a.y1 - a.y0)) : 0;
  };
  // Big lines only count where the normal read found nothing, and only if clearly read.
  const extra = bigLines.filter(b => letters(b.text) >= 3 && b.conf >= 60 &&
    !lines.some(l => overlap(b.bbox, l.bbox) > 0.2));
  const all = [...lines, ...extra.map(l => ({ ...l, big: true }))].filter(l => l.text.trim());
  if (!all.length) return { text: '', title: '' };
  const H = median(lines.length ? lines.map(heightOf) : all.map(heightOf)) || 1;

  // 1. Find big sideways gaps inside lines (the gap between two columns).
  const sorted = all.map(l => ({ ...l, words: [...l.words].sort((a, b) => a.bbox.x0 - b.bbox.x0) }));
  const splitAt = [];
  for (const l of sorted) {
    if (l.big) continue;
    for (let i = 1; i < l.words.length; i++) {
      const left = l.words[i - 1].bbox.x1;
      const right = l.words[i].bbox.x0;
      if (right - left > 3 * H) splitAt.push({ left, right });
    }
  }

  // 2. Column edges: where at least two lines have a gap at about the same place.
  const boundaries = [];
  const used = new Set();
  splitAt.sort((a, b) => a.right - b.right).forEach((s) => {
    const group = splitAt.map((t, j) => [t, j]).filter(([t, j]) => !used.has(j) && Math.abs(t.right - s.right) < 3 * H);
    if (group.length >= 2) {
      group.forEach(([, j]) => used.add(j));
      boundaries.push((Math.max(...group.map(([t]) => t.left)) + Math.min(...group.map(([t]) => t.right))) / 2);
    }
  });

  // Split lines only where a column edge runs through the gap.
  const frags = [];
  for (const l of sorted) {
    const parts = [[l.words[0]]];
    for (let i = 1; i < l.words.length; i++) {
      const left = l.words[i - 1].bbox.x1;
      const right = l.words[i].bbox.x0;
      if (!l.big && right - left > 3 * H && boundaries.some(b => b > left && b < right)) parts.push([l.words[i]]);
      else parts[parts.length - 1].push(l.words[i]);
    }
    for (const ws of parts) {
      frags.push({
        text: ws.map(w => w.text).join(' '),
        x0: Math.min(...ws.map(w => w.bbox.x0)), x1: Math.max(...ws.map(w => w.bbox.x1)),
        y0: Math.min(...ws.map(w => w.bbox.y0)), y1: Math.max(...ws.map(w => w.bbox.y1)),
        big: !!l.big,
      });
    }
  }
  const spans = f => boundaries.some(b => f.x0 < b - H && f.x1 > b + H);
  const column = f => boundaries.filter(b => (f.x0 + f.x1) / 2 > b).length;

  // 3. Reading order: top to bottom; where the page is in columns, each column in turn.
  frags.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const ordered = [];
  let region = [];
  const flushRegion = () => {
    const cols = [...new Set(region.map(column))].sort((a, b) => a - b);
    cols.forEach((c, i) => region.filter(f => column(f) === c).forEach((f, k) => ordered.push({ ...f, newCol: i > 0 && k === 0 })));
    region = [];
  };
  for (const f of frags) {
    if (spans(f)) { flushRegion(); ordered.push(f); } else region.push(f);
  }
  flushRegion();

  // 4. Text, with a blank line at each gap (or new column).
  let text = '';
  ordered.forEach((f, i) => {
    const prev = ordered[i - 1];
    if (prev) text += (f.newCol || f.y0 - prev.y1 > 0.9 * H || f.y0 < prev.y0 - H || f.big !== prev.big) ? '\n\n' : '\n';
    text += f.text;
  });

  // 5. The name: the biggest words (clearly bigger than the rest), joined if over 2 lines.
  const candidates = all.filter(l => letters(l.text) >= 3 && l.conf >= 50 && !isAmountLine(l.text));
  const maxH = Math.max(0, ...candidates.map(heightOf));
  let title = '';
  if (maxH >= 2 * H) {
    title = candidates.filter(l => heightOf(l) >= 0.75 * maxH)
      .sort((a, b) => a.bbox.y0 - b.bbox.y0)
      .filter((l, i, arr) => i === 0 || l.bbox.y0 - arr[i - 1].bbox.y1 < maxH) // next to each other
      .slice(0, 3).map(l => l.text).join(' ');
  }
  return { text, title };
}
