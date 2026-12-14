// The shopping list maths. No screens here, just the sums, so it can be tested.
//
// THE RULES (from CLAUDE.md):
// 1. Only meals COOKED in the chosen dates count. Eat days are ignored, so leftovers
//    and batch cooks are never counted twice.
// 2. Each meal's ingredients are scaled: portions made ÷ what the recipe feeds.
// 3. The same ingredient is only added up when the units are the same kind
//    (g + kg, ml + tbsp). Otherwise it's listed separately. We never guess.
// 4. Then we take off what's in the cupboard (same rule: same kind of unit only).

import { getUnit, formatQty } from './units.js';
import { shortDay } from './dates.js';

// Tiny rounding to remove computer maths noise (0.1 + 0.2 = 0.30000000000000004)
// BEFORE rounding up, so we never buy an extra tin because of it.
const clean = n => Math.round(n * 1e6) / 1e6;
// Round UP to 2 decimal places (for kg / litres), without maths-noise surprises.
const ceil2 = n => Math.ceil(clean(clean(n) * 100)) / 100;

export function normaliseName(name) {
  return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function mealsCookedBetween(meals, fromKey, toKey) {
  // Date keys like '2026-12-14' sort correctly as text.
  return meals.filter(m => m.cookDate >= fromKey && m.cookDate <= toKey);
}

// Turn an amount in the base unit (g, ml, or a count) into something to show.
// usedUnits = the units the recipes used for this line.
// Returns { amount, unit } with amount rounded UP to something you can buy.
export function toBuyable(base, group, usedUnits) {
  const b = clean(base);
  if (group === 'weight' || group === 'volume') {
    // One unit used everywhere (e.g. all in tbsp, or all in kg)? Keep it.
    if (usedUnits.length === 1) {
      const u = getUnit(usedUnits[0]);
      if (u.toBase === 1) return { amount: Math.ceil(b), unit: u.id };
      return { amount: ceil2(b / u.toBase), unit: u.id };
    }
    // Mixed units: show in g/ml, or kg/litres for big amounts.
    const big = group === 'weight' ? 'kg' : 'l';
    const small = group === 'weight' ? 'g' : 'ml';
    if (b >= 1000) return { amount: ceil2(b / 1000), unit: big };
    return { amount: Math.ceil(b), unit: small };
  }
  // Tins, packs, whole items…: you can only buy whole ones.
  return { amount: Math.ceil(b), unit: usedUnits[0] };
}


const dayName = key => shortDay(key).split(' ')[0]; // 'Tue'

// meals, recipes, cupboard: arrays as saved in the database.
// cupboard items look like { name, amount, unit } (amount null = "we have some").
export function buildShoppingList({ meals, recipes, cupboard = [], from, to }) {
  const recipeById = new Map(recipes.map(r => [r.id, r]));
  const needs = new Map();      // 'onion|whole' -> line being added up
  const asNeeded = new Map();   // 'salt' -> { name, sources }
  const problems = [];

  // Meals already marked "Cooked it" are skipped: their food was bought and used.
  const inRange = mealsCookedBetween(meals, from, to);
  const alreadyCooked = inRange.filter(m => m.cooked).length;
  const cooking = inRange.filter(m => !m.cooked)
    .sort((a, b) => a.cookDate.localeCompare(b.cookDate));

  for (const meal of cooking) {
    const recipe = recipeById.get(meal.recipeId);
    if (!recipe) {
      problems.push(`${meal.recipeName} (${shortDay(meal.cookDate)}): the recipe was deleted, so its ingredients aren’t on this list.`);
      continue;
    }
    const scale = meal.portions / recipe.serves;
    const source = `${recipe.name} (${dayName(meal.cookDate)})`;

    for (const ing of recipe.ingredients) {
      const nkey = normaliseName(ing.name);
      if (ing.amount === null) {
        const line = asNeeded.get(nkey) ?? { name: ing.name, sources: [] };
        if (!line.sources.includes(source)) line.sources.push(source);
        asNeeded.set(nkey, line);
        continue;
      }
      const unit = getUnit(ing.unit);
      if (!unit) {
        problems.push(`${recipe.name}: “${ing.name}” has a unit we don’t recognise, so it’s been left off.`);
        continue;
      }
      const key = `${nkey}|${unit.group}`;
      const line = needs.get(key) ?? { key, nkey, name: ing.name, group: unit.group, base: 0, units: [], sources: [] };
      line.base += ing.amount * scale * unit.toBase;
      if (!line.units.includes(unit.id)) line.units.push(unit.id);
      if (!line.sources.includes(source)) line.sources.push(source);
      needs.set(key, line);
    }
  }

  // What's in the cupboard, added up the same way.
  const have = new Map();          // 'onion|whole' -> base amount
  const cupboardByName = new Map(); // 'onion' -> [cupboard items]
  for (const item of cupboard) {
    const nkey = normaliseName(item.name);
    if (!cupboardByName.has(nkey)) cupboardByName.set(nkey, []);
    cupboardByName.get(nkey).push(item);
    const unit = item.amount === null || item.amount === undefined ? null : getUnit(item.unit);
    if (unit) {
      const key = `${nkey}|${unit.group}`;
      have.set(key, (have.get(key) ?? 0) + item.amount * unit.toBase);
    }
  }

  const toBuy = [];
  const covered = [];
  for (const line of needs.values()) {
    const need = clean(line.base);
    const haveBase = clean(have.get(line.key) ?? 0);
    const left = clean(need - haveBase);
    const notes = [];

    // Same food in the cupboard but in a unit we can't compare: tell them, don't guess.
    for (const c of cupboardByName.get(line.nkey) ?? []) {
      const cu = c.amount === null || c.amount === undefined ? null : getUnit(c.unit);
      if (!cu) notes.push(`The cupboard has some ${c.name}. Check if it’s enough.`);
      else if (cu.group !== line.group) {
        notes.push(`The cupboard has ${formatQty(c.amount, c.unit)} ${c.name}, which can’t be compared with this. Check if it’s enough.`);
      }
    }

    const needQty = toBuyable(need, line.group, line.units);
    const item = {
      key: line.key,
      name: line.name,
      sources: line.sources,
      notes,
      need: needQty,
      have: haveBase > 0 ? toBuyable(Math.min(haveBase, need), line.group, line.units) : null,
      buy: left > 0 ? toBuyable(left, line.group, line.units) : null,
      // For tins/packs etc: what the recipes actually need, if it's not a whole number.
      exact: !['weight', 'volume'].includes(line.group) && !Number.isInteger(clean(left > 0 ? left : need))
        ? formatQty(clean(left > 0 ? left : need), line.units[0]) : null,
    };
    if (left > 0) toBuy.push(item);
    else covered.push(item);
  }

  const byName = (a, b) => a.name.localeCompare(b.name, 'en-GB');
  return {
    mealCount: cooking.length,
    alreadyCooked,
    toBuy: toBuy.sort(byName),
    covered: covered.sort(byName),
    asNeeded: [...asNeeded.values()].sort(byName),
    problems,
  };
}

// '500 g', '2 tins', '3'
export function qtyText(q) {
  return q ? formatQty(q.amount, q.unit) : '';
}

