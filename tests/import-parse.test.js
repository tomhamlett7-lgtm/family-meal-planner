import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseIngredientLine, parseServes, parseRecipeText, recipeFromWebData,
  sortRecipeText, recipeFromSorted, linesFromBlocks, layoutToText,
} from '../js/import-parse.js';

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url)));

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

// ---- Sorting real cookbook pages ------------------------------------------------------

test('cookbook page: wrapped sentences, intro and page header are sorted properly', () => {
  // What the photo reader gives for a typical single-column page (blank lines between blocks).
  const s = sortRecipeText(`CHAPTER 3 - SOUPS

A proper winter warmer. Use floury potatoes so it goes lovely
and thick.

Serves 6

50g butter
3 leeks, trimmed and sliced
500g floury potatoes, peeled and diced
1.2 litres vegetable stock
100ml double cream

Melt the butter in a large pan and add the leeks. Cover and sweat over a
low heat for 10 minutes, stirring now and then, until soft but not
coloured.

‘Add the potatoes and stock, bring to the boil, then simmer for 20
minutes until the potatoes are tender. Blend until smooth.

57`, { title: 'Leek & Potato Soup' });
  assert.equal(s.name, 'Leek & Potato Soup');
  assert.equal(s.serves, 6);
  assert.deepEqual(s.ingredients, ['50g butter', '3 leeks, trimmed and sliced',
    '500g floury potatoes, peeled and diced', '1.2 litres vegetable stock', '100ml double cream']);
  const steps = s.method.split('\n');
  assert.equal(steps.length, 2); // wrapped lines joined back into 2 steps
  assert.match(steps[0], /^Melt the butter .* not coloured\.$/);
  assert.match(steps[1], /^Add the potatoes/); // stray quote mark removed
  assert.ok(s.leftOut.includes('CHAPTER 3 - SOUPS'));
  assert.ok(s.leftOut.some(l => l.startsWith('A proper winter warmer') && l.endsWith('and thick.')));
  assert.ok(!s.ingredients.some(l => /coloured|thick|57/.test(l))); // the old bug: line ends became ingredients
});

test('times, subheadings and junk are left out; wrapped ingredient lines are joined', () => {
  const s = sortRecipeText(`Lemon Traybake
Prep 15 mins | Cook 40 mins
Makes 12

Ingredients
225g butter
2 tbsp olive oil, plus extra for
drizzling
For the drizzle:
175g sugar
~ .

Method
1. Preheat the oven to 180C. Grease
a tin.
2. Bake for 35 minutes.`);
  assert.equal(s.name, 'Lemon Traybake');
  assert.equal(s.serves, 12);
  assert.deepEqual(s.ingredients, ['225g butter', '2 tbsp olive oil, plus extra for drizzling', '175g sugar']);
  assert.equal(s.method, '1. Preheat the oven to 180C. Grease a tin.\n2. Bake for 35 minutes.');
  assert.ok(s.leftOut.includes('For the drizzle:'));
  assert.ok(s.leftOut.some(l => /^Prep 15 mins/.test(l)));
});

test('method printed before the ingredients is still the method', () => {
  const s = sortRecipeText(`Quick Omelette

Beat the eggs with a pinch of salt. Melt the butter in a small
frying pan and pour in the eggs.

2 eggs
10g butter`);
  assert.deepEqual(s.ingredients, ['2 eggs', '10g butter']);
  assert.match(s.method, /^Beat the eggs .* pour in the eggs\.$/);
  assert.deepEqual(s.leftOut, []);
});

test('ingredients printed as a table (amounts, then foods) are matched back up', () => {
  const s = sortRecipeText(`Pancakes

100g
2
300ml

plain flour
eggs
milk

Whisk everything together and fry.`);
  assert.deepEqual(s.ingredients, ['100g plain flour', '2 eggs', '300ml milk']);
});

test('text pasted with no blank lines still splits ingredients from steps', () => {
  const s = sortRecipeText(`Cheese on toast
Serves 1
2 slices bread
50g cheddar
Toast the bread. Top with cheese and grill until bubbling.`);
  assert.equal(s.name, 'Cheese on toast');
  assert.deepEqual(s.ingredients, ['2 slices bread', '50g cheddar']);
  assert.equal(s.method, 'Toast the bread. Top with cheese and grill until bubbling.');
});

test('the checked boxes become a recipe', () => {
  const r = recipeFromSorted({ name: 'toast', serves: null, ingredients: ['2 slices bread', '', '50g cheddar'], method: 'Toast it.\n\nEat it.' }, ['Cheddar']);
  assert.equal(r.name, 'Toast');
  assert.equal(r.serves, 4);
  assert.deepEqual(r.ingredients.map(i => `${i.amount}|${i.unit}|${i.name}`), ['2||Bread', '50|g|Cheddar']);
  assert.equal(r.method, 'Toast it.\nEat it.');
  assert.ok(r.warnings.some(w => /slice/.test(w)));
  assert.ok(r.warnings.some(w => /how many it feeds/.test(w)));
});

// ---- Photo layout (real photo-reader output for generated cookbook pages) ---------------

test('two-column page is read column by column, not straight across', () => {
  const { text } = layoutToText(linesFromBlocks(fixture('ocr-two-col').blocks));
  // Read straight across, this came out as "1 thsp olive oil Heat the oil in a large…"
  assert.ok(!text.split('\n').some(l => /oil Heat|sausages sausages/.test(l)));
  const s = sortRecipeText(text);
  assert.equal(s.ingredients.length, 9);
  assert.equal(s.ingredients[0], '1 thsp olive oil');
  assert.equal(s.ingredients[8], 'salt and black pepper');
  const steps = s.method.split('\n');
  assert.equal(steps.length, 3);
  assert.match(steps[2], /^Pour in the tomatoes.*serve with mash\.$/);
  assert.equal(s.serves, 4);
  assert.ok(s.leftOut.some(l => l.startsWith('This is the dish')));
});

test('two columns with headings and numbered steps', () => {
  const { text } = layoutToText(linesFromBlocks(fixture('ocr-numbered-headings').blocks));
  const s = sortRecipeText(text, { title: 'Lemon Drizzle Traybake' });
  assert.equal(s.name, 'Lemon Drizzle Traybake');
  assert.equal(s.serves, 12);
  assert.equal(s.ingredients.length, 9);
  assert.ok(!s.ingredients.includes('For the drizzle'));
  assert.deepEqual(s.method.split('\n').map(l => l.slice(0, 3)), ['1. ', '2. ', '3. ']);
});

test('the biggest words on the page become the name', () => {
  const line = (text, x0, y0, x1, y1) => ({ text, conf: 95, bbox: { x0, y0, x1, y1 },
    words: text.split(' ').map((w, i, a) => ({ text: w, bbox: { x0: x0 + (i * (x1 - x0)) / a.length, y0, x1: x0 + ((i + 1) * (x1 - x0)) / a.length - 8, y1 } })) });
  const lines = [line('SOUPS', 50, 20, 120, 38), line('Serves 4', 50, 200, 150, 218), line('2 onions', 50, 240, 150, 258)];
  // The big title was missed by the normal read, but found by the shrunk read.
  const big = [line('Onion Soup', 50, 80, 600, 140)];
  const r = layoutToText(lines, big);
  assert.equal(r.title, 'Onion Soup');
  assert.equal(sortRecipeText(r.text, r).name, 'Onion Soup');
  // A big-text line on top of something already read is ignored.
  assert.equal(layoutToText(lines, [line('S0UPS', 50, 20, 120, 38)]).title, '');
});
