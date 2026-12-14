// "More options" page (#more): install on the phone, back up, restore.
// Not a tab: it's linked from the bottom of every page.

import { readEverything, writeEverything } from './db.js';
import { makeBackup, readBackup, mergeData, backupFileName, backupIsDue } from './backup.js';
import { shortDay, toKey } from './dates.js';
import { esc, toast, confirmBox } from './ui.js';

const LAST_BACKUP = 'lastBackup';
const UNDO_RESTORE = 'undoRestore';

// ---------- Reminder banner (used on Recipes and Calendar) ----------

export function backupReminderHtml(hasData) {
  if (!hasData || !backupIsDue(localStorage.getItem(LAST_BACKUP))) return '';
  return `
    <a class="reminder" href="#more">
      💾 <span><strong>Time for a backup.</strong> Your plans are only on this phone. Tap here to save a copy.</span>
    </a>`;
}

// ---------- Install ----------

let installPrompt = null;
// Android/Chrome offers an "install" event we can save and use from our own button.
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
});

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function installHtml() {
  if (isInstalled()) return '<p>✅ It’s on your home screen. Nice.</p>';
  return `
    ${installPrompt ? '<button type="button" class="btn btn-primary btn-block" id="install">Add to home screen</button>' : ''}
    <p class="hint">Then it opens like a normal app, and works with no signal.</p>
    <details class="more">
      <summary>How to do it by hand</summary>
      <p><strong>iPhone (Safari):</strong> tap the Share button <span aria-hidden="true">⬆️</span>, scroll down, tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</p>
      <p><strong>Android (Chrome):</strong> tap the <strong>⋮</strong> menu at the top right, then <strong>Add to Home screen</strong> or <strong>Install app</strong>.</p>
    </details>`;
}

// ---------- Page ----------

function lastBackupText() {
  const iso = localStorage.getItem(LAST_BACKUP);
  if (!iso) return 'You haven’t saved a backup on this phone yet.';
  const d = new Date(iso);
  return `Last backup: ${shortDay(toKey(d))}.`;
}

function downloadFile(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function backupText() {
  return JSON.stringify(makeBackup(await readEverything()), null, 1);
}

export function showMore(main) {
  const canShare = !!(navigator.canShare && navigator.canShare({
    files: [new File(['{}'], 'test.json', { type: 'application/json' })],
  }));
  const undoAvailable = !!localStorage.getItem(UNDO_RESTORE);

  main.innerHTML = `
    <header class="page-head">
      <h1>More options</h1>
      <p class="intro">Put the app on your home screen, and keep a safe copy of your plans.</p>
    </header>

    <section class="panel">
      <h2>📲 Put it on your home screen</h2>
      ${installHtml()}
    </section>

    <section class="panel">
      <h2>💾 Save a backup</h2>
      <p>Everything is saved <strong>on this phone only</strong>. If the phone is lost or the browser is cleared, it’s gone. Save a backup every week or two and keep it somewhere safe (email it to yourself, or Google Drive).</p>
      <p class="muted" id="last-backup">${lastBackupText()}</p>
      ${canShare ? '<button type="button" class="btn btn-primary btn-block" id="share">Send a backup (email, WhatsApp…)</button>' : ''}
      <button type="button" class="btn ${canShare ? 'btn-secondary' : 'btn-primary'} btn-block" id="download">Save backup file</button>
    </section>

    <section class="panel">
      <h2>📂 Restore from a backup</h2>
      <p>Also how to share plans with family: send them a backup, and they restore it with <strong>Add to what’s on this phone</strong>.</p>
      <label class="btn btn-secondary btn-block file-btn">
        Choose a backup file
        <input type="file" id="file" accept=".json,application/json" class="visually-hidden">
      </label>
      <div id="restore-box"></div>
      ${undoAvailable ? '<button type="button" class="btn btn-ghost btn-block" id="undo-restore">Undo the last restore</button>' : ''}
    </section>`;

  main.querySelector('#install')?.addEventListener('click', async () => {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    showMore(main);
  });

  const markBackedUp = () => {
    localStorage.setItem(LAST_BACKUP, new Date().toISOString());
    main.querySelector('#last-backup').textContent = lastBackupText();
  };

  main.querySelector('#download').addEventListener('click', async () => {
    downloadFile(backupFileName(), await backupText());
    markBackedUp();
    toast('Backup saved to your downloads');
  });

  main.querySelector('#share')?.addEventListener('click', async () => {
    const file = new File([await backupText()], backupFileName(), { type: 'application/json' });
    try {
      await navigator.share({ files: [file], title: 'Family Meals backup' });
      markBackedUp();
      toast('Backup sent');
    } catch (err) {
      if (err.name !== 'AbortError') toast('Couldn’t send it. Try “Save backup file” instead.');
    }
  });

  main.querySelector('#file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = ''; // so choosing the same file again still works
    if (file) showRestoreChoice(main, readBackup(await file.text()));
  });

  main.querySelector('#undo-restore')?.addEventListener('click', async () => {
    const ok = await confirmBox('Put everything back how it was before the last restore?', 'Put it back');
    if (!ok) return;
    await undoLastRestore();
    showMore(main);
  });
}

function showRestoreChoice(main, result) {
  const box = main.querySelector('#restore-box');
  if (!result.ok) {
    box.innerHTML = `<div class="errors" role="alert"><p>${esc(result.error)}</p></div>`;
    return;
  }
  const c = result.counts;
  const when = result.exportedAt ? ` from ${shortDay(toKey(new Date(result.exportedAt)))}` : '';
  box.innerHTML = `
    <div class="notice restore-summary" role="status">
      <p><strong>Backup${esc(when)}:</strong> ${c.recipes} recipe${c.recipes === 1 ? '' : 's'},
        ${c.meals} planned meal${c.meals === 1 ? '' : 's'}, ${c.cupboard} cupboard item${c.cupboard === 1 ? '' : 's'}.</p>
      <button type="button" class="btn btn-primary btn-block" id="merge">Add to what’s on this phone</button>
      <button type="button" class="btn btn-danger btn-block" id="replace">Replace everything on this phone</button>
      <button type="button" class="btn btn-ghost btn-block" id="cancel-restore">Cancel</button>
    </div>`;

  box.querySelector('#cancel-restore').addEventListener('click', () => { box.innerHTML = ''; });

  box.querySelector('#merge').addEventListener('click', async () => {
    const current = await readEverything();
    await restore(main, current, mergeData(current, result.data), 'Added from the backup');
  });

  box.querySelector('#replace').addEventListener('click', async () => {
    const ok = await confirmBox('Replace EVERYTHING on this phone with the backup? You can undo it afterwards.', 'Replace');
    if (!ok) return;
    await restore(main, await readEverything(), result.data, 'Restored from the backup');
  });
}

// Keep a copy of how things were, so a restore can always be undone.
async function restore(main, before, after, message) {
  try {
    localStorage.setItem(UNDO_RESTORE, JSON.stringify(before));
  } catch {
    // Too big to keep a copy in the browser: download one instead, so nothing is ever lost.
    downloadFile(`family-meals-before-restore-${toKey(new Date())}.json`, JSON.stringify(makeBackup(before)));
    toast('Saved a copy of your old data to downloads first');
  }
  await writeEverything(after, { replace: true });
  showMore(main);
  toast(message, async () => {
    await undoLastRestore();
    showMore(main);
  });
}

async function undoLastRestore() {
  const saved = localStorage.getItem(UNDO_RESTORE);
  if (!saved) return;
  await writeEverything(JSON.parse(saved), { replace: true });
  localStorage.removeItem(UNDO_RESTORE);
  toast('Put back how it was');
}
