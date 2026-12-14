// Starts the app and switches between the 4 tabs.

import { showRecipes } from './recipes.js';
import { showCalendar } from './calendar.js';
import { showShopping } from './shopping-view.js';
import { showCupboard } from './cupboard.js';
import { requestPersistentStorage } from './db.js';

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
  else if (tab === 'calendar') showCalendar(main, rest);
  else if (tab === 'shopping') showShopping(main, rest);
  else if (tab === 'cupboard') showCupboard(main, rest);
  else location.replace('#recipes');
}

window.addEventListener('hashchange', route);
route();
requestPersistentStorage();
