// Getting a recipe from a website, through our own small helper (worker/recipe-proxy.js).

import { RECIPE_HELPER_URL } from './config.js';

export const websiteImportReady = () => Boolean(RECIPE_HELPER_URL);

const ERRORS = {
  'bad-url': 'That doesn’t look like a website link. Copy the full link (starting https://) and try again.',
  'no-recipe': 'Couldn’t find a recipe on that page. Copy the recipe text from the page and use “Paste text” instead.',
  'site-error': 'That website wouldn’t let us in. Copy the recipe text and use “Paste text” instead.',
  unreachable: 'Couldn’t reach that website. Check the link, or copy the recipe text and use “Paste text”.',
  'not-allowed': 'The recipe helper is set up for a different web address. See the README.',
};

// Returns { ok: true, recipe } or { ok: false, error }
export async function fetchWebRecipe(link) {
  if (!navigator.onLine) return { ok: false, error: 'You’re offline. Website import needs signal.' };
  try {
    const res = await fetch(`${RECIPE_HELPER_URL.replace(/\/$/, '')}/?url=${encodeURIComponent(link.trim())}`, {
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.recipe) return { ok: true, recipe: body.recipe };
    return { ok: false, error: ERRORS[body.error] ?? 'Something went wrong. Try “Paste text” instead.' };
  } catch {
    return { ok: false, error: 'Couldn’t reach the recipe helper. Check your signal and try again.' };
  }
}
