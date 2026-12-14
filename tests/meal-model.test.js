import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMeal, buildMeal, portionsSpare, entriesForDay, hasLateLeftovers } from '../js/meal-model.js';

const chilli = { id: 'r1', name: 'Chilli', serves: 4 };

test('a new meal is cooked and eaten the same day', () => {
  const m = newMeal(chilli, '2026-12-15');
  assert.equal(m.cookDate, '2026-12-15');
  assert.equal(m.portions, 4);
  assert.deepEqual(m.eats, [{ date: '2026-12-15', portions: 4 }]);
  assert.equal(portionsSpare(m), 0);
});

test('batch cook: make 8, eat over two days', () => {
  const base = newMeal(chilli, '2026-12-15');
  const { errors, meal } = buildMeal({
    cookDate: '2026-12-15', portions: '8',
    eats: [{ date: '2026-12-17', portions: '4' }, { date: '2026-12-15', portions: '4' }],
  }, base);
  assert.deepEqual(errors, []);
  assert.deepEqual(meal.eats.map(e => e.date), ['2026-12-15', '2026-12-17']); // sorted
  assert.equal(meal.id, base.id);
  assert.equal(portionsSpare(meal), 0);
});

test('same eat day listed twice is merged', () => {
  const { meal } = buildMeal({
    cookDate: '2026-12-15', portions: 6,
    eats: [{ date: '2026-12-16', portions: 2 }, { date: '2026-12-16', portions: 3 }],
  }, newMeal(chilli, '2026-12-15'));
  assert.deepEqual(meal.eats, [{ date: '2026-12-16', portions: 5 }]);
  assert.equal(portionsSpare(meal), 1);
});

test('cannot eat more than was made', () => {
  const { errors, meal } = buildMeal({
    cookDate: '2026-12-15', portions: 4,
    eats: [{ date: '2026-12-15', portions: 4 }, { date: '2026-12-16', portions: 2 }],
  }, {});
  assert.equal(meal, null);
  assert.match(errors[0], /6 portions eaten but only 4 made/);
});

test('cannot eat before cooking', () => {
  const { errors } = buildMeal({
    cookDate: '2026-12-15', portions: 4, eats: [{ date: '2026-12-14', portions: 4 }],
  }, {});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /before the day it’s cooked/);
});

test('needs a cook day and at least one eat day', () => {
  const { errors } = buildMeal({ cookDate: '', portions: 0, eats: [] }, {});
  assert.equal(errors.length, 3);
});

test('calendar shows a meal once per day, cooking first', () => {
  const batch = { ...newMeal(chilli, '2026-12-15'), portions: 8,
    eats: [{ date: '2026-12-15', portions: 4 }, { date: '2026-12-17', portions: 4 }] };
  const soup = { ...newMeal({ id: 'r2', name: 'Apple soup', serves: 2 }, '2026-12-17'), eats: [] };
  const meals = [batch, soup];
  assert.deepEqual(entriesForDay(meals, '2026-12-15').map(e => [e.cook, e.eatPortions]), [[true, 4]]);
  const thu = entriesForDay(meals, '2026-12-17');
  assert.deepEqual(thu.map(e => [e.meal.recipeName, e.cook, e.eatPortions]),
    [['Apple soup', true, 0], ['Chilli', false, 4]]);
  assert.deepEqual(entriesForDay(meals, '2026-12-16'), []);
});

test('warns about leftovers kept more than 2 days', () => {
  const m = newMeal(chilli, '2026-12-15');
  assert.equal(hasLateLeftovers(m), false);
  assert.equal(hasLateLeftovers({ ...m, eats: [{ date: '2026-12-17', portions: 1 }] }), false);
  assert.equal(hasLateLeftovers({ ...m, eats: [{ date: '2026-12-18', portions: 1 }] }), true);
});
