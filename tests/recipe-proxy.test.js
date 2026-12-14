// Tests for the website helper (worker/recipe-proxy.js). The page snippets are written
// for these tests, shaped like real recipe sites' schema.org data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { extractRecipe, checkTargetUrl, cleanText } from '../worker/recipe-proxy.js';

const page = json => `<html><head><title>x</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Site"}</script>
<script type="application/ld+json">${typeof json === 'string' ? json : JSON.stringify(json)}</script>
</head><body>lots of adverts</body></html>`;

test('finds a plain Recipe', () => {
  const r = extractRecipe(page({ '@type': 'Recipe', name: 'Fish &amp; Chips', recipeYield: '4',
    recipeIngredient: ['4 white fish fillets', '1kg potatoes'], recipeInstructions: 'Cut the potatoes.\nFry the fish.' }));
  assert.deepEqual(r, { name: 'Fish & Chips', yield: '4', ingredients: ['4 white fish fillets', '1kg potatoes'],
    instructions: ['Cut the potatoes.', 'Fry the fish.'] });
});

test('finds a Recipe inside @graph, with steps and sections', () => {
  const r = extractRecipe(page({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name: 'Site' },
    { '@type': ['Recipe', 'NewsArticle'], name: 'Pie', recipeYield: ['6', '6 slices'],
      recipeIngredient: ['200g flour', '<b>100g</b> butter'],
      recipeInstructions: [
        { '@type': 'HowToSection', name: 'Pastry', itemListElement: [{ '@type': 'HowToStep', text: 'Rub in the butter.' }] },
        { '@type': 'HowToStep', text: 'Bake for 30 mins at 180&#176;C.' },
      ] },
  ] }));
  assert.deepEqual(r.yield, ['6', '6 slices']);
  assert.deepEqual(r.ingredients, ['200g flour', '100g butter']);
  assert.deepEqual(r.instructions, ['Rub in the butter.', 'Bake for 30 mins at 180°C.']);
});

test('copes with broken JSON and pages with no recipe', () => {
  assert.equal(extractRecipe('<html><body>No data here</body></html>'), null);
  assert.equal(extractRecipe(page('{not json')), null);
  assert.equal(extractRecipe(page({ '@type': 'Recipe', name: 'Empty', recipeIngredient: [] })), null);
  // raw newlines inside strings (common on real sites) are tidied
  assert.equal(extractRecipe(page('{"@type":"Recipe","name":"A\nB","recipeIngredient":["1 egg"]}')).name, 'A B');
});

test('only allows normal public web addresses', () => {
  assert.equal(checkTargetUrl('https://www.example.co.uk/recipes/chilli'), 'https://www.example.co.uk/recipes/chilli');
  for (const bad of ['', 'not a url', 'ftp://example.com/x', 'http://localhost/x', 'http://192.168.1.1/',
    'http://[::1]/', 'http://intranet/x', 'https://user:pw@example.com/', 'https://example.com:8080/', 'file:///etc/passwd']) {
    assert.equal(checkTargetUrl(bad), null, bad);
  }
});

test('cleans text', () => {
  assert.equal(cleanText('  1&nbsp;&frac12; tsp <i>salt</i> &#x26; pepper '), '1 ½ tsp salt & pepper');
});

test('refuses other websites and bad requests (before fetching anything)', async () => {
  const req = (url, origin) => new Request(url, { headers: origin ? { Origin: origin } : {} });
  let res = await worker.fetch(req('https://helper.example/?url=https://example.com/', 'https://evil.example'));
  assert.equal(res.status, 403);
  res = await worker.fetch(req('https://helper.example/?url=http://localhost/', 'https://tomhamlett7-lgtm.github.io'));
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://tomhamlett7-lgtm.github.io');
});
