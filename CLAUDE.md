# CLAUDE.md: Family Meal Planner

## About me
- UK-based student, learning to code. I'm not a professional developer.
- I have no budget: only use free tools, free tiers and free hosting. Warn me before anything could cost money.
- Use UK English, metric units, GBP and UK context (e.g. UK supermarkets, UK nutrition data).

## How to work with me
- Casual tone, professional-quality work.
- Keep explanations short: lead with what you did and what I need to do next. No long preambles.
- Flag problems, risks and weak points as soon as you spot them, including in my ideas and requests.
- When fixing something, give ONE complete fix, not piecemeal tweaks. Check it against this file and the project goals so we don't go round in circles.
- Explain anything technical in plain English the first time it comes up.
- Ask before: adding paid services, adding big new dependencies, deleting data or files, or changing the data model.
- When I need to do something myself (e.g. GitHub settings, deploying), give numbered steps written for a beginner.

## Project goals
A simple meal-planning app that my whole family can use, including people who aren't confident with tech.
SIMPLICITY BEATS FEATURES. If something makes the app confusing, simplify it or hide it under "More options".

Weekly routine the app follows: Plan → Check cupboard → Shop → Cook → Wrap up (leftovers carry into next week).

Tabs (keep to these 4): Recipes, Calendar, Cupboard, Shopping.

## Design rules
- Mobile-first, big tap targets, usable one-handed in a supermarket.
- Plain words only, no jargon (say "food we have", not "inventory").
- Every tab has a one-sentence explanation at the top.
- Friendly empty states that say what to do next.
- Confirm before deleting; offer undo where possible.
- Calendar: pan icon = cook day, plate icon = eat day.

## Tech defaults
- Installable PWA, works offline, data in IndexedDB.
- Plain HTML/CSS/JS or a lightweight framework. Keep the code simple enough for a beginner to maintain.
- Export/import backup as one JSON file.
- Free hosting: GitHub Pages (preferred) or Netlify.
- Macros are ESTIMATES (Open Food Facts / UK CoFID) and must always be labelled as such.

## Rules that must never break
- Shopping list = ingredients for meals in the chosen dates (counted on the COOK day, never the eat day) minus what's in the Cupboard.
- Batch cooks and leftovers must never be double-counted on the shopping list.
- Never guess unit conversions. If unsure, list the item separately.
- Never lose family data: no destructive data changes without a backup or migration.

## Before saying a stage is done
- Run the tests (especially the shopping-list maths: unit conversion, cupboard subtraction, batch cooks counted once).
- Check that it works on a phone-sized screen.
- Give me a 2–3 line summary: what changed, how to try it, and anything I should check.
- Keep the README and the one-page family guide up to date when features change.
