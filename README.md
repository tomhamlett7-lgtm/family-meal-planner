# Family Meal Planner

A simple meal-planning app for the whole family. Works on phones, keeps data on the device, no accounts, free.

Weekly routine: **Plan → Check cupboard → Shop → Cook → Wrap up**.
Tabs: **Recipes · Calendar · Cupboard · Shopping**.

## Status

| Stage | What | Status |
|---|---|---|
| 1 | App shell + Recipes (add, view, change, delete with undo) | ✅ Done |
| 2 | Calendar (cook days 🍳, eat days 🍽️, portions/leftovers) | Next |
| 3 | Shopping list + its tests | |
| 4 | Cupboard | |
| 5 | Install on phone, works offline, backup/restore file | |
| 6 | Macros (estimates) | Later |

## Try it on your computer

The app has to be opened through a little local web server (opening `index.html` by double-clicking won't work).

1. Install Python if you don't have it (free: python.org).
2. Open a terminal in this folder.
3. Run `python3 -m http.server 8000` (on Windows: `py -m http.server 8000`)
4. Open http://localhost:8000 in your browser.
5. To see it as a phone: press F12, then click the phone/tablet icon.

## Run the tests

Needs Node.js (free: nodejs.org). In this folder run:

```
npm test
```

## How the code is laid out

```
index.html          the page + bottom tab bar
css/style.css       all the styling (mobile-first)
js/app.js           starts the app, switches tabs
js/recipes.js       the Recipes tab screens
js/recipe-model.js  checks a recipe and shapes how it's saved
js/units.js         units, safe conversions, reading amounts like "1 1/2"
js/db.js            saving to the device (IndexedDB)
js/ui.js            shared helpers: messages, undo, "are you sure?"
tests/              automatic checks (npm test)
FAMILY-GUIDE.md     one-page guide for the family
```

## Rules the code follows

- **Units:** only converts within the same kind (g↔kg, ml↔litres, tsp/tbsp↔ml using UK 5 ml / 15 ml spoons). Never weight↔volume, never "1 onion"↔grams.
- **Data safety:** `db.js` only ever adds storage, never deletes it. The app asks the browser to keep data permanently. Half-typed recipes are kept as drafts.
- **Where data lives:** on each phone separately. Family members don't see each other's changes yet (sharing a plan is planned for a later stage).
