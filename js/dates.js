// Dates as simple text keys like '2026-12-14' (year-month-day, local time).
// Using text keys (not times) avoids the classic bug where British Summer Time
// shifts a meal onto the wrong day.

const DAY_MS = 24 * 60 * 60 * 1000;

export function toKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayKey() {
  return toKey(new Date());
}

export function isKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Work in UTC internally so clocks going forward/back never matter.
function keyToUtc(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function utcToKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(key, n) {
  return utcToKey(keyToUtc(key) + n * DAY_MS);
}

export function daysBetween(fromKey, toKey_) {
  return Math.round((keyToUtc(toKey_) - keyToUtc(fromKey)) / DAY_MS);
}

// Weeks start on Monday (UK).
export function startOfWeek(key) {
  const dow = new Date(keyToUtc(key)).getUTCDay(); // 0 = Sunday
  return addDays(key, -((dow + 6) % 7));
}

export function weekDays(mondayKey) {
  return Array.from({ length: 7 }, (_, i) => addDays(mondayKey, i));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(key) {
  const dt = new Date(keyToUtc(key));
  return { dow: dt.getUTCDay(), d: dt.getUTCDate(), m: dt.getUTCMonth(), y: dt.getUTCFullYear() };
}

// 'Tue 15 Dec'
export function shortDay(key) {
  const p = parts(key);
  return `${DAYS[p.dow]} ${p.d} ${MONTHS[p.m]}`;
}

// 'Tuesday 15 Dec'
export function longDay(key) {
  const p = parts(key);
  return `${LONG_DAYS[p.dow]} ${p.d} ${MONTHS[p.m]}`;
}

// '14 – 20 Dec 2026' or '28 Dec – 3 Jan 2027'
export function weekLabel(mondayKey) {
  const a = parts(mondayKey);
  const b = parts(addDays(mondayKey, 6));
  if (a.m === b.m) return `${a.d} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
}
