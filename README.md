# Family Meal Planner

A simple meal-planning app for the whole family. Works on phones, keeps data on the device, no accounts, free.

Weekly routine: **Plan → Check cupboard → Shop → Cook → Wrap up**.
Tabs: **Recipes · Calendar · Cupboard · Shopping**.

## Status

| Stage | What | Status |
|---|---|---|
| 1 | App shell + Recipes (add, view, change, delete with undo) | ✅ Done |
| 2 | Calendar (cook days 🍳, eat days 🍽️, portions/leftovers) | ✅ Done |
| 3 | Shopping list + its tests | ✅ Done |
| 4 | Cupboard (switches on the shopping-list subtraction) | ✅ Done |
| 5 | Install on phone, works offline, backup/restore file | ✅ Done |
| 6 | Wrap up: "Cooked it" takes ingredients out of the cupboard; spare portions carry over | ✅ Done |
| 7 | Macros (estimates) | ✅ Done |
| 8 | Import recipes: paste text, cookbook photo, website link | ✅ Done (helper live at family-meal-planner.tomhamlett7.workers.dev) |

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
manifest.webmanifest  lets phones install it (name, icon, colours)
sw.js               "service worker": saves the app's files so it works offline
icons/              app icons (icon.svg is the original)
css/style.css       all the styling (mobile-first)
js/app.js           starts the app, switches tabs
js/recipes.js       the Recipes tab screens
js/recipe-model.js  checks a recipe and shapes how it's saved
js/calendar.js      the Calendar tab screens
js/meal-model.js    planned meals: one cook day, one or more eat days
js/dates.js         dates as '2026-12-14' text, weeks start Monday
js/shopping.js      the shopping list maths (no screens, fully tested)
js/shopping-view.js the Shopping tab screen
js/cupboard.js      the Cupboard tab screens (incl. "Check before you shop")
js/cupboard-model.js checks a cupboard item; tops up same name + same unit
js/backup.js        backup files: make, check (all-or-nothing), merge
js/more.js          "More options" page: install, back up, restore
js/wrapup.js        Cooked it / undo, put shopping in the cupboard, Wrap up list
js/nutrition.js     nutrition estimate maths + checks (no screens, tested)
js/nutrition-view.js nutrition screens (inside the Recipes tab)
js/off.js           Open Food Facts search (needs signal)
js/import-parse.js  sorts recipe text into name / ingredients / method, and uses a photo's
                    layout to read two-column pages column by column (no screens, tested)
js/import-view.js   the Import screen (website / photo / paste) and "Check the sorting"
js/photo-read.js    reads text from a photo on the phone (Tesseract.js): a normal read
                    plus a quick read of a shrunk copy to catch the big recipe name
js/web-import.js    asks our recipe helper for a website's recipe
js/config.js        settings: the recipe helper's web address
vendor/             Tesseract.js files, copied unchanged (see vendor/…/README.md)
worker/             the Cloudflare recipe helper (NOT part of the app; pasted into Cloudflare)
js/units.js         units, safe conversions, reading amounts like "1 1/2"
js/db.js            saving to the device (IndexedDB)
js/ui.js            shared helpers: messages, undo, "are you sure?"
tests/              automatic checks (npm test)
FAMILY-GUIDE.md     one-page guide for the family
FAMILY-TRIAL.md     2-week family trial checklist
```

## Updating the app

Push to GitHub and the live site updates in a minute or two. Phones that already have the app get the new version the **second** time they open it (the first time it opens instantly from the saved copy and fetches the update in the background).

**If you add a new file** (e.g. a new `js/` file), add it to the `FILES` list in `sw.js` so it's saved for offline use.

## Website recipe import: one-off setup (free)

Browsers won't let the app read other websites directly, so a tiny helper does it: `worker/recipe-proxy.js`. It runs free on Cloudflare (the free plan allows 100,000 uses a day; no card needed). It only ever sends back the recipe, never the whole page. Until it's set up, the app simply hides "From a website"; photo and paste import still work.

1. Go to **dash.cloudflare.com** and sign up for a free account (email + password).
2. In the left menu open **Workers & Pages** (it may be under **Compute**), then **Create** → **Create Worker** (or "Start with Hello World").
3. Name it (ours is `family-meal-planner`) and click **Deploy**.
4. Click **Edit code**. Delete everything in the code box.
5. On GitHub, open `worker/recipe-proxy.js`, click the **Copy raw file** button (two squares icon), and paste it into the Cloudflare code box.
6. Click **Deploy** again.
7. Copy the worker's web address, e.g. `https://recipe-helper.yourname.workers.dev`.
8. Send that address to Claude, **or** on GitHub open `js/config.js`, click the ✏️ pencil, paste it between the quotes on the `RECIPE_HELPER_URL` line, and click **Commit changes**.

Cloudflare's menus change sometimes; if a button name differs, look for the closest match. If the app's web address ever changes, update `ALLOWED_ORIGINS` at the top of the helper and deploy again.

**Our setup:** the Cloudflare project `family-meal-planner` is connected to this GitHub repo, so every push to `main` re-deploys the helper automatically. `wrangler.jsonc` makes sure only `worker/recipe-proxy.js` is deployed. **Don't delete that file**: without it, each push replaces the helper with the app's files and website import breaks ("Couldn't reach the recipe helper"). To change the helper, edit `worker/recipe-proxy.js` in the repo, not in the Cloudflare dashboard (dashboard edits get overwritten on the next push).

## Credits

Photo reading uses [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0), included in `vendor/` with its licences.

Nutrition search uses [Open Food Facts](https://world.openfoodfacts.org) (free, no key). Their data is under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/), so the credit line on the search screen must stay. Be gentle with their servers: the app only searches when someone taps Search.

## Rules the code follows

- **Units:** only converts within the same kind (g↔kg, ml↔litres, tsp/tbsp↔ml using UK 5 ml / 15 ml spoons). Never weight↔volume, never "1 onion"↔grams.
- **Cook day vs eat day:** a planned meal is ONE cook (date + portions made) with a list of eat days. The shopping list will only use the cook day, so leftovers can't be counted twice. You can't eat more portions than were made, or eat before the cook day.
- **Shopping list:** only meals *cooked* in the chosen dates, scaled by portions made ÷ recipe serves. Same food is added up only when the units are the same kind; "Onion" and "Onions" are different names (not guessed), so the recipe form suggests names already used. Tins/packs/whole items and g/ml round **up**. Cupboard subtraction follows the same unit rule; anything it can't compare is flagged, not guessed. Meals whose recipe was deleted are reported at the top. Ticks are kept in simple browser storage, and un-tick if the amount changes.
- **Cupboard:** items are name + amount + unit, or "some" (amount unknown). Adding the same name in the same unit tops up the existing item; a different unit stays a separate line. **Cooked it** takes the meal's scaled ingredients out (same unit rules; "some" items are flagged, not changed) and remembers what it took so it can be undone. **Done shopping** puts ticked items in the cupboard.
- **Cooked meals** (with a `cooked` record) are left off the shopping list: their food was already bought and used.
- **Wrap up** (top of Calendar, last 14 days): past meals not marked cooked, and cooked meals with spare portions ("Plan them" adds an eat day; "They've gone" sets portions made = portions eaten).
- **Nutrition = ESTIMATES**, always labelled. "Food info" is stored once per ingredient name (per 100 g or 100 ml) and shared by all recipes. Only exact conversions are used (g↔kg, ml↔tsp/tbsp/l); tins, whole items, ml→g etc. need a weight the family confirms, otherwise that ingredient is listed as "Doesn't include". Sanity checks: each nutrient ≤ 100 g per 100 g, kcal ≤ 950, protein+carbs+fat ≤ 100.
- **Importing recipes**: photos and pasted text are first shown sorted into boxes (name, ingredients, method, left out) for a person to fix. Every import then ends in the normal recipe form for a person to check, with a list of things to double-check. Never guessed: cups, fl oz, pints, handfuls (unit left blank). Exact: oz and lb → grams. Ranges ("2-3") use the larger amount. "400g tin X" counts as 1 tin. If the family already uses a name for a food ("Onion" for "onions"), the import uses theirs. Photos are read on the phone, never uploaded. A half-typed new recipe is never silently replaced.
- **Backups:** one JSON file with recipes, meals and cupboard. A restore checks the WHOLE file first and refuses it if anything is damaged (no half restores), then writes it all in one go. Both "Add to what's on this phone" (keeps the newest version of each item) and "Replace everything" keep a copy of the old data so the restore can be undone. A reminder banner shows if there's been no backup for 14 days.
- **Dates:** stored as plain text like `2026-12-14`, so British Summer Time can't move a meal to the wrong day (tested).
- **Data safety:** `db.js` only ever adds storage, never deletes it (v2 added `meals`, v3 `cupboard`, v4 `foods`; each upgrade keeps existing data, tested). The app asks the browser to keep data permanently. Half-typed recipes are kept as drafts.
- **Where data lives:** on each phone separately. To share, send a backup and the other person restores it with "Add to what's on this phone".
