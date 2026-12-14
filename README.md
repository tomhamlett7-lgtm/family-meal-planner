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
| 5 | Install on phone, works offline, backup/restore file | Next |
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
js/calendar.js      the Calendar tab screens
js/meal-model.js    planned meals: one cook day, one or more eat days
js/dates.js         dates as '2026-12-14' text, weeks start Monday
js/shopping.js      the shopping list maths (no screens, fully tested)
js/shopping-view.js the Shopping tab screen
js/cupboard.js      the Cupboard tab screens (incl. "Check before you shop")
js/cupboard-model.js checks a cupboard item; tops up same name + same unit
js/units.js         units, safe conversions, reading amounts like "1 1/2"
js/db.js            saving to the device (IndexedDB)
js/ui.js            shared helpers: messages, undo, "are you sure?"
tests/              automatic checks (npm test)
FAMILY-GUIDE.md     one-page guide for the family
```

## Rules the code follows

- **Units:** only converts within the same kind (g↔kg, ml↔litres, tsp/tbsp↔ml using UK 5 ml / 15 ml spoons). Never weight↔volume, never "1 onion"↔grams.
- **Cook day vs eat day:** a planned meal is ONE cook (date + portions made) with a list of eat days. The shopping list will only use the cook day, so leftovers can't be counted twice. You can't eat more portions than were made, or eat before the cook day.
- **Shopping list:** only meals *cooked* in the chosen dates, scaled by portions made ÷ recipe serves. Same food is added up only when the units are the same kind; "Onion" and "Onions" are different names (not guessed), so the recipe form suggests names already used. Tins/packs/whole items and g/ml round **up**. Cupboard subtraction follows the same unit rule; anything it can't compare is flagged, not guessed. Meals whose recipe was deleted are reported at the top. Ticks are kept in simple browser storage, and un-tick if the amount changes.
- **Cupboard:** items are name + amount + unit, or "some" (amount unknown). Adding the same name in the same unit tops up the existing item; a different unit stays a separate line. Amounts don't go down automatically when you cook (yet).
- **Dates:** stored as plain text like `2026-12-14`, so British Summer Time can't move a meal to the wrong day (tested).
- **Data safety:** `db.js` only ever adds storage, never deletes it (v2 added `meals`, v3 added `cupboard`; each upgrade keeps existing data, tested). The app asks the browser to keep data permanently. Half-typed recipes are kept as drafts.
- **Where data lives:** on each phone separately. Family members don't see each other's changes yet (sharing a plan is planned for a later stage).
