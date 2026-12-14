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
  const times = rest.match(new RegExp(`^x\\s*${NUM}\\s*(g|ml|kg|l)\\b\\s*`, 'i'));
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

const INGREDIENT_HEADING = /^(ingredients?|you(?:'|’)ll need|you will need|what you need)\s*:?$/i;
const METHOD_HEADING = /^(method|instructions?|directions?|steps?|preparation|how to make( it)?)\s*:?$/i;
const isAmountLine = l => new RegExp(`^[\\s•·*▢☐▪◦●○✓✔-]*${NUM}`).test(l);
const looksLikeStepNumber = l => /^\s*(step\s*)?\d+[.)]\s+\S/i.test(l);

// Whole recipe text -> { name, serves, ingredients, method, warnings }
export function parseRecipeText(text, knownNames = []) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').map(l => l.trim());
  const warnings = [];
  let name = '';
  let serves = null;
  const ingLines = [];
  const methodLines = [];
  // Lines before any heading are kept aside: if headings appear later, they were just
  // an intro or "Prep 10 mins" and are dropped.
  const startIng = [];
  const startMethod = [];
  let sawHeading = false;
  let section = 'start';

  for (const line of lines) {
    if (!line) continue;
    if (INGREDIENT_HEADING.test(line)) { section = 'ingredients'; sawHeading = true; continue; }
    if (METHOD_HEADING.test(line)) { section = 'method'; sawHeading = true; continue; }
    const sv = /serves|servings|makes|feeds|portions|yield/i.test(line) && line.length < 60 ? parseServes(line) : null;
    if (sv && serves === null) { serves = sv; continue; }

    if (section === 'start') {
      if (!name && !isAmountLine(line) && line.length <= 80) { name = line; continue; }
      // No headings: amount lines are ingredients, long lines are steps.
      if (/^(prep|cook|total|ready in|time|difficulty)\b/i.test(line)) continue;
      if (isAmountLine(line) && !looksLikeStepNumber(line)) startIng.push(line);
      else if (line.length > 40 || looksLikeStepNumber(line)) startMethod.push(line);
      else startIng.push(line);
    } else if (section === 'ingredients') {
      // A long sentence inside "ingredients" is probably the start of the method.
      if (line.length > 90 && !isAmountLine(line)) { section = 'method'; methodLines.push(line); } else ingLines.push(line);
    } else {
      methodLines.push(line);
    }
  }

  if (!sawHeading) { ingLines.unshift(...startIng); methodLines.unshift(...startMethod); }

  const ingredients = [];
  for (const l of ingLines) {
    const ing = parseIngredientLine(l, knownNames);
    if (!ing) continue;
    if (ing.warning) warnings.push(ing.warning);
    ingredients.push({ name: ing.name, amount: ing.amount, unit: ing.unit });
  }

  if (!name) warnings.push('Couldn’t spot the recipe name: please add it.');
  if (serves === null) warnings.push('Couldn’t spot how many it feeds: we’ve put 4, please check.');
  if (!ingredients.length) warnings.push('Couldn’t spot any ingredients: please add them.');

  return {
    name: capitalise(name),
    serves: serves ?? 4,
    ingredients,
    method: methodLines.join('\n'),
    warnings,
  };
}

// Recipe data from a website (schema.org "Recipe", via our helper server) -> same shape.
export function recipeFromWebData(web, knownNames = []) {
  const text = [
    web.name ?? '',
    'Ingredients',
    ...(web.ingredients ?? []),
  ].join('\n');
  const parsed = parseRecipeText(text, knownNames);
  let serves = parseServes(web.yield);
  parsed.warnings = parsed.warnings.filter(w => !w.startsWith('Couldn’t spot how many'));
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
  parsed.method = (web.instructions ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  return parsed;
}
