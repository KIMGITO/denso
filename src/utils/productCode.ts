// src/utils/productCode.ts
// Product codes (SKU): four letters and three digits, no separators, e.g. "TRFR533". The first two
// letters are the company (Test Restaurant = TR), the next two the category (Fresh = FR).
// On paper and at the till a quantity may follow the digits: "TRFR533" = 1, "TRFR533.5" = 0.5,
// "TRFR53310" = 10, "TRFR5331.5" = 1.5.

import { packByBarcode, type Pack } from '../../supabase/functions/shared/packs';

/** Any product with a code; the till and the code sheet pass the app's Product. */
export interface Coded { id: string; name: string; sku: string }

// A made code, lowercase. Matches "trfr533"; rejects "tr-fres-533", "trfr53", "6161100123456".
// https://regex101.com/?regex=%5E%5Ba-z%5D%7B4%7D%5Cd%7B3%7D%24
const MADE_CODE = /^[a-z]{4}\d{3}$/;
// The longer codes the app made before. Matches "kk-fish-123"; rejects "sku-1234", "btr-250".
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%7B2%7D-%5Ba-z0-9%5D%7B4%7D-%5Cd%7B3%7D%24
const OLD_CODE = /^[a-z0-9]{2}-[a-z0-9]{4}-\d{3}$/;

const stored = (sku: string | null | undefined) => (sku ?? '').trim().toLowerCase();
export const isMadeCode = (sku: string | null | undefined): boolean => MADE_CODE.test(stored(sku));
/** No code, or one of the longer codes the app made before: the code sheet offers a new one. */
export const needsCode = (sku: string | null | undefined): boolean => !stored(sku) || OLD_CODE.test(stored(sku));

// Letters only: a digit among the letters is the easiest thing to misread in handwriting.
const letters = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[^a-zA-Z ]/g, '').trim();

/** "Kay Kays" = KK, "Test Bistro" = TB, "Bistro" = BI. */
export function companyInitials(companyName: string | null | undefined): string {
  const words = letters(companyName).split(/\s+/).filter(Boolean);
  const two = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2);
  return (two || 'SK').padEnd(2, 'X').toUpperCase();
}

/** "Fresh" = FR, "T & C" = TC. */
export const categoryPart = (category: string): string =>
  letters(category).replace(/ /g, '').slice(0, 2).padEnd(2, 'X').toUpperCase();

/** The code as people see and write it. */
export const showCode = (sku: string | null | undefined): string => stored(sku).toUpperCase();

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FIRST_NUMBER = 100;
const NUMBERS = 900;

/**
 * A new code no other product here uses. `taken` holds codes the database refused (a deleted
 * product keeps its code).
 */
export function makeSku(opts: {
  companyName: string | null | undefined;
  category: string;
  products: readonly Coded[];
  taken?: readonly string[];
  random?: () => number;
}): string {
  const used = new Set([...opts.products.map((p) => p.sku), ...(opts.taken ?? [])].map(stored));
  const company = companyInitials(opts.companyName);
  const category = categoryPart(opts.category);
  // Two letters with all 900 numbers used move to the next: FI, FA, FB…
  const parts = [category, ...Array.from(ALPHABET, (l) => category[0] + l)];
  const start = Math.floor((opts.random ?? Math.random)() * NUMBERS);
  for (const part of parts) {
    for (let i = 0; i < NUMBERS; i++) {
      const code = `${company}${part}${FIRST_NUMBER + ((start + i) % NUMBERS)}`;
      if (!used.has(code.toLowerCase())) return code;
    }
  }
  throw new Error('No product codes are left in this category.');
}

/** The code after an edit: same category keeps its code, so written and printed codes still work. */
export function skuAfterEdit(opts: {
  companyName: string | null | undefined;
  product: Coded & { category: string };
  category: string;
  products: readonly Coded[];
}): string {
  const { product } = opts;
  const sameCategory = opts.category.trim().toLowerCase() === product.category.trim().toLowerCase();
  // A code the shop typed itself (a factory barcode, say) is never replaced.
  if (!needsCode(product.sku) && (sameCategory || !isMadeCode(product.sku))) return product.sku;
  return makeSku({ ...opts, products: opts.products.filter((p) => p.id !== product.id) });
}

/** A product found by its code, how many, and the pack when its pack's barcode was read
 *  (quantity then counts packs). */
export interface CodeHit<T extends Coded> { product: T; quantity: number; pack?: Pack | null }

/** A pack's own barcode (the tray's code): one of that pack. */
export function readPackCode<T extends Coded & { packs?: Pack[] }>(text: string, products: readonly T[]): CodeHit<T>[] {
  return products.flatMap((product) => {
    const pack = packByBarcode(text, product.packs ?? []);
    return pack ? [{ product, quantity: 1, pack }] : [];
  });
}

export const squash = (s: string) => s.toLowerCase().replace(/,/g, '.').replace(/[^a-z0-9.]/g, '').replace(/\.+$/, '');

// What may follow the code: a quantity with at most one decimal. Matches "10", ".5", "0.5",
// "1.5"; rejects "05" (a lost point?), "1.25". https://regex101.com/?regex=%5E(%3F%3A%5B1-9%5D%5Cd%7B0%2C3%7D%7C0(%3F%3D%5C.))%3F(%3F%3A%5C.%5Cd)%3F%24
const QUANTITY = /^(?:[1-9]\d{0,3}|0(?=\.))?(?:\.\d)?$/;

/** The quantity written after a code: nothing = 1, not a quantity = null. */
export function quantityOf(rest: string): number | null {
  if (rest === '') return 1;
  if (!QUANTITY.test(rest)) return null;
  return Number(rest) > 0 ? Number(rest) : null;
}

const MADE_LENGTH = 7;

/**
 * Products a scanned or typed code can mean, with the quantity. Usually one; several when two
 * products share a code (only possible with codes typed by hand), so a person picks.
 */
export function readCode<T extends Coded>(text: string, products: readonly T[]): CodeHit<T>[] {
  const code = squash(text);
  if (code.length < 3) return [];
  const whole = products.filter((p) => p.sku && squash(p.sku) === code);
  if (whole.length) return whole.map((product) => ({ product, quantity: 1 }));
  // Only made codes end in exactly three digits, so only they can carry a quantity.
  // "TRFR533 x 10" is the same as "TRFR53310".
  const made = code.slice(0, MADE_LENGTH);
  const quantity = isMadeCode(made) ? quantityOf(code.slice(MADE_LENGTH).replace(/^x/, '')) : null;
  if (quantity === null) return [];
  return products.filter((p) => stored(p.sku) === made).map((product) => ({ product, quantity }));
}

/** Products whose code ends in these three digits, for a number scanned or typed alone ("533"). */
export function readNumber<T extends Coded>(text: string, products: readonly T[]): CodeHit<T>[] {
  const number = text.trim();
  if (!/^\d{3}$/.test(number)) return [];
  return products.filter((p) => isMadeCode(p.sku) && stored(p.sku).endsWith(number)).map((product) => ({ product, quantity: 1 }));
}

// Writing that looks like a code. Matches "TRFR539", "trfr 53910", "T2FR539"; rejects
// "total 500 ksh", "0712345678". https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9%5D%7B3%7D%5B-%20%5D%3F%5Cd%7B3%2C%7D(%3F%3A%5C.%5Cd)%3F%24
const LOOKS_LIKE_CODE = /^[a-z][a-z0-9]{3}[- ]?\d{3,}(?:\.\d)?$/i;
export const looksLikeCode = (line: string): boolean => LOOKS_LIKE_CODE.test(line.trim());
