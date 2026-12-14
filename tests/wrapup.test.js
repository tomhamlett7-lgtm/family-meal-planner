import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cookMeal, uncookMeal, addToCupboard, wrapUpItems } from '../js/wrapup.js';
import { buildShoppingList } from '../js/shopping.js';

const chilli = { id: 'r', name: 'Chilli', serves: 4, ingredients: [
  { name: 'Minced beef', amount: 500, unit: 'g' },
  { name: 'Chopped tomatoes', amount: 2, unit: 'tin' },
  { name: 'Onion', amount: 1, unit: 'whole' },
  { name: 'Olive oil', amount: 1, unit: 'tbsp' },
  { name: 'Salt', amount: null, unit: '' },
] };
const meal = (portions, extra = {}) => ({ id: 'm', recipeId: 'r', recipeName: 'Chilli', cookDate: '2026-12-15',
  portions, eats: [{ date: '2026-12-15', portions }], ...extra });

// apply a { put, remove } result to a cupboard array, like the database would
const apply = (cupboard, { put = [], remove = [] }) => {
  const m = new Map(cupboard.map(i => [i.id, i]));
  remove.forEach(id => m.delete(id));
  put.forEach(i => m.set(i.id, i));
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
};
const show = c => c.map(i => `${i.name}: ${i.amount ?? 'some'} ${i.unit}`.trim());

const cupboard = [
  { id: 'c1', name: 'minced beef', amount: 1, unit: 'kg' },
  { id: 'c2', name: 'Chopped tomatoes', amount: 1, unit: 'tin' },
  { id: 'c3', name: 'Onion', amount: 300, unit: 'g' },   // grams vs recipe's "whole": not touched
  { id: 'c4', name: 'Olive oil', amount: null, unit: '' },
  { id: 'c5', name: 'Rice', amount: 500, unit: 'g' },     // not in recipe
];

test('cooking takes the scaled ingredients out of the cupboard', () => {
  const res = cookMeal(meal(6), chilli, cupboard); // ×1.5: 750 g beef, 3 tins
  const after = apply(cupboard, res);
  assert.deepEqual(show(after), [
    'minced beef: 0.25 kg',      // 1 kg - 750 g
    'Olive oil: some',           // unknown amount: left alone, flagged
    'Onion: 300 g',              // different kind of unit: never guessed
    'Rice: 500 g',
  ]);
  assert.deepEqual(res.remove, ['c2']); // the only tin was used up
  assert.deepEqual(res.cooked.check, ['Olive oil']);
});

test('undo cooked puts everything back exactly', () => {
  const res = cookMeal(meal(6), chilli, cupboard);
  const after = apply(cupboard, res);
  const back = apply(after, uncookMeal({ ...meal(6), cooked: res.cooked }, after));
  assert.deepEqual(show(back), show(apply([], { put: cupboard })));
});

test('undo still works if the item was changed in between', () => {
  const res = cookMeal(meal(4), chilli, cupboard); // takes 0.5 kg beef
  let after = apply(cupboard, res);
  after = after.map(i => (i.id === 'c1' ? { ...i, amount: 100, unit: 'g' } : i)); // someone edited it to 100 g
  const back = apply(after, uncookMeal({ ...meal(4), cooked: res.cooked }, after));
  assert.equal(back.find(i => i.id === 'c1').amount, 600); // 100 g + 500 g, converted exactly
});

test('cooked meals are not on the shopping list', () => {
  const meals = [meal(4, { cooked: { at: 'x', taken: [], check: [] } }),
    { ...meal(4), id: 'm2', cookDate: '2026-12-16' }];
  const r = buildShoppingList({ meals, recipes: [chilli], cupboard: [], from: '2026-12-14', to: '2026-12-20' });
  assert.equal(r.mealCount, 1);
  assert.equal(r.alreadyCooked, 1);
  assert.equal(r.toBuy.find(i => i.name === 'Minced beef').buy.amount, 500); // only the uncooked one
});

test('full week loop: shop, put in cupboard, cook, nothing double counted', () => {
  const m = meal(4);
  let cup = [{ id: 'c1', name: 'Minced beef', amount: 200, unit: 'g' }];
  const before = buildShoppingList({ meals: [m], recipes: [chilli], cupboard: cup, from: '2026-12-14', to: '2026-12-20' });
  const beef = before.toBuy.find(i => i.name === 'Minced beef');
  assert.equal(beef.buy.amount, 300);
  // Shop: put everything bought in the cupboard
  cup = apply(cup, addToCupboard(cup, before.toBuy.map(i => ({ name: i.name, amount: i.buy.amount, unit: i.buy.unit }))));
  const during = buildShoppingList({ meals: [m], recipes: [chilli], cupboard: cup, from: '2026-12-14', to: '2026-12-20' });
  assert.equal(during.toBuy.length, 0); // nothing left to buy
  // Cook it
  const res = cookMeal(m, chilli, cup);
  cup = apply(cup, res);
  assert.deepEqual(show(cup), []); // everything bought was used up
  const afterCook = buildShoppingList({ meals: [{ ...m, cooked: res.cooked }], recipes: [chilli], cupboard: cup, from: '2026-12-14', to: '2026-12-20' });
  assert.equal(afterCook.toBuy.length, 0); // NOT asked to buy it again
});

test('adding to the cupboard tops up the same kind of unit, exactly', () => {
  const cup = [{ id: 'c1', name: 'Minced beef', amount: 200, unit: 'g' }, { id: 'c2', name: 'Pasta', amount: null, unit: '' }];
  const res = addToCupboard(cup, [
    { name: 'minced beef', amount: 1, unit: 'kg' },
    { name: 'Pasta', amount: 1, unit: 'pack' },   // existing is "some": separate line
    { name: 'Onion', amount: 2, unit: 'whole' },
  ]);
  const after = apply(cup, res);
  assert.equal(after.find(i => i.id === 'c1').amount, 1200);
  assert.equal(after.filter(i => i.name === 'Pasta').length, 2);
  // and it can be undone
  const undone = apply(after, res.undo);
  assert.deepEqual(show(undone), show(apply([], { put: cup })));
});

test('wrap up lists uncooked past meals and spare portions', () => {
  const meals = [
    { ...meal(4), id: 'old', cookDate: '2026-11-01' },                                   // too old
    { ...meal(4), id: 'past', cookDate: '2026-12-12' },                                  // not cooked
    { ...meal(4), id: 'today', cookDate: '2026-12-14' },                                 // today: not nagged yet
    { ...meal(8), id: 'spare', cookDate: '2026-12-13', cooked: { at: 'x', taken: [], check: [] },
      eats: [{ date: '2026-12-13', portions: 4 }] },                                    // 8 made, 4 eaten
  ];
  const w = wrapUpItems(meals, '2026-12-14');
  assert.deepEqual(w.notCooked.map(m => m.id), ['past']);
  assert.deepEqual(w.spare.map(m => m.id), ['spare']);
});
