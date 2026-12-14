// Wrap up: keeping the cupboard right after shopping and cooking. No screens here.
//
// A meal that's been cooked gets an extra field:
//   cooked: {
//     at:    '2026-12-15T18:00:00.000Z',
//     taken: [ { before: {cupboard item as it was}, taken: 300 } ],  // in that item's unit
//     check: [ 'Olive oil' ]   // cupboard had "some": we don't know how much is left
//   }
// "Undo cooked" uses `taken` to put things back.

import { getUnit, convert } from './units.js';
import { normaliseName } from './shopping.js';
import { newId } from './recipe-model.js';
import { daysBetween } from './dates.js';

const clean = n => Math.round(n * 1e6) / 1e6;
const hasAmount = i => i.amount !== null && i.amount !== undefined;

// Take a cooked meal's ingredients out of the cupboard.
// Returns { put: [changed items], remove: [ids], cooked: record for meal.cooked }
export function cookMeal(meal, recipe, cupboard, now = new Date()) {
  const items = new Map(cupboard.map(i => [i.id, { ...i }]));
  const originals = new Map(cupboard.map(i => [i.id, i]));
  const taken = new Map(); // id -> amount taken (item's unit)
  const check = [];
  const scale = meal.portions / recipe.serves;

  for (const ing of recipe.ingredients) {
    if (!hasAmount(ing)) continue; // "as needed" (e.g. salt): nothing to take
    const unit = getUnit(ing.unit);
    if (!unit) continue;
    const nkey = normaliseName(ing.name);
    let remaining = ing.amount * scale * unit.toBase; // in base units (g, ml, or count)

    for (const item of items.values()) {
      if (remaining <= 1e-9) break;
      if (normaliseName(item.name) !== nkey) continue;
      if (!hasAmount(item)) {
        if (!check.includes(item.name)) check.push(item.name);
        continue;
      }
      const iu = getUnit(item.unit);
      if (!iu || iu.group !== unit.group) continue; // different kind of unit: never guess
      const haveBase = item.amount * iu.toBase;
      const takeBase = Math.min(haveBase, remaining);
      remaining -= takeBase;
      item.amount = clean((haveBase - takeBase) / iu.toBase);
      taken.set(item.id, clean((taken.get(item.id) ?? 0) + takeBase / iu.toBase));
    }
  }

  const put = [];
  const remove = [];
  for (const id of taken.keys()) {
    const item = items.get(id);
    if (item.amount <= 0) remove.push(id);
    else put.push({ ...item, updatedAt: now.toISOString() });
  }
  return {
    put,
    remove,
    cooked: {
      at: now.toISOString(),
      taken: [...taken].map(([id, amount]) => ({ before: originals.get(id), taken: amount })),
      check,
    },
  };
}

// Put back what "Cooked it" took. Returns { put: [items] }.
export function uncookMeal(meal, cupboard, now = new Date()) {
  const byId = new Map(cupboard.map(i => [i.id, i]));
  const put = [];
  for (const { before, taken } of meal.cooked?.taken ?? []) {
    const current = byId.get(before.id);
    if (!current) {
      put.push({ ...before, amount: taken, updatedAt: now.toISOString() });
      continue;
    }
    const back = hasAmount(current) ? convert(taken, before.unit, current.unit) : null;
    if (back === null) {
      // It's been changed to "some" or a different kind of unit since: add it back as its own line.
      put.push({ ...before, id: newId(), amount: taken, updatedAt: now.toISOString() });
    } else {
      put.push({ ...current, amount: clean(current.amount + back), updatedAt: now.toISOString() });
    }
  }
  return { put };
}

// Add things to the cupboard (e.g. after shopping). Same name and same KIND of unit
// tops up the existing item (converted exactly, e.g. 1 kg onto 200 g = 1200 g).
// Returns { put: [items], undo: { put: [items as they were], remove: [new ids] } }
export function addToCupboard(cupboard, additions, now = new Date()) {
  const items = cupboard.map(i => ({ ...i }));
  const touched = new Map(); // id -> item before (null if new)
  for (const add of additions) {
    const au = getUnit(add.unit);
    const match = au && items.find(i =>
      normaliseName(i.name) === normaliseName(add.name) && hasAmount(i) && getUnit(i.unit)?.group === au.group);
    if (match) {
      if (!touched.has(match.id)) touched.set(match.id, cupboard.find(c => c.id === match.id) ?? null);
      match.amount = clean(match.amount + convert(add.amount, add.unit, match.unit));
      match.updatedAt = now.toISOString();
    } else {
      const item = { id: newId(), name: add.name, amount: add.amount, unit: add.unit, updatedAt: now.toISOString() };
      items.push(item);
      touched.set(item.id, null);
    }
  }
  const put = items.filter(i => touched.has(i.id));
  return {
    put,
    undo: {
      put: [...touched.values()].filter(Boolean),
      remove: [...touched].filter(([, before]) => before === null).map(([id]) => id),
    },
  };
}

export function portionsLeftOver(meal) {
  return meal.portions - meal.eats.reduce((s, e) => s + e.portions, 0);
}

// What the Wrap up panel shows: from the last 14 days (up to yesterday for
// "did you cook it?", up to today for spare portions).
export function wrapUpItems(meals, todayKey, days = 14) {
  const recent = meals.filter(m => {
    const ago = daysBetween(m.cookDate, todayKey);
    return ago >= 0 && ago <= days;
  }).sort((a, b) => a.cookDate.localeCompare(b.cookDate));
  return {
    notCooked: recent.filter(m => !m.cooked && m.cookDate < todayKey),
    spare: recent.filter(m => m.cooked && portionsLeftOver(m) > 0),
  };
}
