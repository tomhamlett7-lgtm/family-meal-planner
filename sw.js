// The "service worker": a helper the browser keeps on the phone so the app opens
// with no signal.
//
// How it works ("stale-while-revalidate"):
//  - The app's files are saved on the phone the first time it's opened.
//  - Every time after, the saved copy opens instantly (works offline).
//  - If there's signal, it quietly fetches the latest files for NEXT time.
// So after an update is pushed to GitHub, the family sees it the time after next
// they open the app. No version numbers to remember.
//
// If you ADD a new file to the app, add it to FILES below.

const CACHE = 'family-meals';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/backup.js',
  'js/calendar.js',
  'js/cupboard-model.js',
  'js/cupboard.js',
  'js/dates.js',
  'js/db.js',
  'js/meal-model.js',
  'js/more.js',
  'js/nutrition.js',
  'js/nutrition-view.js',
  'js/off.js',
  'js/recipe-model.js',
  'js/recipes.js',
  'js/shopping-view.js',
  'js/shopping.js',
  'js/ui.js',
  'js/units.js',
  'js/wrapup.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      // 'reload' skips the browser's normal cache so we save the real latest files.
      .then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  // Only handle our own files. Never touch anything else.
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Opening the app (any #page) = index.html
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const saved = await cache.match(key, { ignoreSearch: true });

    const fresh = fetch(req, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) cache.put(key, res.clone());
        return res;
      })
      .catch(() => null);

    if (saved) {
      event.waitUntil(fresh); // update in the background
      return saved;
    }
    return (await fresh) ?? new Response('You’re offline and this page hasn’t been saved yet.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});
