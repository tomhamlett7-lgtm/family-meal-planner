// Searching Open Food Facts (a free, open food database: openfoodfacts.org).
// Needs signal. We use the UK site so UK products come first.
// Their rules: be gentle (about 10 searches a minute), so we only search when
// someone taps "Search", never while they type.

import { parseOffProduct } from './nutrition.js';

const SEARCH_URL = 'https://uk.openfoodfacts.org/cgi/search.pl';
const FIELDS = 'code,product_name,brands,quantity,product_quantity,product_quantity_unit,nutriments';

// Returns { ok: true, results: [...] } or { ok: false, error: 'plain English' }.
export async function searchOff(query) {
  if (!navigator.onLine) {
    return { ok: false, error: 'You’re offline. Search needs signal, or type the numbers from the packet below.' };
  }
  const url = `${SEARCH_URL}?${new URLSearchParams({
    search_terms: query, search_simple: '1', action: 'process', json: '1', page_size: '20', fields: FIELDS,
  })}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.status === 429) return { ok: false, error: 'Open Food Facts says slow down. Wait a minute and try again.' };
    if (!res.ok) return { ok: false, error: 'Open Food Facts isn’t answering right now. Try again later, or type the numbers from the packet.' };
    const data = await res.json();
    const results = (data.products ?? []).map(parseOffProduct).filter(Boolean);
    return { ok: true, results };
  } catch {
    return { ok: false, error: 'Couldn’t reach Open Food Facts. Check your signal, or type the numbers from the packet.' };
  }
}
