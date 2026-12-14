// What a recipe looks like when it's saved:
// {
//   id:          'abc123'            (made automatically)
//   name:        'Spaghetti bolognese'
//   serves:      4                   (whole number, 1–50)
//   ingredients: [ { name: 'Minced beef', amount: 500, unit: 'g' },
//                  { name: 'Salt', amount: null, unit: '' } ]   <- null = "as needed"
//   method:      'Brown the mince...' (optional)
//   source:      'https://…' or 'Cookbook photo' (optional: where it was imported from)
//   createdAt / updatedAt: ISO date strings
// }

import { parseAmount, isUnit } from './units.js';

export function newId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Check what someone typed in the form and turn it into a recipe.
// Returns { errors: [...], recipe } — recipe is null if there are any errors.
export function buildRecipe(input, existing = null) {
  const errors = [];

  const name = String(input.name ?? '').trim();
  if (!name) errors.push('Give the recipe a name.');

  const serves = Number(input.serves);
  if (!Number.isInteger(serves) || serves < 1 || serves > 50) {
    errors.push('“How many people” needs to be a whole number from 1 to 50.');
  }

  const ingredients = [];
  let badRows = 0;
  (input.ingredients ?? []).forEach((row, i) => {
    const iname = String(row.name ?? '').trim();
    const amountText = String(row.amount ?? '').trim();
    if (!iname && !amountText) return; // completely empty row: ignore it

    if (!iname) {
      errors.push(`Ingredient ${i + 1} has an amount but no name.`);
      badRows++;
      return;
    }
    const amount = parseAmount(amountText);
    if (Number.isNaN(amount)) {
      errors.push(`“${iname}”: the amount should be a number, like 200, 1.5 or 1/2.`);
      badRows++;
      return;
    }
    if (amount !== null && amount <= 0) {
      errors.push(`“${iname}”: the amount needs to be more than 0 (or leave it empty for “as needed”).`);
      badRows++;
      return;
    }
    if (amount !== null && !isUnit(row.unit)) {
      errors.push(`“${iname}”: pick a unit (g, tin, whole…).`);
      badRows++;
      return;
    }
    ingredients.push({ name: iname, amount, unit: amount === null ? '' : row.unit });
  });

  if (ingredients.length === 0 && badRows === 0) {
    errors.push('Add at least one ingredient.');
  }

  if (errors.length) return { errors, recipe: null };

  const now = new Date().toISOString();
  return {
    errors,
    recipe: {
      id: existing?.id ?? newId(),
      name,
      serves,
      ingredients,
      method: String(input.method ?? '').trim(),
      source: String(input.source ?? existing?.source ?? '').trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  };
}
