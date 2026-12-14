// The most important tests in the app: the shopping list maths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShoppingList, toBuyable, normaliseName } from '../js/shopping.js';
import { qtyText } from '../js/shopping.js';

const chilli = {
  id: 'chilli', name: 'Chilli', serves: 4,
  ingredients: [
    { name: 'Minced beef', amount: 500, unit: 'g' },
    { name: 'Chopped tomatoes', amount: 2, unit: 'tin' },
    { name: 'Onion', amount: 1, unit: 'whole' },
    { name: 'Olive oil', amount: 1, unit: 'tbsp' },
    { name: 'Salt', amount: null, unit: '' },
  ],
};
const bolognese = {
  id: 'bol', name: 'Bolognese', serves: 4,
  ingredients: [
    { name: 'minced beef ', amount: 0.75, unit: 'kg' },  // different case/space, kg
    { name: 'Onion', amount: 200, unit: 'g' },           // grams, not "whole"
    { name: 'Olive oil', amount: 30, unit: 'ml' },
    { name: 'Spaghetti', amount: 1, unit: 'pack' },
  ],
};
const recipes = [chilli, bolognese];

const meal = (id, recipeId, cookDate, portions, eats) => ({
  id, recipeId, recipeName: recipeId, cookDate, portions,
  eats: eats ?? [{ date: cookDate, portions }],
});

const list = (meals, cupboard = [], from = '2026-12-14', to = '2026-12-20') =>
  buildShoppingList({ meals, recipes, cupboard, from, to });
const line = (res, name) => res.toBuy.find(i => i.name.toLowerCase().startsWith(name.toLowerCase()));
const lines = (res, name) => res.toBuy.filter(i => i.name.toLowerCase().startsWith(name.toLowerCase()));

// ---------- Cook day vs eat day ----------

test('counts the COOK day, not eat days', () => {
  // Cooked Sunday 13th (last week), eaten Monday 14th (this week): nothing to buy this week.
  const r = list([meal('m1', 'chilli', '2026-12-13', 4, [{ date: '2026-12-14', portions: 4 }])]);
  assert.equal(r.mealCount, 0);
  assert.equal(r.toBuy.length, 0);
});

test('batch cook eaten over 3 days is only counted once', () => {
  const batch = meal('m1', 'chilli', '2026-12-14', 8, [
    { date: '2026-12-14', portions: 4 }, { date: '2026-12-15', portions: 2 }, { date: '2026-12-16', portions: 2 },
  ]);
  const r = list([batch]);
  assert.equal(r.mealCount, 1);
  assert.equal(qtyText(line(r, 'minced').buy), '1000 g'); // 500 g × (8 ÷ 4), single unit stays in g
  assert.equal(qtyText(line(r, 'chopped').buy), '4 tins');
});

test('dates are inclusive at both ends', () => {
  const r = list([meal('a', 'chilli', '2026-12-14', 4), meal('b', 'chilli', '2026-12-20', 4), meal('c', 'chilli', '2026-12-21', 4)]);
  assert.equal(r.mealCount, 2);
});

// ---------- Scaling ----------

test('scales to portions made', () => {
  const r = list([meal('m1', 'chilli', '2026-12-15', 2)]); // half the recipe
  assert.equal(qtyText(line(r, 'minced').buy), '250 g');
  assert.equal(qtyText(line(r, 'chopped').buy), '1 tin');
});

test('rounds tins UP and shows what is really needed', () => {
  const r = list([meal('m1', 'chilli', '2026-12-15', 3)]); // 2 × 3/4 = 1.5 tins
  const t = line(r, 'chopped');
  assert.equal(qtyText(t.buy), '2 tins');
  assert.equal(t.exact, '1.5 tins');
});

test('maths noise never adds an extra tin', () => {
  const r = buildShoppingList({
    meals: [meal('a', 'x', '2026-12-15', 1), meal('b', 'y', '2026-12-15', 1), meal('c', 'z', '2026-12-15', 1)],
    recipes: [
      { id: 'x', name: 'X', serves: 1, ingredients: [{ name: 'Beans', amount: 0.1, unit: 'tin' }] },
      { id: 'y', name: 'Y', serves: 1, ingredients: [{ name: 'Beans', amount: 0.2, unit: 'tin' }] },
      { id: 'z', name: 'Z', serves: 1, ingredients: [{ name: 'Beans', amount: 0.7, unit: 'tin' }] },
    ],
    from: '2026-12-14', to: '2026-12-20',
  });
  assert.equal(qtyText(r.toBuy[0].buy), '1 tin'); // 0.1 + 0.2 + 0.7 = exactly 1
});

// ---------- Adding up & unit conversion ----------

test('adds the same food across recipes when units are the same kind', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4), meal('b', 'bol', '2026-12-16', 4)]);
  const beef = lines(r, 'minced');
  assert.equal(beef.length, 1);                      // 'Minced beef' + 'minced beef ' merged
  assert.equal(qtyText(beef[0].buy), '1.25 kg');      // 500 g + 0.75 kg, mixed units -> kg
  assert.deepEqual(beef[0].sources, ['Chilli (Tue)', 'Bolognese (Wed)']);
  assert.equal(qtyText(line(r, 'olive oil').buy), '45 ml'); // 1 tbsp (15 ml) + 30 ml
});

test('never guesses: "1 onion" and "200 g onion" stay separate', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4), meal('b', 'bol', '2026-12-16', 4)]);
  const onions = lines(r, 'onion').map(i => qtyText(i.buy)).sort();
  assert.deepEqual(onions, ['1', '200 g']);
});

test('keeps a single unit when everything used it', () => {
  assert.deepEqual(toBuyable(45, 'volume', ['tbsp']), { amount: 3, unit: 'tbsp' });
  assert.deepEqual(toBuyable(2500, 'weight', ['g', 'kg']), { amount: 2.5, unit: 'kg' });
  assert.deepEqual(toBuyable(999.2, 'weight', ['g', 'kg']), { amount: 1000, unit: 'g' });
  assert.deepEqual(toBuyable(1500, 'volume', ['l']), { amount: 1.5, unit: 'l' });
});

test('"as needed" items go in their own list', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4), meal('b', 'chilli', '2026-12-17', 4)]);
  assert.equal(r.asNeeded.length, 1);
  assert.equal(r.asNeeded[0].name, 'Salt');
  assert.deepEqual(r.asNeeded[0].sources, ['Chilli (Tue)', 'Chilli (Thu)']);
  assert.ok(!r.toBuy.some(i => i.name === 'Salt'));
});

// ---------- Cupboard ----------

test('takes off what is in the cupboard (same kind of unit)', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4)], [
    { name: 'minced beef', amount: 0.2, unit: 'kg' },
    { name: 'Chopped tomatoes', amount: 1, unit: 'tin' },
  ]);
  const beef = line(r, 'minced');
  assert.equal(qtyText(beef.need), '500 g');
  assert.equal(qtyText(beef.have), '200 g');
  assert.equal(qtyText(beef.buy), '300 g');
  assert.equal(qtyText(line(r, 'chopped').buy), '1 tin');
});

test('if the cupboard has enough, it moves to "already have"', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4)], [
    { name: 'Chopped tomatoes', amount: 3, unit: 'tin' },
  ]);
  assert.equal(line(r, 'chopped'), undefined);
  assert.equal(r.covered.length, 1);
  assert.equal(qtyText(r.covered[0].have), '2 tins'); // shows what's used, not all 3
});

test('cupboard in a different kind of unit is NOT subtracted, just flagged', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4)], [
    { name: 'Onion', amount: 300, unit: 'g' },     // recipe needs 1 whole
    { name: 'Olive oil', amount: null, unit: '' }, // "we have some"
  ]);
  const onion = line(r, 'onion');
  assert.equal(qtyText(onion.buy), '1');
  assert.match(onion.notes[0], /300 g Onion, which can’t be compared/);
  const oil = line(r, 'olive oil');
  assert.equal(qtyText(oil.buy), '1 tbsp');
  assert.match(oil.notes[0], /has some Olive oil/);
});

test('several cupboard entries for the same food are added together', () => {
  const r = list([meal('a', 'chilli', '2026-12-15', 4)], [
    { name: 'Minced beef', amount: 250, unit: 'g' },
    { name: 'Minced beef', amount: 250, unit: 'g' },
  ]);
  assert.equal(line(r, 'minced'), undefined);
});

// ---------- Problems ----------

test('a meal whose recipe was deleted is reported, not silently dropped', () => {
  const r = list([{ ...meal('a', 'gone', '2026-12-15', 4), recipeName: 'Fish pie' }]);
  assert.equal(r.toBuy.length, 0);
  assert.match(r.problems[0], /Fish pie \(Tue 15 Dec\): the recipe was deleted/);
});

test('name matching ignores case and extra spaces only', () => {
  assert.equal(normaliseName('  Minced   BEEF '), 'minced beef');
  assert.notEqual(normaliseName('Onions'), normaliseName('Onion')); // plurals are NOT guessed
});
