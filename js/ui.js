// Small helpers shared by every tab.

// Make text safe to put inside HTML (stops a recipe called "<b>" breaking the page).
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

let toastTimer = null;

// A short message at the bottom of the screen, optionally with an Undo button.
export function toast(message, undo = null) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(message)}</span>` +
    (undo ? '<button type="button" class="toast-undo">Undo</button>' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  if (undo) {
    el.querySelector('.toast-undo').onclick = async () => {
      el.hidden = true;
      clearTimeout(toastTimer);
      await undo();
    };
  }
  toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 8000 : 3000);
}

// "Are you sure?" box. Resolves true if they tapped the yes button.
export function confirmBox(message, yesLabel = 'Yes') {
  return new Promise(resolve => {
    const dialog = document.getElementById('confirm');
    dialog.querySelector('.confirm-msg').textContent = message;
    dialog.querySelector('.confirm-yes').textContent = yesLabel;
    dialog.returnValue = '';
    dialog.onclose = () => resolve(dialog.returnValue === 'yes');
    dialog.showModal();
  });
}

// Re-draw the current screen (e.g. after Undo).
export function refresh() {
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
