// Run in UK time so British Summer Time changes are tested.
process.env.TZ = 'Europe/London';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toKey, addDays, daysBetween, startOfWeek, weekDays, isKey, shortDay, weekLabel } from '../js/dates.js';

test('adding days works across month, year and clock changes', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-28', 1), '2026-03-29'); // clocks go forward 29 Mar 2026
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(addDays('2026-10-25', 1), '2026-10-26'); // clocks go back 25 Oct 2026
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // leap year
  assert.equal(daysBetween('2026-03-28', '2026-03-31'), 3);
});

test('weeks start on Monday', () => {
  assert.equal(startOfWeek('2026-12-14'), '2026-12-14'); // Monday
  assert.equal(startOfWeek('2026-12-20'), '2026-12-14'); // Sunday
  assert.equal(startOfWeek('2027-01-01'), '2026-12-28');
  assert.deepEqual(weekDays('2026-12-14').slice(-1), ['2026-12-20']);
});

test('local midnight stays on the right day (BST)', () => {
  assert.equal(toKey(new Date(2026, 5, 1, 0, 30)), '2026-06-01');
});

test('checks date keys', () => {
  assert.ok(isKey('2026-12-14'));
  assert.ok(!isKey('2026-02-30'));
  assert.ok(!isKey('14/12/2026'));
  assert.ok(!isKey(undefined));
});

test('labels', () => {
  assert.equal(shortDay('2026-12-15'), 'Tue 15 Dec');
  assert.equal(weekLabel('2026-12-14'), '14 – 20 Dec 2026');
  assert.equal(weekLabel('2026-12-28'), '28 Dec – 3 Jan 2027');
});
