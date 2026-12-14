import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert, canCombine, parseAmount, formatAmount, formatQty } from '../js/units.js';

test('converts within the same group', () => {
  assert.equal(convert(1.5, 'kg', 'g'), 1500);
  assert.equal(convert(250, 'g', 'kg'), 0.25);
  assert.equal(convert(2, 'l', 'ml'), 2000);
  assert.equal(convert(1, 'tbsp', 'ml'), 15);
  assert.equal(convert(3, 'tsp', 'tbsp'), 1);
});

test('never guesses between different kinds of unit', () => {
  assert.equal(convert(100, 'g', 'ml'), null);     // weight vs volume
  assert.equal(convert(1, 'tin', 'g'), null);
  assert.equal(convert(1, 'whole', 'clove'), null);
  assert.equal(convert(1, 'tin', 'pack'), null);
  assert.equal(convert(1, 'cup', 'ml'), null);     // unknown unit
  assert.equal(canCombine('g', 'kg'), true);
  assert.equal(canCombine('whole', 'g'), false);
});

test('reads amounts the way people type them', () => {
  assert.equal(parseAmount('200'), 200);
  assert.equal(parseAmount(' 1.5 '), 1.5);
  assert.equal(parseAmount('.5'), 0.5);
  assert.equal(parseAmount('1/2'), 0.5);
  assert.equal(parseAmount('1 1/2'), 1.5);
  assert.equal(parseAmount('½'), 0.5);
  assert.equal(parseAmount('1½'), 1.5);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount(undefined), null);
});

test('rejects amounts that are not numbers', () => {
  for (const bad of ['abc', '1/0', '-2', '2kg', '1..5', '1,000']) {
    assert.ok(Number.isNaN(parseAmount(bad)), `expected "${bad}" to be rejected`);
  }
});

test('formats amounts tidily', () => {
  assert.equal(formatAmount(0.1 + 0.2), '0.3');
  assert.equal(formatAmount(1 / 3), '0.33');
  assert.equal(formatAmount(500), '500');
  assert.equal(formatQty(500, 'g'), '500 g');
  assert.equal(formatQty(2, 'tin'), '2 tins');
  assert.equal(formatQty(1, 'tin'), '1 tin');
  assert.equal(formatQty(3, 'whole'), '3');
  assert.equal(formatQty(null, ''), '');
});
