// A planned meal = ONE cook, which can be eaten over one or more days.
//
// {
//   id:         'xyz'
//   recipeId:   'abc'                 which recipe
//   recipeName: 'Chilli con carne'    copy of the name, so the calendar still makes
//                                     sense if the recipe is later deleted
//   cookDate:   '2026-12-15'          🍳 the day it's cooked
//   portions:   8                     how many portions are made
//   eats: [ { date: '2026-12-15', portions: 4 },    🍽️ days it's eaten
//           { date: '2026-12-17', portions: 4 } ]   (leftovers)
//   createdAt / updatedAt
// }
//
// WHY: the shopping list only ever looks at cookDate + portions. Eat days never add
// ingredients, so leftovers and batch cooks can't be counted twice.

import { isKey, daysBetween } from './dates.js';
import { newId } from './recipe-model.js';

export const MAX_PORTIONS = 100;

// A brand new meal: cook and eat it all on the same day.
export function newMeal(recipe, dateKey) {
  const now = new Date().toISOString();
  return {
    id: newId(),
    recipeId: recipe.id,
    recipeName: recipe.name,
    cookDate: dateKey,
    portions: recipe.serves,
    eats: [{ date: dateKey, portions: recipe.serves }],
    createdAt: now,
    updatedAt: now,
  };
}

const isWhole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

// Check the meal form. input = { cookDate, portions, eats: [{date, portions}] }
// Returns { errors, meal } (meal is null if there are errors).
export function buildMeal(input, existing) {
  const errors = [];

  const cookDate = input.cookDate;
  if (!isKey(cookDate)) errors.push('Pick the day you’ll cook it.');

  const portions = Number(input.portions);
  if (!isWhole(portions, 1, MAX_PORTIONS)) {
    errors.push(`Portions to make needs to be a whole number from 1 to ${MAX_PORTIONS}.`);
  }

  // Tidy the eat days: merge the same day if it's listed twice, sort by date.
  const byDate = new Map();
  let badEats = false;
  for (const e of input.eats ?? []) {
    const n = Number(e.portions);
    if (!isKey(e.date)) { errors.push('One of the eat days has no date.'); badEats = true; continue; }
    if (!isWhole(n, 1, MAX_PORTIONS)) {
      errors.push('Each eat day needs at least 1 person.'); badEats = true; continue;
    }
    if (isKey(cookDate) && daysBetween(cookDate, e.date) < 0) {
      errors.push('You can’t eat it before the day it’s cooked. Check the eat days.');
      badEats = true; continue;
    }
    byDate.set(e.date, (byDate.get(e.date) ?? 0) + n);
  }
  const eats = [...byDate].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, n]) => ({ date, portions: n }));

  if (!badEats && eats.length === 0) errors.push('Add at least one day you’ll eat it.');

  const eaten = eats.reduce((sum, e) => sum + e.portions, 0);
  if (Number.isInteger(portions) && eaten > portions) {
    errors.push(`That’s ${eaten} portions eaten but only ${portions} made. Make more, or eat fewer.`);
  }

  if (errors.length) return { errors: [...new Set(errors)], meal: null };

  return {
    errors,
    meal: { ...existing, cookDate, portions, eats, updatedAt: new Date().toISOString() },
  };
}

export function portionsSpare(meal) {
  return meal.portions - meal.eats.reduce((sum, e) => sum + e.portions, 0);
}

// What shows on one calendar day. Each meal appears once per day, marked as
// cooked (🍳), eaten (🍽️), or both.
export function entriesForDay(meals, dateKey) {
  const out = [];
  for (const meal of meals) {
    const cook = meal.cookDate === dateKey;
    const eatPortions = meal.eats
      .filter(e => e.date === dateKey)
      .reduce((sum, e) => sum + e.portions, 0);
    if (cook || eatPortions > 0) out.push({ meal, cook, eatPortions });
  }
  // Cooking first, then leftovers; alphabetical within each.
  return out.sort((a, b) => (b.cook - a.cook) || a.meal.recipeName.localeCompare(b.meal.recipeName, 'en-GB'));
}

// Any eat day more than 2 days after cooking (UK food-safety advice for fridge leftovers).
export function hasLateLeftovers(meal) {
  return meal.eats.some(e => daysBetween(meal.cookDate, e.date) > 2);
}
