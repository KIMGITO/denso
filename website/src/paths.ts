// Page addresses shared by the website, the Worker and the app (plain functions, no imports).

// Anything but letters and digits becomes one dash. Matches the " & " in "Pots & Pans"; nothing in "pots".
// https://regex101.com/?flavor=javascript&regex=%5B%5Ea-z0-9%5D%2B&flags=g&testString=pots%20%26%20pans%0Apots
const NOT_SLUG = /[^a-z0-9]+/g;
// Dashes at either end. Matches both in "-pots-"; nothing in "pots-pans".
// https://regex101.com/?flavor=javascript&regex=%5E-%2B%7C-%2B%24&flags=g&testString=-pots-%0Apots-pans
const EDGE_DASHES = /^-+|-+$/g;

/** "Pots & Pans" → "pots-pans". */
export const slugify = (text: string) => text.toLowerCase().replace(NOT_SLUG, '-').replace(EDGE_DASHES, '');

/** A category's own page: /categories/<name>. Search engines list it; /shop?category= is the same list, filtered. */
export const categoryPath = (category: string) => `/categories/${slugify(category) || 'other'}`;
