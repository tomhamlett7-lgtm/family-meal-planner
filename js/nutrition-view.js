// Nutrition screens (part of the Recipes tab). Everything here is an ESTIMATE.
//   recipe page panel          nutritionPanelHtml()
//   #recipes/nutrition/ID      which ingredients have info
//   #recipes/food/ID/NAME      add or change one food's info

import { getAll, get, put, remove } from './db.js';
import { getUnit } from './units.js';
import {
  NUTRIENTS, foodId, recipeNutrition, unitsNeedingWeight, amountInBasis, buildFood, nutrientText,
} from './nutrition.js';
import { searchOff } from './off.js';
import { esc, toast, confirmBox } from './ui.js';

const SOURCE_NOTE = 'Estimates from Open Food Facts and packet labels. Not exact: use as a rough guide.';

const recipeHref = r => `#recipes/view/${encodeURIComponent(r.id)}`;
const listHref = r => `#recipes/nutrition/${encodeURIComponent(r.id)}`;
const foodHref = (r, name) => `#recipes/food/${encodeURIComponent(r.id)}/${encodeURIComponent(name)}`;
const unitWord = u => getUnit(u)?.label ?? u;

// ---------- Panel on the recipe page ----------

export function nutritionPanelHtml(recipe, foods) {
  const est = recipeNutrition(recipe, new Map(foods.map(f => [f.id, f])));
  if (est.counted === 0) {
    return `
      <section class="panel">
        <h2>Nutrition <span class="est-tag">estimate</span></h2>
        <p class="muted">No nutrition info yet. It’s optional.</p>
        <a class="btn btn-secondary btn-block" href="${listHref(recipe)}">Add nutrition info</a>
      </section>`;
  }
  const left = [
    ...est.missingInfo,
    ...est.missingWeight.map(m => m.name),
  ];
  return `
    <section class="panel">
      <h2>Per portion <span class="est-tag">estimate</span></h2>
      <div class="macro-grid">
        ${NUTRIENTS.map(n => `
          <div class="macro"><span class="macro-num">~${esc(nutrientText(n.id, est.perPortion[n.id]))}</span><span class="macro-label">${n.label}</span></div>`).join('')}
      </div>
      ${left.length ? `<p class="warn-text">⚠️ Doesn’t include: ${esc([...new Set(left)].join(', '))}. So the real numbers are higher.</p>` : ''}
      <p class="hint">${SOURCE_NOTE}</p>
      <a class="btn btn-ghost btn-block" href="${listHref(recipe)}">Nutrition info for ingredients</a>
    </section>`;
}

// ---------- Which ingredients have info ----------

export async function showNutritionList(main, recipe) {
  const startHash = location.hash;
  const foods = new Map((await getAll('foods')).map(f => [f.id, f]));
  if (location.hash !== startHash) return;

  const rows = [];
  const seen = new Set();
  for (const ing of recipe.ingredients) {
    const id = foodId(ing.name);
    let status;
    let ok = false;
    const food = foods.get(id);
    if (ing.amount === null) {
      status = 'No amount, so not counted';
      ok = null;
    } else if (!food) {
      status = 'Needs info';
    } else if (amountInBasis(ing.amount, ing.unit, food) === null) {
      status = `Needs the weight of 1 ${unitWord(ing.unit)}`;
    } else {
      status = '✓ Ready';
      ok = true;
    }
    const key = `${id}|${status}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ name: ing.name, status, ok });
  }

  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="${recipeHref(recipe)}">‹ Back to recipe</a>
      <h1>Nutrition info</h1>
      <p class="intro">For ${esc(recipe.name)}. Tap an ingredient to add or change its info. Info is shared by all recipes that use the same ingredient name.</p>
    </header>
    <ul class="card-list">
      ${rows.map(r => r.ok === null ? `
        <li><div class="card card-row card-flat"><span class="card-title">${esc(r.name)}</span><span class="status muted">${esc(r.status)}</span></div></li>` : `
        <li><a class="card card-row" href="${foodHref(recipe, r.name)}">
          <span class="card-title">${esc(r.name)}</span>
          <span class="status ${r.ok ? 'status-ok' : 'status-todo'}">${esc(r.status)}</span>
        </a></li>`).join('')}
    </ul>
    <p class="hint">${SOURCE_NOTE}</p>`;
}

// ---------- One food ----------

export async function showFood(main, recipe, name) {
  const startHash = location.hash;
  const id = foodId(name);
  const [food, recipes] = await Promise.all([get('foods', id), getAll('recipes')]);
  if (location.hash !== startHash) return;

  // Every unit this food is used in, across ALL recipes.
  const usedUnits = recipes.flatMap(r => r.ingredients)
    .filter(i => foodId(i.name) === id && i.amount !== null)
    .map(i => i.unit);

  const state = {
    basis: food?.basis ?? 'g',
    values: { ...(food?.per100 ?? {}) },
    // Weights as the person sees/types them. 'ml' and 'g' are shown per 100 ("100 ml weighs __ g").
    wText: Object.fromEntries(Object.entries(food?.weights ?? {}).map(([u, w]) =>
      [u, String(u === 'ml' || u === 'g' ? Math.round(w * 100 * 100) / 100 : w)])),
    source: food?.source ?? { type: 'packet', label: '' },
    filledFrom: null,
  };

  // Which weights to ask for, given the basis. Volume units share one "100 ml weighs" question.
  const weightQuestions = () => {
    const needs = unitsNeedingWeight({ basis: state.basis, weights: {} }, usedUnits);
    const qs = [];
    for (const u of needs) {
      const group = getUnit(u).group;
      if (group === 'volume') { if (!qs.includes('ml')) qs.push('ml'); }
      else if (group === 'weight') { if (!qs.includes('g')) qs.push('g'); }
      else if (!qs.includes(u)) qs.push(u);
    }
    return qs;
  };
  const weightLabel = u => {
    if (u === 'ml') return { before: '100 ml weighs', after: 'g' };
    if (u === 'g') return { before: '100 g is', after: 'ml' };
    return { before: `1 ${unitWord(u)} weighs`, after: state.basis };
  };
  const weightShown = u => state.wText[u] ?? '';

  const render = () => {
    const qs = weightQuestions();
    main.innerHTML = `
      <header class="page-head">
        <a class="back" href="${listHref(recipe)}">‹ Back</a>
        <h1>${esc(name)}</h1>
        <p class="intro">Nutrition info <span class="est-tag">estimate</span></p>
      </header>

      <section class="panel">
        <h2>🔎 Find it on Open Food Facts</h2>
        <form id="search-form" class="search-row">
          <label class="visually-hidden" for="q">Search for</label>
          <input id="q" type="search" value="${esc(name)}" autocomplete="off">
          <button class="btn btn-secondary" type="submit">Search</button>
        </form>
        <p class="hint">Needs signal. Pick the product closest to what you buy.<br>
          Food data from <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, under the Open Database Licence.</p>
        <div id="results" aria-live="polite"></div>
      </section>

      <form id="food-form" novalidate>
        <div id="form-errors" class="errors" role="alert" tabindex="-1" hidden></div>
        ${state.filledFrom ? `<p class="notice">Filled in from <strong>${esc(state.filledFrom)}</strong>. Check it looks like what you buy, then Save.</p>` : ''}
        <div class="field">
          <label class="label" for="basis">Numbers are per</label>
          <select id="basis" name="basis">
            <option value="g" ${state.basis === 'g' ? 'selected' : ''}>100 g</option>
            <option value="ml" ${state.basis === 'ml' ? 'selected' : ''}>100 ml</option>
          </select>
          <p class="hint">Copy these from the “per 100 g” column on the packet, or search above.</p>
        </div>
        <div class="macro-inputs">
          ${NUTRIENTS.map(n => `
            <label class="field">
              <span class="label">${n.label} <small>(${n.unit})</small></span>
              <input name="${n.id}" inputmode="decimal" value="${esc(state.values[n.id] ?? '')}" autocomplete="off">
            </label>`).join('')}
        </div>
        ${qs.length ? `
          <fieldset class="field">
            <legend class="label">Weights</legend>
            <p class="hint">Your recipes measure this in ${esc(qs.map(u => (u === 'ml' ? 'spoons/ml' : u === 'g' ? 'grams' : unitWord(u))).join(', '))}. To count it, we need to know what that weighs. Leave empty to skip.</p>
            ${qs.map(u => { const l = weightLabel(u); return `
              <label class="weight-row">
                <span>${esc(l.before)}</span>
                <input name="w-${u}" inputmode="decimal" value="${esc(weightShown(u))}" autocomplete="off" aria-label="${esc(`${l.before} (${l.after})`)}">
                <span>${esc(l.after)}</span>
              </label>`; }).join('')}
          </fieldset>` : ''}
        <p class="hint">Source: ${state.source.type === 'off'
          ? `Open Food Facts: ${esc(state.source.label)}`
          : 'typed in by hand (packet label)'}</p>
        <button type="submit" class="btn btn-primary btn-block">Save</button>
        <a class="btn btn-ghost btn-block" href="${listHref(recipe)}">Cancel</a>
      </form>
      ${food ? '<button type="button" class="btn btn-danger btn-block" id="remove-food">Remove nutrition info</button>' : ''}`;
    bind(qs);
  };

  const readForm = qs => {
    const f = main.querySelector('#food-form').elements;
    state.basis = f.basis.value;
    for (const n of NUTRIENTS) state.values[n.id] = f[n.id].value;
    for (const u of qs) {
      const raw = f[`w-${u}`].value.trim();
      if (raw === '') delete state.wText[u];
      else state.wText[u] = raw; // buildFood checks it
    }
  };

  const bind = qs => {
    const form = main.querySelector('#food-form');
    form.addEventListener('input', e => {
      main.querySelector('#form-errors').hidden = true;
      // Changed a number by hand after picking a product? Say so in the source.
      if (state.source.type === 'off' && NUTRIENTS.some(n => n.id === e.target.name) && !state.source.label.endsWith('(changed by hand)')) {
        state.source = { ...state.source, label: `${state.source.label} (changed by hand)` };
      }
    });
    form.elements.basis.addEventListener('change', () => { readForm(qs); render(); });

    main.querySelector('#search-form').addEventListener('submit', async e => {
      e.preventDefault();
      const q = main.querySelector('#q').value.trim();
      if (!q) return;
      const box = main.querySelector('#results');
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      box.innerHTML = '<p class="muted">Searching…</p>';
      const res = await searchOff(q);
      btn.disabled = false;
      if (!res.ok) { box.innerHTML = `<p class="warn-text">${esc(res.error)}</p>`; return; }
      if (!res.results.length) { box.innerHTML = '<p class="muted">Nothing with nutrition info found. Try fewer words, or type it from the packet.</p>'; return; }
      box.innerHTML = `<ul class="card-list off-results">${res.results.map((r, i) => `
        <li><button type="button" class="card card-button" data-i="${i}">
          <span class="card-title">${esc(r.label)}</span>
          <span class="card-sub">${r.quantity ? `${esc(r.quantity)} · ` : ''}${r.per100.kcal} kcal · ${r.per100.protein} g protein per 100 ${r.basis}</span>
        </button></li>`).join('')}</ul>`;
      box.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
        readForm(qs);
        const r = res.results[Number(b.dataset.i)];
        state.basis = r.basis;
        state.values = { ...r.per100 };
        state.source = { type: 'off', label: r.label, code: r.code };
        state.filledFrom = r.label;
        // A tin or pack in the recipe + the product's pack size = a sensible suggestion.
        if (r.packSize) {
          for (const u of ['tin', 'pack']) {
            if (usedUnits.includes(u) && state.wText[u] === undefined) state.wText[u] = String(r.packSize);
          }
        }
        render();
        main.querySelector('#food-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }));
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      readForm(qs);
      // Only keep weights the form is asking for (relevant to the chosen basis).
      const weights = Object.fromEntries(qs.filter(u => state.wText[u] !== undefined).map(u => [u, state.wText[u]]));
      const { errors, food: saved } = buildFood({ name, basis: state.basis, ...state.values, weights, source: state.source }, food);
      const box = main.querySelector('#form-errors');
      if (errors.length) {
        box.innerHTML = `<p><strong>Nearly there. Please fix:</strong></p><ul>${errors.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
        box.hidden = false;
        box.focus();
        box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      await put('foods', saved);
      location.hash = listHref(recipe);
      toast('Nutrition info saved');
    });

    main.querySelector('#remove-food')?.addEventListener('click', async () => {
      const ok = await confirmBox(`Remove the nutrition info for ${name}? It’s used by every recipe with this ingredient. You can undo straight after.`, 'Remove');
      if (!ok) return;
      await remove('foods', food.id);
      location.hash = listHref(recipe);
      toast('Nutrition info removed', async () => {
        await put('foods', food);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
    });
  };

  render();
}
