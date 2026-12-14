import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCupboardItem, findTopUp } from '../js/cupboard-model.js';
import { buildShoppingList, qtyText } from '../js/shopping.js';

test('saves an item with an amount', () => {
  const { errors, item } = buildCupboardItem({ name: ' Chopped tomatoes ', amount: '3', unit: 'tin' });
  assert.deepEqual(errors, []);
  assert.equal(item.name, 'Chopped tomatoes');
  assert.equal(item.amount, 3);
  assert.equal(item.unit, 'tin');
});

test('empty amount means "some" and drops the unit', () => {
  const { item } = buildCupboardItem({ name: 'Olive oil', amount: '', unit: 'ml' });
  assert.equal(item.amount, null);
  assert.equal(item.unit, '');
});

test('explains mistakes', () => {
  assert.match(buildCupboardItem({ name: '', amount: '', unit: '' }).errors[0], /Add a name/);
  assert.match(buildCupboardItem({ name: 'Rice', amount: 'lots', unit: 'g' }).errors[0], /should be a number/);
  assert.match(buildCupboardItem({ name: 'Rice', amount: '0', unit: 'g' }).errors[0], /more than 0/);
  assert.match(buildCupboardItem({ name: 'Rice', amount: '500', unit: '' }).errors[0], /Pick a unit/);
});

test('keeps the id when changing an item', () => {
  const { item } = buildCupboardItem({ name: 'Rice', amount: '1', unit: 'kg' }, { id: 'keep-me' });
  assert.equal(item.id, 'keep-me');
});

test('tops up an existing item only when name AND unit match', () => {
  const items = [
    { id: 'a', name: 'Chopped tomatoes', amount: 2, unit: 'tin' },
    { id: 'b', name: 'Rice', amount: 500, unit: 'g' },
    { id: 'c', name: 'Pasta', amount: null, unit: '' },
  ];
  assert.equal(findTopUp(items, { id: 'n', name: 'chopped TOMATOES', amount: 1, unit: 'tin' })?.id, 'a');
  assert.equal(findTopUp(items, { id: 'n', name: 'Rice', amount: 1, unit: 'kg' }), null);   // kg vs g: separate
  assert.equal(findTopUp(items, { id: 'n', name: 'Pasta', amount: 500, unit: 'g' }), null); // "some": separate
  assert.equal(findTopUp(items, { id: 'n', name: 'Rice', amount: null, unit: '' }), null);
});

test('end to end: cupboard items saved by the form reduce the shopping list', () => {
  const recipes = [{ id: 'r', name: 'Chilli', serves: 4, ingredients: [
    { name: 'Minced beef', amount: 500, unit: 'g' }, { name: 'Chopped tomatoes', amount: 2, unit: 'tin' }] }];
  const meals = [{ id: 'm', recipeId: 'r', recipeName: 'Chilli', cookDate: '2026-12-15', portions: 8,
    eats: [{ date: '2026-12-15', portions: 4 }, { date: '2026-12-16', portions: 4 }] }];
  const cupboard = [
    buildCupboardItem({ name: 'Minced beef', amount: '1/2', unit: 'kg' }).item,
    buildCupboardItem({ name: 'chopped tomatoes', amount: '4', unit: 'tin' }).item,
  ];
  const r = buildShoppingList({ meals, recipes, cupboard, from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(r.toBuy.map(i => `${qtyText(i.buy)} ${i.name}`), ['500 g Minced beef']); // 1000 g - 0.5 kg
  assert.deepEqual(r.covered.map(i => i.name), ['Chopped tomatoes']);                       // 4 needed, 4 had
});
