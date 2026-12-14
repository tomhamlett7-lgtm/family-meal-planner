// Backup files: making them, checking them, and merging them. No screens here.
//
// A backup file looks like:
// {
//   "app": "family-meal-planner",
//   "backupVersion": 1,
//   "exportedAt": "2026-12-14T15:00:00.000Z",
//   "data": { "recipes": [...], "meals": [...], "cupboard": [...], "foods": [...] }
//   (foods = nutrition info, added later: older backups without it still work)
// }

import { isKey } from './dates.js';
import { isUnit } from './units.js';

export const APP_ID = 'family-meal-planner';
export const BACKUP_VERSION = 1;

export function makeBackup(data, now = new Date()) {
  return {
    app: APP_ID,
    backupVersion: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: { recipes: data.recipes ?? [], meals: data.meals ?? [], cupboard: data.cupboard ?? [], foods: data.foods ?? [] },
  };
}

export function backupFileName(now = new Date()) {
  const d = now.toLocaleDateString('en-CA'); // 2026-12-14
  return `family-meals-backup-${d}.json`;
}

const isText = v => typeof v === 'string' && v.trim() !== '';
const isAmount = v => v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0);
const isWhole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const unitOk = (amount, unit) => (amount === null ? unit === '' || unit === undefined : isUnit(unit));

function checkRecipe(r) {
  return r && isText(r.id) && isText(r.name) && isWhole(r.serves, 1, 50) &&
    Array.isArray(r.ingredients) &&
    r.ingredients.every(i => i && isText(i.name) && isAmount(i.amount) && unitOk(i.amount, i.unit));
}
function checkMeal(m) {
  return m && isText(m.id) && isText(m.recipeId) && typeof m.recipeName === 'string' &&
    isKey(m.cookDate) && isWhole(m.portions, 1, 100) && Array.isArray(m.eats) &&
    m.eats.every(e => e && isKey(e.date) && isWhole(e.portions, 1, 100));
}
function checkFood(f) {
  const nums = f?.per100 && ['kcal', 'protein', 'carbs', 'fat'].every(k => typeof f.per100[k] === 'number' && f.per100[k] >= 0);
  const weights = f?.weights === undefined || (typeof f.weights === 'object' && f.weights !== null &&
    Object.values(f.weights).every(v => typeof v === 'number' && v > 0));
  return f && isText(f.id) && isText(f.name) && (f.basis === 'g' || f.basis === 'ml') && nums && weights;
}
function checkCupboard(c) {
  return c && isText(c.id) && isText(c.name) && isAmount(c.amount) && unitOk(c.amount, c.unit);
}

// Read the text of a backup file. Returns { ok: true, data, exportedAt, counts }
// or { ok: false, error: 'plain English reason' }. Never half-accepts a file.
export function readBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch {
    return { ok: false, error: 'That file isn’t a backup from this app (it couldn’t be read).' };
  }
  if (!file || file.app !== APP_ID || typeof file.data !== 'object' || file.data === null) {
    return { ok: false, error: 'That file isn’t a backup from this app.' };
  }
  if (!Number.isInteger(file.backupVersion) || file.backupVersion > BACKUP_VERSION) {
    return { ok: false, error: 'That backup was made by a newer version of the app. Open the app with signal to update it, then try again.' };
  }
  const data = {
    recipes: file.data.recipes ?? [],
    meals: file.data.meals ?? [],
    cupboard: file.data.cupboard ?? [],
    foods: file.data.foods ?? [],
  };
  const checks = { recipes: checkRecipe, meals: checkMeal, cupboard: checkCupboard, foods: checkFood };
  for (const [store, check] of Object.entries(checks)) {
    if (!Array.isArray(data[store])) return { ok: false, error: `The backup’s ${store} section is damaged.` };
    const bad = data[store].findIndex(x => !check(x));
    if (bad !== -1) {
      return { ok: false, error: `The backup has a damaged entry in ${store === 'foods' ? 'food info' : store} (number ${bad + 1}), so nothing was restored.` };
    }
  }
  return {
    ok: true,
    data,
    exportedAt: file.exportedAt,
    counts: { recipes: data.recipes.length, meals: data.meals.length, cupboard: data.cupboard.length, foods: data.foods.length },
  };
}

// "Add to what's on this phone": keep everything, and where the same item is in
// both, keep whichever was changed most recently.
export function mergeData(current, incoming) {
  const out = {};
  for (const store of ['recipes', 'meals', 'cupboard', 'foods']) {
    const byId = new Map((current[store] ?? []).map(x => [x.id, x]));
    for (const item of incoming[store] ?? []) {
      const mine = byId.get(item.id);
      if (!mine || String(item.updatedAt ?? '') > String(mine.updatedAt ?? '')) byId.set(item.id, item);
    }
    out[store] = [...byId.values()];
  }
  return out;
}

// How long since the last backup, for the reminder banner.
export function backupIsDue(lastBackupIso, now = new Date(), days = 14) {
  if (!lastBackupIso) return true;
  const last = new Date(lastBackupIso);
  if (Number.isNaN(last.getTime())) return true;
  return now - last > days * 24 * 60 * 60 * 1000;
}
