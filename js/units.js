// Units and amounts.
//
// RULE: we never guess conversions. We only convert between units in the SAME group
// (e.g. g <-> kg, ml <-> litres, tsp <-> ml). Anything else (e.g. "1 onion" vs
// "200 g onion") is never combined; the shopping list will show them as separate lines.

// toBase = how many of the group's base unit one of this unit is.
// tsp/tbsp use UK standard measuring spoons: 1 tsp = 5 ml, 1 tbsp = 15 ml.
export const UNITS = [
  { id: 'g', label: 'g', group: 'weight', toBase: 1 },
  { id: 'kg', label: 'kg', group: 'weight', toBase: 1000 },
  { id: 'ml', label: 'ml', group: 'volume', toBase: 1 },
  { id: 'l', label: 'litres', group: 'volume', toBase: 1000 },
  { id: 'tsp', label: 'tsp', group: 'volume', toBase: 5 },
  { id: 'tbsp', label: 'tbsp', group: 'volume', toBase: 15 },
  // Each "count" unit is its own group, so a tin is never added to a pack, etc.
  { id: 'whole', label: 'whole', plural: 'whole', group: 'whole', toBase: 1 },
  { id: 'clove', label: 'clove', plural: 'cloves', group: 'clove', toBase: 1 },
  { id: 'tin', label: 'tin', plural: 'tins', group: 'tin', toBase: 1 },
  { id: 'pack', label: 'pack', plural: 'packs', group: 'pack', toBase: 1 },
  { id: 'pinch', label: 'pinch', plural: 'pinches', group: 'pinch', toBase: 1 },
];

const BY_ID = Object.fromEntries(UNITS.map(u => [u.id, u]));

export function getUnit(id) {
  return isUnit(id) ? BY_ID[id] : null;
}

export function isUnit(id) {
  return Object.prototype.hasOwnProperty.call(BY_ID, id);
}

// Can these two units be added together safely?
export function canCombine(fromId, toId) {
  return isUnit(fromId) && isUnit(toId) && BY_ID[fromId].group === BY_ID[toId].group;
}

// Convert an amount between units. Returns null if it's not safe to convert.
export function convert(amount, fromId, toId) {
  if (!canCombine(fromId, toId)) return null;
  return (amount * BY_ID[fromId].toBase) / BY_ID[toId].toBase;
}

const FRACTION_CHARS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

// Turn what someone typed into a number.
// ''        -> null (no amount, e.g. "salt, to taste")
// '200'     -> 200,  '1.5' -> 1.5,  '1/2' -> 0.5,  '1 1/2' -> 1.5,  '1½' -> 1.5
// rubbish   -> NaN
export function parseAmount(text) {
  let s = String(text ?? '').trim();
  if (s === '') return null;

  // Unicode fractions like ½, optionally after a whole number ("1½").
  const uni = s.match(/^(\d+)?\s*([½¼¾⅓⅔])$/);
  if (uni) return (uni[1] ? Number(uni[1]) : 0) + FRACTION_CHARS[uni[2]];

  // Mixed number "1 1/2" or plain fraction "1/2".
  const frac = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const bottom = Number(frac[3]);
    if (bottom === 0) return NaN;
    return (frac[1] ? Number(frac[1]) : 0) + Number(frac[2]) / bottom;
  }

  // Plain number "200" or "0.5" or ".5".
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return Number(s);

  return NaN;
}

// Tidy a number for display: max 2 decimal places, no trailing zeros.
export function formatAmount(n) {
  if (n === null || n === undefined) return '';
  return String(Math.round(n * 100) / 100);
}

// "200 g", "2 tins", "3" (for whole items), "" when there's no amount.
export function formatQty(amount, unitId) {
  if (amount === null || amount === undefined) return '';
  const u = BY_ID[unitId];
  const num = formatAmount(amount);
  if (!u) return num;
  if (u.id === 'whole') return num;
  if (u.plural && amount !== 1) return `${num} ${u.plural}`;
  return `${num} ${u.label}`;
}
