// What a cupboard item looks like when it's saved:
// {
//   id:        'abc'
//   name:      'Chopped tomatoes'
//   amount:    3          (null = "we have some", amount unknown)
//   unit:      'tin'      ('' when amount is null)
//   updatedAt: ISO date string
// }

import { parseAmount, isUnit } from './units.js';
import { newId } from './recipe-model.js';

// Check the form. Returns { errors, item } (item is null if there are errors).
export function buildCupboardItem(input, existing = null) {
  const errors = [];
  const name = String(input.name ?? '').trim();
  if (!name) errors.push('What is it? Add a name.');

  const amount = parseAmount(input.amount);
  if (Number.isNaN(amount)) {
    errors.push('The amount should be a number, like 200, 1.5 or 1/2, or leave it empty for “some”.');
  } else if (amount !== null && amount <= 0) {
    errors.push('The amount needs to be more than 0, or leave it empty for “some”.');
  } else if (amount !== null && !isUnit(input.unit)) {
    errors.push('Pick a unit (g, tin, whole…).');
  }

  if (errors.length) return { errors, item: null };
  return {
    errors,
    item: {
      id: existing?.id ?? newId(),
      name,
      amount,
      unit: amount === null ? '' : input.unit,
      updatedAt: new Date().toISOString(),
    },
  };
}
