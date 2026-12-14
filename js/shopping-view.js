// The Shopping tab.
//   #shopping              rest of this week (today to Sunday)
//   #shopping/FROM/TO      any dates, e.g. #shopping/2026-12-21/2026-12-27

import { getAll, applyChanges } from './db.js';
import { addToCupboard } from './wrapup.js';
import { todayKey, startOfWeek, addDays, shortDay, isKey } from './dates.js';
import { buildShoppingList, qtyText } from './shopping.js';
import { esc, toast, refresh } from './ui.js';

const INTRO = 'What to buy for the meals you’ve planned, minus what’s already in the cupboard.';

function presets() {
  const today = todayKey();
  const monday = startOfWeek(today);
  return [
    { label: 'Rest of this week', from: today, to: addDays(monday, 6) },
    { label: 'Next week', from: addDays(monday, 7), to: addDays(monday, 13) },
  ];
}

// Ticks are only a shopping-trip helper, so they live in simple browser storage.
// The amount is part of the key: if the plan changes and you need more, it un-ticks.
const tickKey = (from, to) => `ticks:${from}:${to}`;
const itemId = item => `${item.key}|${qtyText(item.buy)}`;
function loadTicks(from, to) {
  try { return new Set(JSON.parse(localStorage.getItem(tickKey(from, to))) ?? []); } catch { return new Set(); }
}
function saveTicks(from, to, ticks) {
  try { localStorage.setItem(tickKey(from, to), JSON.stringify([...ticks])); } catch { /* full: skip */ }
}

export async function showShopping(main, parts) {
  let [from, to] = parts;
  if (!isKey(from) || !isKey(to) || to < from) ({ from, to } = presets()[0]);
  const startHash = location.hash;

  const [meals, recipes, cupboard] = await Promise.all([getAll('meals'), getAll('recipes'), getAll('cupboard')]);
  if (location.hash !== startHash) return;
  const list = buildShoppingList({ meals, recipes, cupboard, from, to });

  render(main, list, from, to, cupboard);
}

function render(main, list, from, to, cupboard) {
  const ticks = loadTicks(from, to);
  const todo = list.toBuy.filter(i => !ticks.has(itemId(i)));
  const done = list.toBuy.filter(i => ticks.has(itemId(i)));
  const range = from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`;

  const itemHtml = (item, ticked) => {
    const details = [];
    if (item.exact) details.push(`(recipes need ${esc(item.exact)})`);
    if (item.have) details.push(`Need ${esc(qtyText(item.need))}, cupboard has ${esc(qtyText(item.have))}`);
    details.push(`For ${esc(item.sources.join(', '))}`);
    return `
      <li>
        <button type="button" class="shop-item ${ticked ? 'ticked' : ''}" data-id="${esc(itemId(item))}" aria-pressed="${ticked}">
          <span class="tick" aria-hidden="true">${ticked ? '✓' : ''}</span>
          <span class="shop-text">
            <span class="shop-main"><strong>${esc(qtyText(item.buy))}</strong> ${esc(item.name)}</span>
            <span class="shop-sub">${details.join('<br>')}</span>
            ${item.notes.map(n => `<span class="shop-note">⚠️ ${esc(n)}</span>`).join('')}
          </span>
        </button>
      </li>`;
  };

  const presetButtons = presets().map(p => {
    const on = p.from === from && p.to === to;
    return `<a class="seg ${on ? 'seg-on' : ''}" href="#shopping/${p.from}/${p.to}" ${on ? 'aria-current="true"' : ''}>${p.label}</a>`;
  }).join('');

  const nothingToCook = list.mealCount === 0 && list.problems.length === 0;

  main.innerHTML = `
    <header class="page-head">
      <h1>Shopping</h1>
      <p class="intro">${INTRO}</p>
    </header>

    <nav class="segments" aria-label="Which dates">${presetButtons}</nav>
    <details class="more">
      <summary>More options: pick your own dates</summary>
      <form id="range-form" class="range-form">
        <label class="field"><span class="label">From</span><input type="date" name="from" value="${from}"></label>
        <label class="field"><span class="label">To</span><input type="date" name="to" value="${to}"></label>
        <button class="btn btn-secondary btn-block" type="submit">Show list</button>
      </form>
    </details>

    <p class="range-label"><strong>${range}</strong> · ${list.mealCount} meal${list.mealCount === 1 ? '' : 's'} to cook${list.alreadyCooked ? ` <span class="muted">(${list.alreadyCooked} already cooked, so not included)</span>` : ''}</p>

    ${list.problems.length ? `
      <div class="errors"><p><strong>Heads up:</strong></p>
        <ul>${list.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}

    ${nothingToCook ? `
      <div class="empty">
        <p class="empty-icon" aria-hidden="true">🛒</p>
        ${list.alreadyCooked
          ? '<p><strong>Everything in these dates is already cooked.</strong></p><p>Nothing to buy. Plan more meals on the Calendar.</p>'
          : '<p><strong>Nothing to cook in these dates.</strong></p><p>Add meals on the Calendar (on the day you’ll cook them), then come back here.</p>'}
        <a class="btn btn-primary" href="#calendar/week/${startOfWeek(from)}">Go to Calendar</a>
      </div>` : `
      ${list.toBuy.length === 0 && !list.asNeeded.length ? '<p class="muted">Nothing to buy: you’ve got it all. 🎉</p>' : ''}
      ${todo.length ? `<h2>To buy (${todo.length})</h2><ul class="shop-list">${todo.map(i => itemHtml(i, false)).join('')}</ul>` : ''}
      ${list.toBuy.length && !todo.length ? '<p class="all-done">✅ All done. Everything’s in the trolley!</p>' : ''}

      ${list.asNeeded.length ? `
        <h2>Check you have these</h2>
        <ul class="plain-list">
          ${list.asNeeded.map(i => `<li><strong>${esc(i.name)}</strong> <span class="muted">for ${esc(i.sources.join(', '))}</span></li>`).join('')}
        </ul>` : ''}

      ${done.length ? `
        <h2>In the trolley (${done.length})</h2>
        <ul class="shop-list">${done.map(i => itemHtml(i, true)).join('')}</ul>
        <button type="button" class="btn btn-primary btn-block" id="to-cupboard">Done shopping: put these in the cupboard</button>
        <p class="hint">So the Cupboard knows what you’ve got. “Cooked it” on the Calendar takes it back out.</p>
        <button type="button" class="btn btn-ghost btn-block" id="untick">Untick everything</button>` : ''}

      ${list.covered.length ? `
        <details class="more">
          <summary>Already in the cupboard (${list.covered.length})</summary>
          <ul class="plain-list">
            ${list.covered.map(i => `<li><strong>${esc(i.name)}</strong> <span class="muted">need ${esc(qtyText(i.need))}</span></li>`).join('')}
          </ul>
        </details>` : ''}`}`;

  main.querySelector('#range-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements;
    if (isKey(f.from.value) && isKey(f.to.value)) {
      const [a, b] = [f.from.value, f.to.value].sort();
      location.hash = `#shopping/${a}/${b}`;
    }
  });

  main.querySelectorAll('.shop-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (ticks.has(id)) ticks.delete(id); else ticks.add(id);
      saveTicks(from, to, ticks);
      const y = window.scrollY;
      render(main, list, from, to, cupboard);
      window.scrollTo(0, y);
    });
  });

  main.querySelector('#untick')?.addEventListener('click', () => {
    saveTicks(from, to, new Set());
    render(main, list, from, to, cupboard);
  });

  main.querySelector('#to-cupboard')?.addEventListener('click', async e => {
    e.target.disabled = true;
    const res = addToCupboard(cupboard, done.map(i => ({ name: i.name, amount: i.buy.amount, unit: i.buy.unit })));
    await applyChanges({ put: { cupboard: res.put } });
    const oldTicks = new Set(ticks);
    saveTicks(from, to, new Set());
    refresh(); // the list now shows these as "already in the cupboard"
    toast(`Put ${done.length} thing${done.length === 1 ? '' : 's'} in the cupboard`, async () => {
      await applyChanges({ put: { cupboard: res.undo.put }, remove: { cupboard: res.undo.remove } });
      saveTicks(from, to, oldTicks);
      refresh();
    });
  });
}
