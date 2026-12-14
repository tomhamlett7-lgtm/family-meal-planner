// Starts the app and switches between the 4 tabs.

import { showRecipes } from './recipes.js';
import { requestPersistentStorage } from './db.js';
import { esc } from './ui.js';

// Tabs not built yet: show their explanation and a friendly "coming soon".
const PLACEHOLDERS = {
  calendar: {
    title: 'Calendar',
    intro: 'Plan the week: 🍳 is the day you cook a meal, 🍽️ is the day you eat it.',
    icon: '📅',
  },
  cupboard: {
    title: 'Cupboard',
    intro: 'Food we already have, so we don’t buy it twice.',
    icon: '🥫',
  },
  shopping: {
    title: 'Shopping',
    intro: 'What to buy for the meals you’ve planned, minus what’s already in the cupboard.',
    icon: '🛒',
  },
};

function showPlaceholder(main, tab) {
  main.innerHTML = `
    <header class="page-head">
      <h1>${esc(tab.title)}</h1>
      <p class="intro">${esc(tab.intro)}</p>
    </header>
    <div class="empty">
      <p class="empty-icon" aria-hidden="true">${tab.icon}</p>
      <p><strong>This part isn’t ready yet.</strong></p>
      <p>For now, add the meals your family likes in Recipes.</p>
      <a class="btn btn-secondary" href="#recipes">Go to Recipes</a>
    </div>`;
}

function route() {
  const hash = location.hash.slice(1) || 'recipes';
  const [tab, ...rest] = hash.split('/');

  document.querySelectorAll('.tabbar a').forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const main = document.getElementById('main');
  window.scrollTo(0, 0);
  if (tab === 'recipes') showRecipes(main, rest);
  else if (PLACEHOLDERS[tab]) showPlaceholder(main, PLACEHOLDERS[tab]);
  else location.replace('#recipes');
}

window.addEventListener('hashchange', route);
route();
requestPersistentStorage();
