// src/utils/productCode.ts
// Product codes (SKU). Full code: company initials, category, number, e.g. "KK-FISH-123".
// On paper and at the till the initials are left off and the quantity goes straight after the
// three-digit number: "FISH-123" = 1, "FISH-123.5" = 0.5, "FISH-12310" = 10, "FISH-1231.5" = 1.5.

/** Any product with a code; the till and the code sheet pass the app's Product. */
export interface Coded { id: string; name: string; sku: string }

// A made code in storage (lowercase), with or without initials. Matches "kk-fish-123" and
// "fish-123"; rejects "sku-1234" and "kk-fish-12". https://regex101.com/?regex=%5E(%3F%3A%5Ba-z0-9%5D%7B2%7D-)%3F(%5Ba-z0-9%5D%7B4%7D-%5Cd%7B3%7D)%24
const MADE_CODE = /^(?:[a-z0-9]{2}-)?([a-z0-9]{4}-\d{3})$/;

const lettersAndDigits = (s: string) => s.normalize('NFD').replace(/[^a-zA-Z0-9 ]/g, '').trim();

/** "Kay Kays" = KK, "Test Bistro" = TB, "Bistro" = BI. */
export function companyInitials(companyName: string | null | undefined): string {
  const words = lettersAndDigits(companyName ?? '').split(/\s+/).filter(Boolean);
  const two = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2);
  return (two || 'SK').padEnd(2, 'X').toUpperCase();
}

export function categoryPart(category: string): string {
  return lettersAndDigits(category).replace(/ /g, '').slice(0, 4).padEnd(4, 'X').toUpperCase();
}

/** The code as written on paper: "kk-fish-123" = "FISH-123". Other codes are shown whole. */
export function shortCode(sku: string | null | undefined): string {
  const s = (sku ?? '').trim().toLowerCase();
  return (MADE_CODE.exec(s)?.[1] ?? s).toUpperCase();
}

/**
 * A new code no other product here uses, even without the initials. `taken` holds codes the
 * database refused (a deleted product keeps its code).
 */
export function makeSku(opts: {
  companyName: string | null | undefined;
  category: string;
  products: readonly Coded[];
  taken?: readonly string[];
  random?: () => number;
}): string {
  const random = opts.random ?? Math.random;
  const used = new Set([...opts.products.map((p) => p.sku), ...(opts.taken ?? [])].map(shortCode));
  const first = categoryPart(opts.category);
  // A category with all 900 numbers used moves to FISA, FISB…
  const parts = [first, ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (l) => first.slice(0, 3) + l)];
  const start = Math.floor(random() * 900);
  for (const part of parts) {
    for (let i = 0; i < 900; i++) {
      const code = `${part}-${100 + ((start + i) % 900)}`;
      if (!used.has(code)) return `${companyInitials(opts.companyName)}-${code}`;
    }
  }
  throw new Error('No product codes are left in this category.');
}

/** The code after an edit: same category keeps its number, so written and printed codes still work. */
export function skuAfterEdit(opts: {
  companyName: string | null | undefined;
  product: Coded & { category: string };
  category: string;
  products: readonly Coded[];
}): string {
  const current = MADE_CODE.exec(opts.product.sku.trim().toLowerCase());
  const sameCategory = opts.category.trim().toLowerCase() === opts.product.category.trim().toLowerCase();
  if (current && sameCategory) return `${companyInitials(opts.companyName)}-${current[1].toUpperCase()}`;
  // A code the shop typed itself (a factory barcode, say) is never replaced.
  if (opts.product.sku.trim() && !current) return opts.product.sku;
  return makeSku({ ...opts, products: opts.products.filter((p) => p.id !== opts.product.id) });
}

export interface CodeHit<T extends Coded> { product: T; quantity: number }

const squash = (s: string) => s.toLowerCase().replace(/,/g, '.').replace(/[^a-z0-9.]/g, '').replace(/\.+$/, '');

// What may follow the number: a quantity with at most one decimal. Matches "10", ".5", "0.5",
// "1.5"; rejects "05" (a lost point?), "1.25". https://regex101.com/?regex=%5E(%3F%3A%5B1-9%5D%5Cd%7B0%2C3%7D%7C0(%3F%3D%5C.))%3F(%3F%3A%5C.%5Cd)%3F%24
const QUANTITY = /^(?:[1-9]\d{0,3}|0(?=\.))?(?:\.\d)?$/;

function quantityOf(rest: string): number | null {
  if (rest === '') return 1;
  if (!QUANTITY.test(rest)) return null;
  return Number(rest) > 0 ? Number(rest) : null;
}

/**
 * Products a scanned, typed or written code can mean, with the quantity. Usually one; several
 * when two products share a code (only possible with codes typed by hand), so a person picks.
 */
export function readCode<T extends Coded>(text: string, products: readonly T[]): CodeHit<T>[] {
  const code = squash(text);
  if (code.length < 3) return [];
  const whole = products.filter((p) => p.sku && (squash(p.sku) === code || squash(shortCode(p.sku)) === code));
  if (whole.length) return whole.map((product) => ({ product, quantity: 1 }));
  return products.flatMap((product) => {
    // Only made codes end in exactly three digits, so only they can carry a quantity.
    if (!MADE_CODE.test((product.sku ?? '').trim().toLowerCase())) return [];
    const key = [squash(product.sku), squash(shortCode(product.sku))].find((k) => code.startsWith(k));
    const quantity = key ? quantityOf(code.slice(key.length)) : null;
    return quantity == null ? [] : [{ product, quantity }];
  });
}

// Letters and digits a camera mixes up in handwriting.
const AS_LETTER: Record<string, string> = { '0': 'o', '1': 'i', '2': 'z', '5': 's', '6': 'g', '8': 'b' };
const AS_DIGIT: Record<string, string> = { o: '0', q: '0', d: '0', i: '1', l: '1', z: '2', s: '5', g: '6', b: '8' };
const asLetters = (s: string) => s.replace(/[012568]/g, (c) => AS_LETTER[c]).replace(/l/g, 'i');
const asDigits = (s: string) => s.replace(/[oqdilzsgb]/g, (c) => AS_DIGIT[c]);

/** One line the camera read from paper. Unsure (no product, or more than one) gives null. */
export function readWrittenLine<T extends Coded>(line: string, products: readonly T[]): CodeHit<T> | null {
  // "FISH-123 x 10" is the same as "FISH-12310".
  const code = squash(line.replace(/([\doil])\s*[x×*]\s*(?=[\d.])/gi, '$1'));
  const exact = readCode(code, products);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const hits = products.flatMap((product) => {
    const made = MADE_CODE.exec((product.sku ?? '').trim().toLowerCase());
    if (!made) return [];
    const short = squash(made[1]);
    const tries = [code, ...(squash(product.sku).length > short.length ? [code.slice(2)] : [])];
    const tail = tries
      .filter((t) => t.length >= 7 && asLetters(t.slice(0, 4)) === asLetters(short.slice(0, 4)))
      .map((t) => asDigits(t.slice(4)))
      .find((t) => t.startsWith(short.slice(4)));
    const quantity = tail ? quantityOf(tail.slice(3)) : null;
    return quantity == null ? [] : [{ product, quantity }];
  });
  return hits.length === 1 ? hits[0] : null;
}

/** The code with its quantity, as it would be written: 10 of fish = "FISH-12310", half = "FISH-1230.5". */
export function codeWithQuantity(hit: CodeHit<Coded>): string {
  const short = shortCode(hit.product.sku);
  return hit.quantity === 1 || !MADE_CODE.test(short.toLowerCase()) ? short : `${short}${hit.quantity}`;
}

// Writing that looks like a code: letters and digits ending in a three-digit number or more.
// Matches "fish-129", "kk fish 12910"; rejects "total 500 ksh", "0712345678".
// https://regex101.com/?regex=%5E(%3F%3A%5Ba-z0-9%5D%7B2%7D%5B-%20%5D)%3F%5Ba-z%5D%5Ba-z0-9%5D%7B3%7D%5Cs*-%3F%5Cs*%5Cd%7B3%2C%7D(%3F%3A%5C.%5Cd)%3F%24
const LOOKS_LIKE_CODE = /^(?:[a-z0-9]{2}[- ])?[a-z][a-z0-9]{3}\s*-?\s*\d{3,}(?:\.\d)?$/i;
export const looksLikeCode = (line: string): boolean => LOOKS_LIKE_CODE.test(line.trim());
