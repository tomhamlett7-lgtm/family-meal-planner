import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountInBasis, unitsNeedingWeight, recipeNutrition, buildFood, parseOffProduct } from '../js/nutrition.js';

// Made-up round numbers to keep the sums easy to check by hand (not real food data).
const beef = { id: 'minced beef', name: 'Minced beef', basis: 'g', per100: { kcal: 200, protein: 20, carbs: 0, fat: 10 }, weights: {} };
const toms = { id: 'chopped tomatoes', name: 'Chopped tomatoes', basis: 'g', per100: { kcal: 20, protein: 1, carbs: 4, fat: 0 }, weights: { tin: 400 } };
const oil = { id: 'olive oil', name: 'Olive oil', basis: 'ml', per100: { kcal: 800, protein: 0, carbs: 0, fat: 90 }, weights: {} };
const foods = new Map([beef, toms, oil].map(f => [f.id, f]));

test('exact conversions only', () => {
  assert.equal(amountInBasis(0.5, 'kg', beef), 500);
  assert.equal(amountInBasis(2, 'tbsp', oil), 30);              // 2 × 15 ml
  assert.equal(amountInBasis(2, 'tin', toms), 800);             // confirmed weight
  assert.equal(amountInBasis(1, 'whole', beef), null);          // no weight given: not guessed
  assert.equal(amountInBasis(100, 'g', oil), null);             // g vs ml food: not guessed
  assert.equal(amountInBasis(1, 'tbsp', { ...beef, weights: { ml: 0.5 } }), 7.5); // 15 ml × 0.5 g/ml
});

test('lists which units still need a weight', () => {
  assert.deepEqual(unitsNeedingWeight(toms, ['tin', 'g', 'whole', 'whole']), ['whole']);
  assert.deepEqual(unitsNeedingWeight(beef, ['kg', 'g']), []);
});

test('recipe estimate per portion, and says what it left out', () => {
  const recipe = { serves: 4, ingredients: [
    { name: 'Minced beef', amount: 500, unit: 'g' },     // 1000 kcal, 100 P, 0 C, 50 F
    { name: 'chopped TOMATOES', amount: 2, unit: 'tin' }, // 800 g: 160 kcal, 8 P, 32 C, 0 F
    { name: 'Olive oil', amount: 1, unit: 'tbsp' },       // 15 ml: 120 kcal, 13.5 F
    { name: 'Onion', amount: 1, unit: 'whole' },          // no food info
    { name: 'Olive oil', amount: 50, unit: 'g' },         // g but food is per ml: no weight
    { name: 'Salt', amount: null, unit: '' },             // no amount
  ] };
  const r = recipeNutrition(recipe, foods);
  assert.deepEqual(r.total, { kcal: 1280, protein: 108, carbs: 32, fat: 63.5 });
  assert.deepEqual(r.perPortion, { kcal: 320, protein: 27, carbs: 8, fat: 15.875 });
  assert.equal(r.counted, 3);
  assert.deepEqual(r.missingInfo, ['Onion']);
  assert.deepEqual(r.missingWeight, [{ name: 'Olive oil', unit: 'g' }]);
  assert.deepEqual(r.noAmount, ['Salt']);
});

test('food form: checks numbers are sensible', () => {
  const ok = buildFood({ name: ' Rice ', basis: 'g', kcal: '350', protein: '7', carbs: '78', fat: '1', weights: { pack: '1000', whole: '' } });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.food.id, 'rice');
  assert.deepEqual(ok.food.weights, { pack: 1000 });   // empty weight left out
  assert.equal(ok.food.source.type, 'packet');

  assert.equal(buildFood({ name: 'X', kcal: '', protein: '1', carbs: '1', fat: '1' }).errors.length, 1);
  assert.match(buildFood({ name: 'X', kcal: '100', protein: '150', carbs: '0', fat: '0' }).errors[0], /too high/);
  assert.match(buildFood({ name: 'X', kcal: '500', protein: '50', carbs: '50', fat: '50' }).errors[0], /more than 100 g/);
  assert.match(buildFood({ name: 'X', kcal: '1', protein: '0', carbs: '0', fat: '0', weights: { tin: '-4' } }).errors[0], /more than 0/);
});

test('food form: "100 ml weighs" is stored per 1 ml', () => {
  const { food } = buildFood({ name: 'Honey', basis: 'g', kcal: '300', protein: '0', carbs: '80', fat: '0', weights: { ml: '140' } });
  assert.equal(food.weights.ml, 1.4);
  assert.equal(amountInBasis(1, 'tbsp', food), 21); // 15 ml × 1.4 g/ml
});

test('reads an Open Food Facts product', () => {
  const p = parseOffProduct({
    code: '123', product_name: 'Chopped Tomatoes', brands: 'Shop Own, Other', quantity: '400 g',
    product_quantity: '400', product_quantity_unit: 'g',
    nutriments: { 'energy-kcal_100g': 21.4, proteins_100g: 1.04, carbohydrates_100g: 3.36, fat_100g: 0.2 },
  });
  assert.deepEqual(p, { code: '123', label: 'Chopped Tomatoes (Shop Own)', quantity: '400 g', basis: 'g',
    per100: { kcal: 21, protein: 1, carbs: 3.4, fat: 0.2 }, packSize: 400 });
});

test('Open Food Facts: kJ only, liquids, and unusable products', () => {
  const kj = parseOffProduct({ product_name: 'Milk', quantity: '1 l',
    nutriments: { energy_100g: 418.4, proteins_100g: 3.4, carbohydrates_100g: 4.8, fat_100g: 1.8 } });
  assert.equal(kj.per100.kcal, 100);
  assert.equal(kj.basis, 'ml');
  assert.equal(parseOffProduct({ product_name: 'No data', nutriments: {} }), null);
  assert.equal(parseOffProduct(undefined), null);
});

test('food form: "100 g is __ ml" is stored per 1 g (for foods listed per 100 ml)', () => {
  const { food } = buildFood({ name: 'Milk', basis: 'ml', kcal: '50', protein: '3', carbs: '5', fat: '2', weights: { g: '97' } });
  assert.equal(food.weights.g, 0.97);
  assert.equal(amountInBasis(200, 'g', food), 194); // 200 g × 0.97 ml/g
});
