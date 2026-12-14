// The Cupboard tab.
//   #cupboard                         list + "Check before you shop"
//   #cupboard/new                     add food we have
//   #cupboard/new/NAME/UNIT/AMOUNT    add, pre-filled (from "Check before you shop")
//   #cupboard/edit/ID                 change or remove an item

import { getAll, put, remove, applyChanges } from './db.js';
import { UNITS, formatAmount, formatQty } from './units.js';
import { buildCupboardItem } from './cupboard-model.js';
import { addToCupboard } from './wrapup.js';
import { buildShoppingList, qtyText } from './shopping.js';
import { todayKey, startOfWeek, addDays } from './dates.js';
import { esc, toast, confirmBox, refresh } from './ui.js';

const INTRO = 'Food we already have, so we don’t buy it twice.';

const dec = s => (s ? decodeURIComponent(s) : '');
const itemQty = i => (i.amount === null ? 'Some' : formatQty(i.amount, i.unit));

export async function showCupboard(main, parts) {
  const [mode, a, b, c] = parts;
  const startHash = location.hash;
  const stillHere = () => location.hash === startHash;

  const [items, recipes] = await Promise.all([getAll('cupboard'), getAll('recipes')]);
  if (!stillHere()) return;
  const names = suggestionNames(recipes, items);

  if (mode === 'new') {
    return showForm(main, null, items, names, { name: dec(a), unit: dec(b), amount: dec(c) });
  }
  if (mode === 'edit' && a) {
    const item = items.find(i => i.id === dec(a));
    if (!item) { location.replace('#cupboard'); return; }
    return showForm(main, item, items, names);
  }
  const meals = await getAll('meals');
  if (stillHere()) showList(main, items, meals, recipes);
}

// Names from recipes first, so cupboard items match the shopping list.
function suggestionNames(recipes, items) {
  const seen = new Map();
  const add = n => { const k = n.trim().toLowerCase(); if (k && !seen.has(k)) seen.set(k, n.trim()); };
  recipes.forEach(r => r.ingredients.forEach(i => add(i.name)));
  items.forEach(i => add(i.name));
  return [...seen.values()].sort((x, y) => x.localeCompare(y, 'en-GB'));
}

// ---------- List ----------

function showList(main, items, meals, recipes) {
  items.sort((x, y) => x.name.localeCompare(y.name, 'en-GB'));

  // "Check before you shop": what the rest of this week still needs to buy.
  const from = todayKey();
  const to = addDays(startOfWeek(from), 6);
  const week = buildShoppingList({ meals, recipes, cupboard: items, from, to });

  const checkSection = week.toBuy.length ? `
    <details class="panel check" ${items.length === 0 ? 'open' : ''}>
      <summary><strong>Check before you shop</strong> <span class="muted">(${week.toBuy.length} for this week)</span></summary>
      <p class="hint">This week’s meals need these. Already got any at home? Tap it to add it.</p>
      <ul class="check-list">
        ${week.toBuy.map(i => `
          <li><a class="check-item" href="#cupboard/new/${encodeURIComponent(i.name)}/${encodeURIComponent(i.buy.unit)}/${encodeURIComponent(formatAmount(i.buy.amount))}">
            <span>${esc(i.name)}</span><span class="muted">need ${esc(qtyText(i.buy))}</span>
          </a></li>`).join('')}
      </ul>
    </details>` : '';

  main.innerHTML = `
    <header class="page-head">
      <h1>Cupboard</h1>
      <p class="intro">${INTRO}</p>
    </header>
    <a class="btn btn-primary btn-block" href="#cupboard/new">+ Add food we have</a>
    ${checkSection}
    ${items.length >= 8 ? `
      <label class="search">
        <span class="visually-hidden">Find food</span>
        <input type="search" id="cup-search" placeholder="Find food…" autocomplete="off">
      </label>` : ''}
    ${items.length ? `
      <ul class="card-list" id="cup-list">
        ${items.map(i => `
          <li data-name="${esc(i.name.toLowerCase())}">
            <a class="card card-row" href="#cupboard/edit/${encodeURIComponent(i.id)}">
              <span class="card-title">${esc(i.name)}</span>
              <span class="cup-qty">${esc(itemQty(i))}</span>
            </a>
          </li>`).join('')}
      </ul>
      <p id="no-match" class="muted" hidden>Nothing matches that. Try a different word.</p>` : `
      <div class="empty">
        <p class="empty-icon" aria-hidden="true">🥫</p>
        <p><strong>Nothing here yet.</strong></p>
        <p>Add food you already have, like tins or pasta, and the shopping list will take it off.</p>
      </div>`}`;

  const search = main.querySelector('#cup-search');
  search?.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    main.querySelectorAll('#cup-list li').forEach(li => {
      li.hidden = !li.dataset.name.includes(q);
      if (!li.hidden) shown++;
    });
    main.querySelector('#no-match').hidden = shown > 0;
  });
}

// ---------- Add / change ----------

function showForm(main, item, items, names, prefill = {}) {
  const start = item
    ? { name: item.name, amount: formatAmount(item.amount), unit: item.unit }
    : { name: prefill.name ?? '', amount: prefill.amount ?? '', unit: prefill.unit ?? '' };

  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="#cupboard">‹ Back</a>
      <h1>${item ? 'Change' : 'Add food we have'}</h1>
    </header>
    <datalist id="food-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <form id="cup-form" novalidate>
      <div id="form-errors" class="errors" role="alert" tabindex="-1" hidden></div>
      <label class="field">
        <span class="label">What is it?</span>
        <input name="name" value="${esc(start.name)}" placeholder="e.g. Chopped tomatoes" autocomplete="off" list="food-names">
      </label>
      <div class="field">
        <span class="label" id="amt-label">How much?</span>
        <p class="hint">Not sure? Leave it empty and we’ll call it “some”. The shopping list will remind you to check it.</p>
        <div class="ing-qty cup-qty-row">
          <input name="amount" aria-labelledby="amt-label" placeholder="Amount" inputmode="decimal" value="${esc(start.amount)}" autocomplete="off">
          <select name="unit" aria-label="Unit">
            <option value="">unit…</option>
            ${UNITS.map(u => `<option value="${u.id}" ${u.id === start.unit ? 'selected' : ''}>${esc(u.label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Save</button>
      <a class="btn btn-ghost btn-block" href="#cupboard">Cancel</a>
    </form>
    ${item ? `
      <button type="button" class="btn btn-secondary btn-block" id="used-up">We’ve used it all up</button>` : ''}`;

  const form = main.querySelector('#cup-form');
  const errorsBox = form.querySelector('#form-errors');
  form.addEventListener('input', () => { errorsBox.hidden = true; });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = form.elements;
    const { errors, item: saved } = buildCupboardItem({ name: f.name.value, amount: f.amount.value, unit: f.unit.value }, item);
    if (errors.length) {
      errorsBox.innerHTML = `<p><strong>Nearly there. Please fix:</strong></p><ul>${errors.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      errorsBox.hidden = false;
      errorsBox.focus();
      return;
    }
    // New item that matches one we already have (same name, same kind of unit)? Top it up.
    if (!item && saved.amount !== null) {
      const res = addToCupboard(items, [saved]);
      const merged = res.put[0];
      if (items.some(i => i.id === merged.id)) { // it topped up an existing item
        await applyChanges({ put: { cupboard: res.put } });
        location.hash = '#cupboard';
        toast(`Added to your ${merged.name}: now ${formatQty(merged.amount, merged.unit)}`, async () => {
          await applyChanges({ put: { cupboard: res.undo.put }, remove: { cupboard: res.undo.remove } });
          refresh();
        });
        return;
      }
    }
    await put('cupboard', saved);
    location.hash = '#cupboard';
    toast('Saved');
  });

  main.querySelector('#used-up')?.addEventListener('click', async () => {
    const ok = await confirmBox(`Take ${item.name} out of the cupboard? You can undo straight after.`, 'Take out');
    if (!ok) return;
    await remove('cupboard', item.id);
    location.hash = '#cupboard';
    toast(`${item.name} taken out`, async () => {
      await put('cupboard', item);
      refresh();
    });
  });
}

