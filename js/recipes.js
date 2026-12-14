// The Recipes tab: list, view, add/edit, delete (with undo).
// Screens are chosen by the web address after the #:
//   #recipes            list
//   #recipes/new        add a recipe
//   #recipes/view/ID    one recipe
//   #recipes/edit/ID    change a recipe
// Using the address means the phone's Back button just works.

import { getAll, get, put, remove } from './db.js';
import { UNITS, formatAmount, formatQty } from './units.js';
import { buildRecipe } from './recipe-model.js';
import { esc, toast, confirmBox, refresh } from './ui.js';
import { backupReminderHtml } from './more.js';
import { nutritionPanelHtml, showNutritionList, showFood } from './nutrition-view.js';
import { showImport } from './import-view.js';

const INTRO = 'Your family’s recipes. Add the meals you cook, then plan them on the Calendar.';

export async function showRecipes(main, parts) {
  const [mode, rawId, rawName] = parts;
  const id = rawId ? decodeURIComponent(rawId) : null;
  const startHash = location.hash;
  // If someone taps somewhere else while we're loading, don't draw the old screen.
  const stillHere = () => location.hash === startHash;

  if (mode === 'import') {
    const recipes = await getAll('recipes');
    if (stillHere()) showImport(main, ingredientNames(recipes), rawId);
    return;
  }

  if (mode === 'new') {
    const names = ingredientNames(await getAll('recipes'));
    if (stillHere()) showForm(main, null, names);
    return;
  }

  if (['view', 'edit', 'nutrition', 'food'].includes(mode) && id) {
    const recipe = await get('recipes', id);
    if (!stillHere()) return;
    if (!recipe) { location.replace('#recipes'); return; }
    if (mode === 'view') {
      const foods = await getAll('foods');
      if (stillHere()) showRecipe(main, recipe, foods);
      return;
    }
    if (mode === 'nutrition') return showNutritionList(main, recipe);
    if (mode === 'food' && rawName) return showFood(main, recipe, decodeURIComponent(rawName));
    const names = ingredientNames(await getAll('recipes'));
    if (stillHere()) showForm(main, recipe, names);
    return;
  }

  const recipes = await getAll('recipes');
  if (!stillHere()) return;
  showList(main, recipes);
}

// ---------- List ----------

function showList(main, recipes) {
  recipes.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

  const empty = `
    <div class="empty">
      <p class="empty-icon" aria-hidden="true">📖</p>
      <p><strong>No recipes yet.</strong></p>
      <p>Tap <strong>Add a recipe</strong> above and start with a meal your family loves.</p>
    </div>`;

  const list = `
    <ul class="card-list" id="recipe-list">
      ${recipes.map(r => `
        <li data-name="${esc(r.name.toLowerCase())}">
          <a class="card" href="#recipes/view/${encodeURIComponent(r.id)}">
            <span class="card-title">${esc(r.name)}</span>
            <span class="card-sub">Feeds ${r.serves} · ${r.ingredients.length} ingredient${r.ingredients.length === 1 ? '' : 's'}</span>
          </a>
        </li>`).join('')}
    </ul>
    <p id="no-match" class="muted" hidden>No recipes match that. Try a different word.</p>`;

  main.innerHTML = `
    <header class="page-head">
      <h1>Recipes</h1>
      <p class="intro">${INTRO}</p>
    </header>
    ${backupReminderHtml(recipes.length > 0)}
    <div class="btn-pair">
      <a class="btn btn-primary" href="#recipes/new">+ Add a recipe</a>
      <a class="btn btn-secondary" href="#recipes/import">📥 Import</a>
    </div>
    ${recipes.length >= 6 ? `
      <label class="search">
        <span class="visually-hidden">Find a recipe</span>
        <input type="search" id="recipe-search" placeholder="Find a recipe…" autocomplete="off">
      </label>` : ''}
    ${recipes.length ? list : empty}`;

  const search = main.querySelector('#recipe-search');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      main.querySelectorAll('#recipe-list li').forEach(li => {
        const match = li.dataset.name.includes(q);
        li.hidden = !match;
        if (match) shown++;
      });
      main.querySelector('#no-match').hidden = shown > 0;
    });
  }
}

// ---------- One recipe ----------

// "From: bbcgoodfood.com" (a link) or "From: Cookbook photo"
function sourceHtml(source) {
  if (!source) return '';
  try {
    const u = new URL(source);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return ` · From <a href="${esc(u.href)}" target="_blank" rel="noopener">${esc(u.hostname.replace(/^www\./, ''))}</a>`;
    }
  } catch { /* not a link */ }
  return ` · From ${esc(source)}`;
}

function showRecipe(main, recipe, foods = []) {
  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="#recipes">‹ All recipes</a>
      <h1>${esc(recipe.name)}</h1>
      <p class="intro">Feeds ${recipe.serves}${sourceHtml(recipe.source)}</p>
    </header>

    <section class="panel">
      <h2>Ingredients</h2>
      <ul class="ing-list">
        ${recipe.ingredients.map(i => `
          <li>
            <span class="ing-qty-text">${i.amount === null ? 'as needed' : esc(formatQty(i.amount, i.unit))}</span>
            <span>${esc(i.name)}</span>
          </li>`).join('')}
      </ul>
    </section>

    <section class="panel">
      <h2>How to make it</h2>
      ${recipe.method
        ? `<p class="method">${esc(recipe.method)}</p>`
        : '<p class="muted">No steps written yet. Tap <strong>Change recipe</strong> to add some.</p>'}
    </section>

    ${nutritionPanelHtml(recipe, foods)}

    <a class="btn btn-primary btn-block" href="#recipes/edit/${encodeURIComponent(recipe.id)}">Change recipe</a>
    <button type="button" class="btn btn-danger btn-block" id="delete">Delete recipe</button>`;

  main.querySelector('#delete').addEventListener('click', async () => {
    const planned = (await getAll('meals')).filter(m => m.recipeId === recipe.id).length;
    const warning = planned
      ? ` It’s on the calendar ${planned === 1 ? 'once' : `${planned} times`}: those meals will stay, but won’t be on the shopping list.`
      : '';
    const ok = await confirmBox(`Delete “${recipe.name}”?${warning} You can undo straight after.`, 'Delete');
    if (!ok) return;
    await remove('recipes', recipe.id);
    location.hash = '#recipes';
    toast('Recipe deleted', async () => {
      await put('recipes', recipe);
      toast('Recipe brought back');
      refresh();
    });
  });
}

// ---------- Add / change ----------

// Every ingredient name already used, so the form can suggest them.
// Using the same name each time (e.g. always "Onion", not "Onions") lets the
// shopping list add them up.
function ingredientNames(recipes) {
  const seen = new Map();
  for (const r of recipes) {
    for (const i of r.ingredients) {
      const k = i.name.trim().toLowerCase();
      if (!seen.has(k)) seen.set(k, i.name.trim());
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'en-GB'));
}

function blankRow() {
  return { name: '', amount: '', unit: '' };
}

function rowHtml(row) {
  return `
    <li class="ing-row">
      <input class="ing-name" aria-label="Ingredient" placeholder="e.g. Minced beef"
             value="${esc(row.name)}" autocomplete="off" list="ingredient-names">
      <div class="ing-qty">
        <input class="ing-amount" aria-label="Amount" placeholder="Amount" inputmode="decimal"
               value="${esc(row.amount)}" autocomplete="off">
        <select class="ing-unit" aria-label="Unit">
          <option value="">unit…</option>
          ${UNITS.map(u => `<option value="${u.id}" ${u.id === row.unit ? 'selected' : ''}>${esc(u.label)}</option>`).join('')}
        </select>
        <button type="button" class="ing-remove" aria-label="Remove this ingredient">✕</button>
      </div>
    </li>`;
}

function showForm(main, recipe, names = []) {
  // Keep a draft as they type, so pressing Back by accident doesn't lose a long recipe.
  const draftKey = `draft:recipe:${recipe ? recipe.id : 'new'}`;
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey)); } catch { /* ignore broken draft */ }

  const start = draft ?? (recipe
    ? {
        name: recipe.name,
        serves: recipe.serves,
        method: recipe.method,
        ingredients: recipe.ingredients.map(i => ({ name: i.name, amount: formatAmount(i.amount), unit: i.unit })),
      }
    : { name: '', serves: 4, method: '', ingredients: [blankRow()] });
  if (!start.ingredients.length) start.ingredients.push(blankRow());

  const backHref = recipe ? `#recipes/view/${encodeURIComponent(recipe.id)}` : '#recipes';

  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="${backHref}">‹ Back</a>
      <h1>${recipe ? 'Change recipe' : 'Add a recipe'}</h1>
    </header>
    ${draft?.imported ? `
      <div class="notice">
        <p><strong>Imported${draft.source ? ` from ${esc(draft.source)}` : ''}.</strong> Check everything before saving, especially the amounts and units.</p>
        ${draft.imported.warnings?.length ? `<ul>${draft.imported.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      </div>` : draft ? '<p class="notice">We kept what you were typing last time.</p>' : ''}
    <datalist id="ingredient-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <form id="recipe-form" novalidate>
      <div id="form-errors" class="errors" role="alert" tabindex="-1" hidden></div>

      <label class="field">
        <span class="label">Recipe name</span>
        <input name="name" value="${esc(start.name)}" placeholder="e.g. Spaghetti bolognese" autocomplete="off">
      </label>

      <div class="field">
        <span class="label" id="serves-label">How many people does it feed?</span>
        <div class="stepper">
          <button type="button" data-step="-1" aria-label="Fewer people">−</button>
          <input name="serves" inputmode="numeric" aria-labelledby="serves-label" value="${esc(start.serves)}">
          <button type="button" data-step="1" aria-label="More people">+</button>
        </div>
      </div>

      <fieldset class="field">
        <legend class="label">Ingredients</legend>
        <p class="hint">Leave the amount empty for things like salt “to taste”. Try to use the same name each time (e.g. always “Onion”), so the shopping list can add them up.</p>
        <ol class="ing-rows" id="ing-rows">${start.ingredients.map(rowHtml).join('')}</ol>
        <button type="button" class="btn btn-secondary btn-block" id="add-ing">+ Add another ingredient</button>
      </fieldset>

      <label class="field">
        <span class="label">How to make it <small>(optional)</small></span>
        <textarea name="method" rows="6" placeholder="Write the steps here">${esc(start.method)}</textarea>
      </label>

      <button type="submit" class="btn btn-primary btn-block">Save recipe</button>
      <button type="button" class="btn btn-ghost btn-block" id="cancel">Cancel</button>
    </form>`;

  const form = main.querySelector('#recipe-form');
  const rows = form.querySelector('#ing-rows');
  const servesInput = form.elements.serves;
  let changed = Boolean(draft);

  // Imported recipes remember where they came from, even as the draft is re-saved.
  const imported = draft?.imported ?? null;
  const source = draft?.source ?? recipe?.source ?? '';
  const read = () => ({
    imported,
    source,
    name: form.elements.name.value,
    serves: servesInput.value,
    method: form.elements.method.value,
    ingredients: [...rows.querySelectorAll('.ing-row')].map(li => ({
      name: li.querySelector('.ing-name').value,
      amount: li.querySelector('.ing-amount').value,
      unit: li.querySelector('.ing-unit').value,
    })),
  });
  const saveDraft = () => {
    changed = true;
    try { localStorage.setItem(draftKey, JSON.stringify(read())); } catch { /* storage full: skip draft */ }
  };
  const clearDraft = () => localStorage.removeItem(draftKey);

  form.addEventListener('input', saveDraft);
  // Hide old error messages once they start fixing things (they're re-checked on Save).
  form.addEventListener('input', () => { form.querySelector('#form-errors').hidden = true; });
  form.addEventListener('change', saveDraft);

  form.querySelectorAll('[data-step]').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = (parseInt(servesInput.value, 10) || 0) + Number(btn.dataset.step);
      servesInput.value = Math.min(50, Math.max(1, n));
      saveDraft();
    });
  });

  form.querySelector('#add-ing').addEventListener('click', () => {
    rows.insertAdjacentHTML('beforeend', rowHtml(blankRow()));
    rows.lastElementChild.querySelector('.ing-name').focus();
    saveDraft();
  });

  rows.addEventListener('click', e => {
    const btn = e.target.closest('.ing-remove');
    if (!btn) return;
    const li = btn.closest('.ing-row');
    if (rows.children.length === 1) {
      li.querySelectorAll('input').forEach(i => { i.value = ''; });
      li.querySelector('select').value = '';
    } else {
      li.remove();
    }
    saveDraft();
  });

  form.querySelector('#cancel').addEventListener('click', async () => {
    if (changed && !(await confirmBox('Throw away what you’ve typed?', 'Throw away'))) return;
    clearDraft();
    location.hash = backHref;
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const { errors, recipe: saved } = buildRecipe(read(), recipe);
    const box = form.querySelector('#form-errors');
    if (errors.length) {
      box.innerHTML = `<p><strong>Nearly there. Please fix:</strong></p><ul>${errors.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      box.hidden = false;
      box.focus();
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    await put('recipes', saved);
    clearDraft();
    location.hash = `#recipes/view/${encodeURIComponent(saved.id)}`;
    toast('Recipe saved');
  });
}
