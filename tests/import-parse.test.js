import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIngredientLine, parseServes, parseRecipeText, recipeFromWebData } from '../js/import-parse.js';

const ing = (line, known) => {
  const r = parseIngredientLine(line, known);
  return r && [r.amount, r.unit, r.name];
};

test('reads ingredient lines written lots of ways', () => {
  assert.deepEqual(ing('500g minced beef'), ['500', 'g', 'Minced beef']);
  assert.deepEqual(ing('500 g lean minced beef'), ['500', 'g', 'Lean minced beef']);
  assert.deepEqual(ing('1.5kg potatoes, peeled and quartered'), ['1.5', 'kg', 'Potatoes']);
  assert.deepEqual(ing('2 tbsp olive oil'), ['2', 'tbsp', 'Olive oil']);
  assert.deepEqual(ing('1 tablespoon olive oil'), ['1', 'tbsp', 'Olive oil']);
  assert.deepEqual(ing('½ tsp ground cumin'), ['0.5', 'tsp', 'Ground cumin']);
  assert.deepEqual(ing('1½ tsp salt'), ['1.5', 'tsp', 'Salt']);
  assert.deepEqual(ing('1 1/2 teaspoons paprika'), ['1.5', 'tsp', 'Paprika']);
  assert.deepEqual(ing('2 x 400g tins chopped tomatoes'), ['2', 'tin', 'Chopped tomatoes']);
  assert.deepEqual(ing('1 can kidney beans, drained'), ['1', 'tin', 'Kidney beans']);
  assert.deepEqual(ing('3 garlic cloves, crushed'), ['3', 'whole', 'Garlic cloves']); // "garlic cloves" isn't "3 cloves garlic"
  assert.deepEqual(ing('3 cloves garlic, crushed'), ['3', 'clove', 'Garlic']);
  assert.deepEqual(ing('2 large onions, finely chopped'), ['2', 'whole', 'Onions']);
  assert.deepEqual(ing('• 250ml beef stock'), ['250', 'ml', 'Beef stock']);
  assert.deepEqual(ing('1 litre milk'), ['1', 'l', 'Milk']);
  assert.deepEqual(ing('1 pack fresh basil'), ['1', 'pack', 'Basil']);
  assert.deepEqual(ing('2 tbsp finely chopped parsley'), ['2', 'tbsp', 'Parsley']);
  assert.deepEqual(ing('50g grated parmesan'), ['50', 'g', 'Grated parmesan']);
});

test('copes with photo-reading slips and tin sizes', () => {
  assert.deepEqual(ing('1 thsp olive oil'), ['1', 'tbsp', 'Olive oil']);
  assert.deepEqual(ing('‘2 onions'), ['2', 'whole', 'Onions']);
  assert.deepEqual(ing('400g tin butter beans, drained'), ['1', 'tin', 'Butter beans']);
  assert.deepEqual(ing('500g pack minced beef'), ['1', 'pack', 'Minced beef']);
  assert.deepEqual(ing('500g potatoes'), ['500', 'g', 'Potatoes']); // normal weights untouched
});

test('no amount means "as needed"', () => {
  assert.deepEqual(ing('Salt and pepper, to taste'), ['', '', 'Salt and pepper']);
  assert.deepEqual(ing('Olive oil for frying'), ['', '', 'Olive oil']);
  assert.equal(parseIngredientLine('   '), null);
});

test('ounces and pounds convert exactly to grams', () => {
  assert.deepEqual(ing('8 oz cheddar, grated'), ['226.8', 'g', 'Cheddar']);
  assert.deepEqual(ing('1 lb minced beef'), ['453.59', 'g', 'Minced beef']);
});

test('cups and fl oz are NOT guessed', () => {
  const cup = parseIngredientLine('1 cup rice');
  assert.deepEqual([cup.amount, cup.unit, cup.name], ['1', '', 'Rice']);
  assert.match(cup.warning, /isn’t a fixed size/);
  const floz = parseIngredientLine('4 fl oz cream');
  assert.equal(floz.unit, '');
  assert.equal(floz.name, 'Cream');
});

test('ranges use the larger amount, with a warning', () => {
  const r = parseIngredientLine('2-3 carrots');
  assert.deepEqual([r.amount, r.unit, r.name], ['3', 'whole', 'Carrots']);
  assert.match(r.warning, /larger amount/);
});

test('uses the family’s existing name for the same food', () => {
  assert.deepEqual(ing('2 onions', ['Onion', 'Minced beef']), ['2', 'whole', 'Onion']);
  assert.deepEqual(ing('500g MINCED BEEF', ['Onion', 'Minced beef']), ['500', 'g', 'Minced beef']);
  assert.deepEqual(ing('2 tomatoes', ['Tomato']), ['2', 'whole', 'Tomato']);
  assert.deepEqual(ing('2 peppers', ['Pepperoni']), ['2', 'whole', 'Peppers']); // no false matches
});

test('reads "serves"', () => {
  assert.equal(parseServes('Serves 4'), 4);
  assert.equal(parseServes('Serves: 6'), 6);
  assert.equal(parseServes('Feeds 4-6'), 6);
  assert.equal(parseServes('Makes 12'), 12);
  assert.equal(parseServes('4 servings'), 4);
  assert.equal(parseServes(['4', '4 servings']), 4);
  assert.equal(parseServes('4'), 4);
  assert.equal(parseServes('A lovely dinner'), null);
  assert.equal(parseServes('Serves 200'), null);
});

test('splits a pasted recipe with headings', () => {
  const r = parseRecipeText(`
    Weeknight Chilli
    Serves 4
    Prep 10 mins

    Ingredients
    1 tbsp olive oil
    1 large onion, chopped
    500g minced beef
    2 x 400g tins chopped tomatoes
    Salt, to taste

    Method
    1. Heat the oil in a large pan and soften the onion for 5 minutes.
    2. Add the mince and brown it all over.
    3. Tip in the tomatoes and simmer for 30 minutes.
  `);
  assert.equal(r.name, 'Weeknight Chilli');
  assert.equal(r.serves, 4);
  assert.deepEqual(r.ingredients.map(i => `${i.amount}|${i.unit}|${i.name}`), [
    '1|tbsp|Olive oil', '1|whole|Onion', '500|g|Minced beef', '2|tin|Chopped tomatoes', '||Salt',
  ]);
  assert.match(r.method, /^1\. Heat the oil/);
  assert.equal(r.method.split('\n').length, 3);
  assert.deepEqual(r.warnings, []);
});

test('copes with no headings (e.g. text copied from a photo)', () => {
  const r = parseRecipeText(`Easy Tomato Soup
2 tbsp butter
1 onion
800g tomatoes
500ml vegetable stock
Melt the butter in a pan and cook the onion until soft, about 8 minutes.
Add the tomatoes and stock, simmer for 20 minutes, then blend until smooth.`);
  assert.equal(r.name, 'Easy Tomato Soup');
  assert.equal(r.ingredients.length, 4);
  assert.equal(r.method.split('\n').length, 2);
  assert.equal(r.serves, 4);
  assert.match(r.warnings.join(' '), /how many it feeds/);
});

test('says what it could not find', () => {
  const r = parseRecipeText('');
  assert.equal(r.warnings.length, 3);
});

test('website recipe data', () => {
  const r = recipeFromWebData({
    name: 'Simple Pancakes',
    yield: ['8', '8 pancakes'],
    ingredients: ['100g plain flour', '2 large eggs', '300ml milk', '1 cup blueberries'],
    instructions: ['Whisk everything together.', 'Fry in a hot pan.'],
  }, ['Egg']);
  assert.equal(r.name, 'Simple Pancakes');
  assert.equal(r.serves, 8);
  assert.deepEqual(r.ingredients.map(i => `${i.amount}|${i.unit}|${i.name}`),
    ['100|g|Plain flour', '2|whole|Egg', '300|ml|Milk', '1||Blueberries']);
  assert.equal(r.method, '1. Whisk everything together.\n2. Fry in a hot pan.');
  assert.equal(r.warnings.length, 1); // the cup
});

test('website "makes 12 squares" uses 12, with a check warning', () => {
  const r = recipeFromWebData({ name: 'Traybake', yield: '12 squares', ingredients: ['100g butter'], instructions: [] });
  assert.equal(r.serves, 12);
  assert.match(r.warnings[0], /makes “12 squares”/);
  const none = recipeFromWebData({ name: 'X', yield: '', ingredients: ['100g butter'] });
  assert.equal(none.serves, 4);
  assert.match(none.warnings[0], /we’ve put 4/);
});
