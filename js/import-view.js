// #recipes/import: bring a recipe in from a website, a cookbook photo, or pasted text.
// Photos and pasted text first go to #recipes/import/check, where the text is shown
// sorted into boxes (name, ingredients, method, left out) so mistakes are easy to move.
// Every route ends the same way: the normal recipe form opens, filled in, to CHECK.

import { sortRecipeText, recipeFromSorted, recipeFromWebData } from './import-parse.js';
import { readPhoto } from './photo-read.js';
import { fetchWebRecipe, websiteImportReady } from './web-import.js';
import { esc, confirmBox } from './ui.js';

const DRAFT_KEY = 'draft:recipe:new';
const SORTED_KEY = 'import:sorted'; // kept for this visit only, so the back button doesn't lose it

// Put the result into the "new recipe" draft and open the form.
async function openInForm(parsed, source) {
  let existing = null;
  try { existing = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch { /* ignore */ }
  if (existing && !existing.imported && (existing.name || existing.ingredients?.some(i => i.name))) {
    const ok = await confirmBox('You have a recipe half-typed. Replace it with this imported one?', 'Replace');
    if (!ok) return;
  }
  const draft = {
    name: parsed.name,
    serves: parsed.serves,
    method: parsed.method,
    ingredients: parsed.ingredients.length ? parsed.ingredients : [{ name: '', amount: '', unit: '' }],
    source,
    imported: { warnings: parsed.warnings },
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  location.hash = '#recipes/new';
}

function goToCheck(sorted, source) {
  sessionStorage.setItem(SORTED_KEY, JSON.stringify({ ...sorted, source }));
  location.hash = '#recipes/import/check';
}

export function showImport(main, knownNames, step) {
  if (step === 'check') {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SORTED_KEY)); } catch { /* ignore */ }
    if (saved) return showCheck(main, saved, knownNames);
  }
  const webReady = websiteImportReady();
  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="#recipes">‹ All recipes</a>
      <h1>Import a recipe</h1>
      <p class="intro">Bring in a recipe from a website or a cookbook. You’ll check it before it’s saved.</p>
    </header>

    ${webReady ? `
    <section class="panel">
      <h2>🌐 From a website</h2>
      <form id="web-form">
        <label class="field">
          <span class="label">Recipe link</span>
          <input id="link" type="url" inputmode="url" placeholder="https://…" autocomplete="off">
        </label>
        <button class="btn btn-primary btn-block" type="submit">Get recipe</button>
      </form>
      <p class="hint">Works on most big recipe websites. Tip: on the recipe page, tap Share → Copy link.</p>
      <div id="web-msg" aria-live="polite"></div>
    </section>` : ''}

    <section class="panel">
      <h2>📷 From a cookbook</h2>
      <label class="btn btn-primary btn-block file-btn">
        Take or choose a photo
        <input type="file" id="photo" accept="image/*" class="visually-hidden">
      </label>
      <p class="hint">Flat page, good light, one recipe at a time. Fill the photo with the recipe and leave out the facing page. The photo stays on your phone.</p>
      <div id="photo-msg" aria-live="polite"></div>
      <details class="more">
        <summary>Tip: your phone’s camera may read it better</summary>
        <p><strong>iPhone:</strong> open the photo, press and hold on the text, tap <strong>Select All</strong> then <strong>Copy</strong>. Paste it below.</p>
        <p><strong>Android:</strong> open the photo in Google Photos, tap <strong>Lens</strong> → <strong>Text</strong> → <strong>Select all</strong> → <strong>Copy</strong>. Paste it below.</p>
      </details>
    </section>

    <section class="panel">
      <h2>📋 Paste text</h2>
      <form id="text-form">
        <label class="field">
          <span class="visually-hidden">Recipe text</span>
          <textarea id="text" rows="8" placeholder="Paste the recipe here: name, ingredients and steps"></textarea>
        </label>
        <button class="btn btn-primary btn-block" type="submit">Turn into a recipe</button>
      </form>
      <div id="text-msg" aria-live="polite"></div>
    </section>`;

  const textBox = main.querySelector('#text');

  main.querySelector('#text-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!textBox.value.trim()) {
      main.querySelector('#text-msg').innerHTML = '<p class="warn-text">Paste some recipe text first.</p>';
      return;
    }
    goToCheck(sortRecipeText(textBox.value), '');
  });

  main.querySelector('#photo').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const msg = main.querySelector('#photo-msg');
    const label = main.querySelector('.file-btn');
    label.classList.add('busy');
    const show = (text, frac) => {
      msg.innerHTML = `<p>${esc(text)}</p><progress max="1" value="${frac}" class="progress"></progress>`;
    };
    try {
      const { text, title } = await readPhoto(file, show);
      if (!text.trim()) {
        msg.innerHTML = '<p class="warn-text">Couldn’t find any text in that photo. Try a clearer, flatter photo, or the tip below.</p>';
        return;
      }
      goToCheck(sortRecipeText(text, { title }), 'Cookbook photo');
    } catch {
      msg.innerHTML = '<p class="warn-text">Couldn’t read that photo. The first time needs signal to set up. Or try the tip below.</p>';
    } finally {
      label.classList.remove('busy');
    }
  });

  main.querySelector('#web-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const link = main.querySelector('#link').value;
    const msg = main.querySelector('#web-msg');
    const btn = e.target.querySelector('button');
    if (!link.trim()) { msg.innerHTML = '<p class="warn-text">Paste a link first.</p>'; return; }
    btn.disabled = true;
    msg.innerHTML = '<p class="muted">Fetching the recipe…</p>';
    const res = await fetchWebRecipe(link);
    btn.disabled = false;
    if (!res.ok) { msg.innerHTML = `<p class="warn-text">${esc(res.error)}</p>`; return; }
    msg.innerHTML = '';
    await openInForm(recipeFromWebData(res.recipe, knownNames), res.recipe.url);
  });
}

// Step 2 for photos and pasted text: the text sorted into boxes, to check and fix.
function showCheck(main, saved, knownNames) {
  const rows = n => Math.min(14, Math.max(4, n + 1));
  const ingText = (saved.ingredients ?? []).join('\n');
  const leftOut = saved.leftOut ?? [];
  main.innerHTML = `
    <header class="page-head">
      <a class="back" href="#recipes/import">‹ Start again</a>
      <h1>Check the sorting</h1>
      <p class="intro">We’ve split the recipe into parts. Something in the wrong box? Cut it and paste it into the right one.</p>
    </header>
    <form id="check-form" class="sort-check">
      <label class="field">
        <span class="label">Recipe name</span>
        <input id="c-name" type="text" value="${esc(saved.name ?? '')}" placeholder="e.g. Chilli con carne" autocomplete="off">
      </label>
      <label class="field">
        <span class="label">Ingredients <span class="muted">(one per line)</span></span>
        <textarea id="c-ing" rows="${rows(saved.ingredients?.length ?? 0)}" placeholder="e.g. 500g minced beef">${esc(ingText)}</textarea>
      </label>
      <label class="field">
        <span class="label">Method</span>
        <textarea id="c-method" rows="${rows(Math.ceil((saved.method ?? '').length / 34))}">${esc(saved.method ?? '')}</textarea>
      </label>
      <details class="more" ${leftOut.length ? '' : 'hidden'}>
        <summary>Left out (${leftOut.length}): intro, cooking times, page headings</summary>
        <p class="hint">This won’t be saved. Need any of it? Copy it into a box above.</p>
        <textarea id="c-left" rows="${rows(Math.ceil(leftOut.join(' ').length / 34))}" aria-label="Left out text">${esc(leftOut.join('\n'))}</textarea>
      </details>
      <button class="btn btn-primary btn-block" type="submit">Looks right: fill in the recipe</button>
      <p class="hint">Next you’ll see the normal recipe form to check amounts and units before saving.</p>
    </form>`;

  const form = main.querySelector('#check-form');
  const read = () => ({
    ...saved,
    name: form.querySelector('#c-name').value,
    ingredients: form.querySelector('#c-ing').value.split('\n'),
    method: form.querySelector('#c-method').value,
    leftOut: form.querySelector('#c-left').value.split('\n').filter(l => l.trim()),
  });
  // Keep their edits if they go back and forward.
  form.addEventListener('input', () => sessionStorage.setItem(SORTED_KEY, JSON.stringify(read())));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const now = read();
    await openInForm(recipeFromSorted(now, knownNames), saved.source ?? '');
  });
}
