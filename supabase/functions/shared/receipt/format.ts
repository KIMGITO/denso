// Number, code and character rules the receipt needs, kept here so the app and the email server
// (Deno) draw the same receipt without reaching into src/. Each one is the same rule as its app
// twin (src/utils/money.ts, idUtils.ts, paymentProof.ts, stringUtils.ts); src/test/runTests.ts
// checks they agree.

const MONEY_DECIMALS = 2;
const QTY_DECIMALS = 1;
const DECIMAL_BASE = 10;
const SHORT_ID_LENGTH = 8;
const HEX = 16;
const LEGACY_TIME_START = 6;
const LEGACY_TIME_END = 32;
const HEX_PAIR = 2;

// Number.EPSILON keeps 1.005 -> 1.01 instead of 1.00.
const roundTo = (n: number, places: number) => {
  const v = Number(n) || 0;
  const f = DECIMAL_BASE ** places;
  return Math.round((v + Math.sign(v) * Number.EPSILON) * f) / f;
};

export const roundMoney = (n: number | null | undefined): number => roundTo(Number(n) || 0, MONEY_DECIMALS);

/** "1,250.50": always two decimals, with thousands separators. */
export function moneyNumber(n: number | null | undefined): string {
  return roundMoney(n).toLocaleString("en-KE", { minimumFractionDigits: MONEY_DECIMALS, maximumFractionDigits: MONEY_DECIMALS });
}

/** "2", "1.5", "1,200": at most one decimal place. */
export function formatQty(n: number | null | undefined): string {
  return roundTo(Number(n) || 0, QTY_DECIMALS).toLocaleString("en-KE", { maximumFractionDigits: QTY_DECIMALS });
}

// An old "tx-<ms>" id stored as hex: "74782d3137303030303030303030303030" style, 32 hex digits
// starting 74782d3 then pairs 3x. Matches "74782d31373030303030303030303030", rejects "3fa85f64...".
// https://regex101.com/?regex=%5E74782d3%5B0-9%5D%7B1%7D(3%5B0-9%5D)%7B12%7D%24&flags=i&testString=74782d31373030303030303030303030
const LEGACY_ID = /^74782d3[0-9]{1}(3[0-9]){12}$/i;
// Anything but a letter or digit: matches "-" in "3fa85f64-5717", not "3fa8".
// https://regex101.com/?regex=%5B%5Ea-zA-Z0-9%5D&flags=g&testString=3fa85f64-5717
const NOT_ALNUM = /[^a-zA-Z0-9]/g;

/** Old "tx-<ms>" sale ids: the code is the last 8 hex digits of the time (same as idUtils). */
function legacyShortId(clean: string): string | null {
  if (!LEGACY_ID.test(clean)) return null;
  const pairs = Array.from({ length: (LEGACY_TIME_END - LEGACY_TIME_START) / HEX_PAIR }, (_, i) => LEGACY_TIME_START + i * HEX_PAIR);
  const ms = pairs.map((at) => String.fromCharCode(parseInt(clean.slice(at, at + HEX_PAIR), HEX))).join("");
  return BigInt(ms).toString(HEX).padStart(SHORT_ID_LENGTH, "0").slice(-SHORT_ID_LENGTH);
}

/** The sale's 8-character code: "3FA85F64". */
export function shortId(id: string | null | undefined): string {
  if (!id) return "";
  const clean = id.replace(NOT_ALNUM, "");
  return (legacyShortId(clean) || clean.slice(0, SHORT_ID_LENGTH)).toUpperCase();
}

/** "TXN-3FA85F64", as fn_receipt_number() in the database. */
export const receiptNumber = (id: string | null | undefined): string => (id ? `TXN-${shortId(id)}` : "");

const CODE_METHODS: ReadonlySet<string> = new Set(["M-Pesa", "Airtel Money", "Bank"]);

/** Methods whose sales carry the payment's code (paymentProof.ts). */
export const needsPaymentCode = (method: string | null | undefined): boolean => CODE_METHODS.has(method ?? "");

// A run of spaces, tabs or line breaks: matches "  " in "zoe  otieno", nothing in "zoe".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=zoe%20%20otieno
const SPACES = /\s+/;

/** "zoe  otieno" -> "Zoe Otieno" (stringUtils.customerName). */
export function customerName(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().split(SPACES).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

// Accent marks left over once letters are split from them: matches the mark in "ë", not "e".
// https://regex101.com/?regex=%5B%5Cu0300-%5Cu036f%5D&flags=gu&testString=e%CC%88
const ACCENT_MARKS = /[\u0300-\u036f]/g;
// One character the printer has (space to "~", or a line break): matches "a", rejects "\u00e9".
// https://regex101.com/?regex=%5E%5B%5Cx20-%5Cx7e%5Cn%5D%24&testString=a
const PRINTABLE = /^[\x20-\x7e\n]$/;

/** Characters with a plain stand-in; whatever is left over and not plain becomes "?". */
const PLAIN: Readonly<Record<string, string>> = {
  "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u2032": "'",
  "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u2033": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\u2026": "...",
  "\u00a0": " ", "\u2007": " ", "\u202f": " ",
  "\u00df": "ss", "\u00e6": "ae", "\u00c6": "AE", "\u00f8": "o", "\u00d8": "O",
};

/**
 * Receipt printers have plain letters only (one-byte code pages), so every copy of the receipt
 * uses the characters the paper can show: accents dropped, curly quotes and dashes made plain,
 * anything else (emoji, other scripts) a "?". Done before lines are measured, so a "?" takes the
 * one place the column counted and amounts stay lined up on paper, PDF, preview and chat.
 */
export function toPrinterText(value: string): string {
  const folded = String(value).normalize("NFD").replace(ACCENT_MARKS, "");
  // Per character, not per UTF-16 unit, so an emoji becomes one "?".
  return Array.from(folded, (ch) => PLAIN[ch] ?? (PRINTABLE.test(ch) ? ch : "?")).join("");
}
