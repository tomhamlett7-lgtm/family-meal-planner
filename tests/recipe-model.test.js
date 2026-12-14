import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecipe } from '../js/recipe-model.js';

const good = {
  name: '  Chilli  ',
  serves: '4',
  method: 'Cook it.',
  ingredients: [
    { name: 'Minced beef', amount: '500', unit: 'g' },
    { name: '', amount: '', unit: '' },              // blank row: ignored
    { name: 'Chopped tomatoes', amount: '2', unit: 'tin' },
    { name: 'Salt', amount: '', unit: 'g' },         // "as needed": unit dropped
  ],
};

test('builds a clean recipe', () => {
  const { errors, recipe } = buildRecipe(good);
  assert.deepEqual(errors, []);
  assert.equal(recipe.name, 'Chilli');
  assert.equal(recipe.serves, 4);
  assert.deepEqual(recipe.ingredients, [
    { name: 'Minced beef', amount: 500, unit: 'g' },
    { name: 'Chopped tomatoes', amount: 2, unit: 'tin' },
    { name: 'Salt', amount: null, unit: '' },
  ]);
  assert.ok(recipe.id);
});

test('keeps id and created date when changing a recipe', () => {
  const first = buildRecipe(good).recipe;
  const { recipe } = buildRecipe({ ...good, name: 'Chilli con carne' }, first);
  assert.equal(recipe.id, first.id);
  assert.equal(recipe.createdAt, first.createdAt);
  assert.equal(recipe.name, 'Chilli con carne');
});

test('explains what is missing', () => {
  const { errors, recipe } = buildRecipe({ name: '', serves: '0', ingredients: [] });
  assert.equal(recipe, null);
  assert.equal(errors.length, 3); // name, serves, no ingredients
});

test('needs a unit when there is an amount (never guesses one)', () => {
  const { errors } = buildRecipe({ ...good, ingredients: [{ name: 'Onion', amount: '2', unit: '' }] });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /pick a unit/);
});

test('rejects bad amounts and nameless rows', () => {
  const { errors } = buildRecipe({
    ...good,
    ingredients: [
      { name: 'Rice', amount: 'loads', unit: 'g' },
      { name: 'Peas', amount: '0', unit: 'g' },
      { name: '', amount: '3', unit: 'whole' },
    ],
  });
  assert.equal(errors.length, 3); // and NOT an extra "add at least one ingredient"
});
