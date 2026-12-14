import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, readBackup, mergeData, backupIsDue, backupFileName } from '../js/backup.js';

const data = {
  recipes: [{ id: 'r1', name: 'Chilli', serves: 4, method: '', updatedAt: '2026-12-01T00:00:00Z',
    ingredients: [{ name: 'Beef', amount: 500, unit: 'g' }, { name: 'Salt', amount: null, unit: '' }] }],
  meals: [{ id: 'm1', recipeId: 'r1', recipeName: 'Chilli', cookDate: '2026-12-15', portions: 8,
    eats: [{ date: '2026-12-15', portions: 4 }, { date: '2026-12-16', portions: 4 }], updatedAt: '2026-12-01T00:00:00Z' }],
  cupboard: [{ id: 'c1', name: 'Rice', amount: null, unit: '', updatedAt: '2026-12-01T00:00:00Z' }],
  foods: [{ id: 'beef', name: 'Beef', basis: 'g', per100: { kcal: 200, protein: 20, carbs: 0, fat: 10 },
    weights: { pack: 500 }, source: { type: 'packet', label: '' }, updatedAt: '2026-12-01T00:00:00Z' }],
};

test('a backup survives a round trip exactly', () => {
  const text = JSON.stringify(makeBackup(data, new Date('2026-12-14T12:00:00Z')));
  const r = readBackup(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, data);
  assert.deepEqual(r.counts, { recipes: 1, meals: 1, cupboard: 1, foods: 1 });
  assert.equal(r.exportedAt, '2026-12-14T12:00:00.000Z');
});

test('file name has the date', () => {
  assert.match(backupFileName(new Date(2026, 11, 14)), /^family-meals-backup-2026-12-14\.json$/);
});

test('rejects files that are not our backups', () => {
  assert.equal(readBackup('not json').ok, false);
  assert.equal(readBackup('{"hello":1}').ok, false);
  assert.equal(readBackup('null').ok, false);
  assert.match(readBackup(JSON.stringify({ ...makeBackup(data), backupVersion: 99 })).error, /newer version/);
});

test('rejects a damaged backup completely (no half restores)', () => {
  const broken = makeBackup(data);
  broken.data.meals = [{ ...data.meals[0], cookDate: '15/12/2026' }];
  const r = readBackup(JSON.stringify(broken));
  assert.equal(r.ok, false);
  assert.match(r.error, /damaged entry in meals \(number 1\)/);

  const badUnit = makeBackup(data);
  badUnit.data.recipes = [{ ...data.recipes[0], ingredients: [{ name: 'Beef', amount: 500, unit: 'cups' }] }];
  assert.equal(readBackup(JSON.stringify(badUnit)).ok, false);

  const notList = makeBackup(data);
  notList.data.cupboard = 'oops';
  assert.equal(readBackup(JSON.stringify(notList)).ok, false);
});

test('a backup with a missing section is fine (treated as empty)', () => {
  const b = makeBackup(data);
  delete b.data.cupboard;
  delete b.data.foods; // backups from before nutrition was added
  const r = readBackup(JSON.stringify(b));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.cupboard, []);
  assert.deepEqual(r.data.foods, []);
});

test('rejects damaged food info', () => {
  const b = makeBackup(data);
  b.data.foods = [{ ...data.foods[0], per100: { kcal: 'lots' } }];
  assert.match(readBackup(JSON.stringify(b)).error, /damaged entry in food info/);
});

test('merge keeps everything and the newest version of shared items', () => {
  const mine = {
    recipes: [{ ...data.recipes[0], name: 'Chilli (my edit)', updatedAt: '2026-12-10T00:00:00Z' },
              { id: 'r2', name: 'Soup', updatedAt: '2026-12-01T00:00:00Z' }],
    meals: [], cupboard: [{ ...data.cupboard[0], updatedAt: '2026-11-01T00:00:00Z', amount: 1, unit: 'kg' }],
  };
  const merged = mergeData(mine, data);
  assert.deepEqual(merged.recipes.map(r => r.name).sort(), ['Chilli (my edit)', 'Soup']); // my newer edit wins
  assert.equal(merged.meals.length, 1);                                                    // theirs added
  assert.equal(merged.cupboard[0].amount, null);                                           // theirs is newer
});

test('backup reminder after 14 days', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  assert.equal(backupIsDue(null, now), true);
  assert.equal(backupIsDue('rubbish', now), true);
  assert.equal(backupIsDue('2026-12-10T12:00:00Z', now), false);
  assert.equal(backupIsDue('2026-11-29T12:00:00Z', now), true);
});
