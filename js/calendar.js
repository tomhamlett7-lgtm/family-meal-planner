// The Calendar tab.
//   #calendar               this week
//   #calendar/week/DATE     the week starting Monday DATE
//   #calendar/add/DATE      pick a recipe to cook on DATE
//   #calendar/meal/ID       change a planned meal (portions, leftovers, dates)

import { getAll, get, put, remove, applyChanges } from './db.js';
import { cookMeal, uncookMeal, wrapUpItems, portionsLeftOver } from './wrapup.js';
import { todayKey, startOfWeek, weekDays, weekLabel, shortDay, longDay, addDays, isKey, daysBetween } from './dates.js';
import { newMeal, buildMeal, entriesForDay, MAX_PORTIONS } from './meal-model.js';
import { esc, toast, confirmBox, refresh } from './ui.js';
import { backupReminderHtml } from './more.js';

const INTRO = 'Plan the week: 🍳 is the day you cook a meal, 🍽️ is the day you eat it.';

const people = n => `${n} ${n === 1 ? 'person' : 'people'}`;
const portionsWord = n => `${n} portion${n === 1 ? '' : 's'}`;
const weekHref = dateKey => `#calendar/week/${startOfWeek(dateKey)}`;

export async function showCalendar(main, parts) {
  const [mode, arg] = parts;
  const startHash = location.hash;
  const stillHere = () => location.hash === startHash;

  if (mode === 'add' && isKey(arg)) {
    const recipes = await getAll('recipes');
    if (stillHere()) showPicker(main, arg, recipes);
    return;
  }
  if (mode === 'meal' && arg) {
    const meal = await get('meals', decodeURIComponent(arg));
    if (!stillHere()) return;
    if (!meal) { location.replace('#calendar'); return; }
    const recipe = await get('recipes', meal.recipeId);
    if (stillHere()) showMeal(main, meal, recipe);
    return;
  }
  const monday = startOfWeek(mode === 'week' && isKey(arg) ? arg : todayKey());
  const [meals, recipes] = await Promise.all([getAll('meals'), getAll('recipes')]);
  if (stillHere()) showWeek(main, monday, meals, recipes);
}

// ---------- Week ----------

function showWeek(main, monday, meals, recipes) {
  const today = todayKey();
  const thisMonday = startOfWeek(today);
  // Use the recipe's current name (in case it was renamed); fall back to the saved copy.
  const names = new Map(recipes.map(r => [r.id, r.name]));
  const nameOf = meal => names.get(meal.recipeId) ?? meal.recipeName;

  const days = weekDays(monday).map(key => ({ key, entries: entriesForDay(meals, key) }));
  const weekIsEmpty = days.every(d => d.entries.length === 0);

  const entryHtml = ({ meal, cook, eatPortions }) => {
    const eat = eatPortions > 0;
    const icons = (cook ? '🍳' : '') + (eat ? '🍽️' : '');
    let sub;
    if (cook && eat) {
      sub = eatPortions === meal.portions
        ? `Cook &amp; eat · ${people(eatPortions)}`
        : `Cook ${portionsWord(meal.portions)} · ${people(eatPortions)} eat today`;
    } else if (cook) {
      sub = `Cook ${portionsWord(meal.portions)} · eat another day`;
    } else {
      sub = `Leftovers from ${shortDay(meal.cookDate)} · ${people(eatPortions)}`;
    }
    if (cook && meal.cooked) sub = eat ? `✅ Cooked · ${people(eatPortions)} eat today` : '✅ Cooked';
    const label = `${cook ? 'Cook' : ''}${cook && eat ? ' and ' : ''}${eat ? 'eat' : ''} ${nameOf(meal)}`;
    return `
      <li>
        <a class="meal ${cook ? 'meal-cook' : 'meal-eat'}" href="#calendar/meal/${encodeURIComponent(meal.id)}"
           aria-label="${esc(label)}">
          <span class="meal-icons" aria-hidden="true">${icons}</span>
          <span class="meal-text">
            <span class="meal-name">${esc(nameOf(meal))}</span>
            <span class="meal-sub">${sub}</span>
          </span>
        </a>
      </li>`;
  };

  main.innerHTML = `
    <header class="page-head">
      <h1>Calendar</h1>
      <p class="intro">${INTRO}</p>
    </header>
    ${backupReminderHtml(meals.length > 0 || recipes.length > 0)}
    ${wrapUpHtml(meals, nameOf)}

    <nav class="week-nav" aria-label="Choose week">
      <a class="btn btn-secondary" href="#calendar/week/${addDays(monday, -7)}" aria-label="Previous week">‹</a>
      <span class="week-label">${weekLabel(monday)}</span>
      <a class="btn btn-secondary" href="#calendar/week/${addDays(monday, 7)}" aria-label="Next week">›</a>
    </nav>
    ${monday !== thisMonday ? '<a class="this-week" href="#calendar">Back to this week</a>' : ''}

    ${weekIsEmpty ? `
      <div class="empty empty-small">
        <p><strong>Nothing planned this week.</strong></p>
        <p>Tap <strong>+ Add a meal</strong> on the day you’ll cook it.</p>
      </div>` : ''}

    <div class="days">
      ${days.map(({ key, entries }) => `
        <section class="day ${key === today ? 'day-today' : ''} ${key < today ? 'day-past' : ''}" aria-label="${longDay(key)}">
          <h2>${shortDay(key)}${key === today ? ' <span class="today-tag">Today</span>' : ''}</h2>
          ${entries.length ? `<ul class="meals">${entries.map(entryHtml).join('')}</ul>` : ''}
          <a class="add-meal" href="#calendar/add/${key}">+ Add a meal</a>
        </section>`).join('')}
    </div>`;
  bindWrapUp(main, meals);
}

// ---------- Wrap up (on the week page) ----------

function wrapUpHtml(meals, nameOf) {
  const { notCooked, spare } = wrapUpItems(meals, todayKey());
  if (!notCooked.length && !spare.length) return '';
  const day = m => shortDay(m.cookDate).split(' ')[0];
  return `
    <section class="panel wrapup" aria-label="Wrap up">
      <h2>🧽 Wrap up</h2>
      ${notCooked.length ? `
        <p class="hint">Did you cook these? Tapping <strong>Cooked it</strong> takes the food out of the cupboard.</p>
        <ul class="wrap-list">
          ${notCooked.map(m => `
            <li>
              <span class="wrap-name">${esc(nameOf(m))} <span class="muted">${day(m)}</span></span>
              <span class="wrap-actions">
                <button type="button" class="btn btn-primary btn-small" data-cooked="${esc(m.id)}">Cooked it</button>
                <a class="btn btn-ghost btn-small" href="#calendar/meal/${encodeURIComponent(m.id)}">Change</a>
              </span>
            </li>`).join('')}
        </ul>` : ''}
      ${spare.length ? `
        <p class="hint">Spare portions: plan when to eat them (next week is fine), or say they’ve gone.</p>
        <ul class="wrap-list">
          ${spare.map(m => `
            <li>
              <span class="wrap-name">${esc(nameOf(m))} <span class="muted">${portionsWord(portionsLeftOver(m))} spare</span></span>
              <span class="wrap-actions">
                <a class="btn btn-secondary btn-small" href="#calendar/meal/${encodeURIComponent(m.id)}">Plan them</a>
                <button type="button" class="btn btn-ghost btn-small" data-gone="${esc(m.id)}">They’ve gone</button>
              </span>
            </li>`).join('')}
        </ul>` : ''}
    </section>`;
}

function bindWrapUp(main, meals) {
  main.querySelectorAll('[data-cooked]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    await markCooked(meals.find(m => m.id === btn.dataset.cooked));
  }));
  main.querySelectorAll('[data-gone]').forEach(btn => btn.addEventListener('click', async () => {
    const meal = meals.find(m => m.id === btn.dataset.gone);
    // "Gone" = only the portions that were eaten were made. (Cooked meals don't affect shopping.)
    const eaten = meal.portions - portionsLeftOver(meal);
    await put('meals', { ...meal, portions: eaten, updatedAt: new Date().toISOString() });
    refresh();
    toast('Spare portions cleared', async () => { await put('meals', meal); refresh(); });
  }));
}

// ---------- Cooked it / undo ----------

async function markCooked(meal) {
  const [recipe, cupboard] = await Promise.all([get('recipes', meal.recipeId), getAll('cupboard')]);
  if (!recipe) {
    // Recipe deleted: we can't know what was used, so just mark it.
    await put('meals', { ...meal, cooked: { at: new Date().toISOString(), taken: [], check: [] } });
    refresh();
    toast('Marked as cooked');
    return;
  }
  const res = cookMeal(meal, recipe, cupboard);
  const cookedMeal = { ...meal, cooked: res.cooked, updatedAt: new Date().toISOString() };
  await applyChanges({ put: { cupboard: res.put, meals: [cookedMeal] }, remove: { cupboard: res.remove } });
  refresh();
  const n = res.cooked.taken.length;
  toast(n ? `Cooked! Took ${n} thing${n === 1 ? '' : 's'} out of the cupboard` : 'Marked as cooked',
    () => undoCooked(cookedMeal));
}

async function undoCooked(meal) {
  const cupboard = await getAll('cupboard');
  const res = uncookMeal(meal, cupboard);
  await applyChanges({ put: { cupboard: res.put, meals: [{ ...meal, cooked: null, updatedAt: new Date().toISOString() }] } });
  refresh();
  toast('Not cooked yet: put the food back in the cupboard');
}

// ---------- Pick a recipe ----------

function showPicker(main, dateKey, recipes) {
  recipes.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  const back = weekHref(dateKey);

  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="${back}">‹ Back to calendar</a>
      <h1>What are you cooking?</h1>
      <p class="intro">🍳 On ${longDay(dateKey)}. Tap a recipe to add it.</p>
    </header>
    ${recipes.length === 0 ? `
      <div class="empty">
        <p class="empty-icon" aria-hidden="true">📖</p>
        <p><strong>You haven’t added any recipes yet.</strong></p>
        <p>Add one first, then come back to the Calendar.</p>
        <a class="btn btn-primary" href="#recipes/new">+ Add a recipe</a>
      </div>` : `
      ${recipes.length >= 6 ? `
        <label class="search">
          <span class="visually-hidden">Find a recipe</span>
          <input type="search" id="pick-search" placeholder="Find a recipe…" autocomplete="off">
        </label>` : ''}
      <ul class="card-list" id="pick-list">
        ${recipes.map(r => `
          <li data-name="${esc(r.name.toLowerCase())}">
            <button type="button" class="card card-button" data-id="${esc(r.id)}">
              <span class="card-title">${esc(r.name)}</span>
              <span class="card-sub">Feeds ${r.serves}</span>
            </button>
          </li>`).join('')}
      </ul>
      <p id="no-match" class="muted" hidden>No recipes match that. Try a different word.</p>`}`;

  const search = main.querySelector('#pick-search');
  search?.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    main.querySelectorAll('#pick-list li').forEach(li => {
      li.hidden = !li.dataset.name.includes(q);
      if (!li.hidden) shown++;
    });
    main.querySelector('#no-match').hidden = shown > 0;
  });

  main.querySelector('#pick-list')?.addEventListener('click', async e => {
    const btn = e.target.closest('[data-id]');
    if (!btn) return;
    btn.disabled = true; // stop a double-tap adding it twice
    const recipe = recipes.find(r => r.id === btn.dataset.id);
    const meal = newMeal(recipe, dateKey);
    await put('meals', meal);
    location.hash = back;
    toast(`${recipe.name} added to ${shortDay(dateKey)}`, async () => {
      await remove('meals', meal.id);
      refresh();
    });
  });
}

// ---------- Change a meal ----------

function stepperHtml(name, value, label) {
  return `
    <div class="stepper">
      <button type="button" data-step="-1" aria-label="Fewer">−</button>
      <input name="${name}" inputmode="numeric" value="${esc(value)}" aria-label="${esc(label)}">
      <button type="button" data-step="1" aria-label="More">+</button>
    </div>`;
}

function eatRowHtml(eat) {
  return `
    <li class="eat-row">
      <input type="date" class="eat-date" value="${esc(eat.date)}" aria-label="Eat on">
      <div class="eat-people">
        ${stepperHtml('eat-portions', eat.portions, 'How many people')}
        <button type="button" class="ing-remove eat-remove" aria-label="Remove this day">✕</button>
      </div>
    </li>`;
}

function cookedHtml(meal) {
  if (meal.cooked) {
    const n = meal.cooked.taken.length;
    return `
      <div class="notice cooked-box">
        <p><strong>✅ Cooked.</strong> ${n ? `Took ${n} thing${n === 1 ? '' : 's'} out of the cupboard.` : 'Nothing needed taking out of the cupboard.'}</p>
        ${meal.cooked.check.length ? `<p>Check how much is left of: <strong>${esc(meal.cooked.check.join(', '))}</strong>, and update the Cupboard.</p>` : ''}
        <button type="button" class="btn btn-ghost btn-block" id="uncook">Undo: not cooked yet</button>
      </div>`;
  }
  if (meal.cookDate > todayKey()) return '';
  return `
    <button type="button" class="btn btn-primary btn-block" id="cooked">🍳 Cooked it</button>
    <p class="hint">Takes the food for this meal out of the Cupboard.</p>`;
}

function showMeal(main, meal, recipe) {
  const name = recipe?.name ?? meal.recipeName;
  const back = weekHref(meal.cookDate);

  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="${back}">‹ Back to calendar</a>
      <h1>${esc(name)}</h1>
      ${recipe ? `<p class="intro">Recipe feeds ${recipe.serves}. <a href="#recipes/view/${encodeURIComponent(recipe.id)}">See recipe</a></p>`
               : '<p class="notice">This recipe has been deleted, so it can’t go on the shopping list.</p>'}
    </header>
    ${cookedHtml(meal)}

    <form id="meal-form" novalidate>
      <div id="form-errors" class="errors" role="alert" tabindex="-1" hidden></div>

      <label class="field">
        <span class="label">🍳 Cook on</span>
        <input type="date" name="cookDate" value="${esc(meal.cookDate)}">
      </label>

      <div class="field">
        <span class="label">How many portions to make?</span>
        ${stepperHtml('portions', meal.portions, 'Portions to make')}
      </div>

      <fieldset class="field">
        <legend class="label">🍽️ Eat on</legend>
        <p class="hint">Pick each day you’ll eat it, and how many people.</p>
        <ol class="eat-rows" id="eat-rows">${meal.eats.map(eatRowHtml).join('')}</ol>
        <button type="button" class="btn btn-secondary btn-block" id="add-eat">+ Save some for another day</button>
      </fieldset>

      <p class="summary" id="summary" aria-live="polite"></p>

      <button type="submit" class="btn btn-primary btn-block">Save</button>
      <a class="btn btn-ghost btn-block" href="${back}">Cancel</a>
    </form>

    <button type="button" class="btn btn-danger btn-block" id="delete">Take off the calendar</button>`;

  const form = main.querySelector('#meal-form');
  const rows = form.querySelector('#eat-rows');
  const errorsBox = form.querySelector('#form-errors');
  let lastCookDate = meal.cookDate;
  let lastPortions = meal.portions;

  const read = () => ({
    cookDate: form.elements.cookDate.value,
    portions: form.elements.portions.value,
    eats: [...rows.querySelectorAll('.eat-row')].map(li => ({
      date: li.querySelector('.eat-date').value,
      portions: li.querySelector('[name="eat-portions"]').value,
    })),
  });

  const updateSummary = () => {
    const d = read();
    const made = Number(d.portions) || 0;
    const eaten = d.eats.reduce((s, e) => s + (Number(e.portions) || 0), 0);
    const spare = made - eaten;
    const late = isKey(d.cookDate) && d.eats.some(e => isKey(e.date) && daysBetween(d.cookDate, e.date) > 2);
    let text = `${made} made · ${eaten} eaten · `;
    if (spare > 0) text += `<strong>${spare} spare</strong>: freeze them, or tap “Save some for another day”.`;
    else if (spare < 0) text += `<strong class="warn">${-spare} too many eaten</strong>: make more, or eat fewer.`;
    else text += 'nothing spare.';
    if (late) text += '<br><span class="tip">Tip: food safety advice is to eat fridge leftovers within 2 days, or freeze them.</span>';
    form.querySelector('#summary').innerHTML = text;
  };

  const onChange = e => {
    errorsBox.hidden = true;
    const d = read();
    // Moving the cook day? Bring eat days that were on the old cook day along with it.
    if (e?.target?.name === 'cookDate' && isKey(d.cookDate) && d.cookDate !== lastCookDate) {
      rows.querySelectorAll('.eat-date').forEach(inp => {
        if (inp.value === lastCookDate) inp.value = d.cookDate;
      });
      lastCookDate = d.cookDate;
    }
    // Making fewer, with just one eat day that matched? Keep that day in step.
    const newPortions = Number(d.portions);
    if (e?.target?.name === 'portions' && Number.isInteger(newPortions)) {
      const only = rows.querySelectorAll('[name="eat-portions"]');
      if (only.length === 1 && Number(only[0].value) === lastPortions && newPortions < lastPortions) {
        only[0].value = newPortions;
      }
      lastPortions = newPortions;
    }
    updateSummary();
  };

  form.addEventListener('input', onChange);
  form.addEventListener('change', onChange);

  // + / − buttons (for portions and for each eat day).
  form.addEventListener('click', e => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const input = step.parentElement.querySelector('input');
      const n = (parseInt(input.value, 10) || 0) + Number(step.dataset.step);
      input.value = Math.min(MAX_PORTIONS, Math.max(1, n));
      onChange({ target: input });
      return;
    }
    const rm = e.target.closest('.eat-remove');
    if (rm) {
      rm.closest('.eat-row').remove();
      onChange();
    }
  });

  form.querySelector('#add-eat').addEventListener('click', () => {
    const d = read();
    const dates = d.eats.map(x => x.date).filter(isKey).sort();
    const from = dates.at(-1) ?? (isKey(d.cookDate) ? d.cookDate : todayKey());
    const spare = (Number(d.portions) || 0) - d.eats.reduce((s, x) => s + (Number(x.portions) || 0), 0);
    rows.insertAdjacentHTML('beforeend', eatRowHtml({ date: addDays(from, 1), portions: Math.max(1, spare) }));
    onChange();
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const { errors, meal: saved } = buildMeal(read(), meal);
    if (errors.length) {
      errorsBox.innerHTML = `<p><strong>Nearly there. Please fix:</strong></p><ul>${errors.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      errorsBox.hidden = false;
      errorsBox.focus();
      errorsBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (recipe) saved.recipeName = recipe.name; // keep the saved copy of the name up to date
    await put('meals', saved);
    location.hash = weekHref(saved.cookDate);
    toast('Saved');
  });

  main.querySelector('#delete').addEventListener('click', async () => {
    const ok = await confirmBox(`Take ${name} off the calendar? You can undo straight after.`, 'Take off');
    if (!ok) return;
    await remove('meals', meal.id);
    location.hash = back;
    toast('Taken off the calendar', async () => {
      await put('meals', meal);
      refresh();
    });
  });

  main.querySelector('#cooked')?.addEventListener('click', async e => {
    e.target.disabled = true;
    await markCooked(meal);
  });
  main.querySelector('#uncook')?.addEventListener('click', async () => {
    await undoCooked(meal);
  });

  updateSummary();
}
