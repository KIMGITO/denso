// Values as emails show them. Money follows the money rule (2 decimal places, "KSh 1,250.50",
// the same as src/utils/money.ts); quantities have at most 1 decimal place; times are Kenya time.

const MONEY_PLACES = 2;
const QTY_PLACES = 1;
export const NAIROBI = "Africa/Nairobi";

const HTML_ENTITY: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Every value put into an email's HTML is escaped, so names can't inject markup. */
export function esc(value: unknown): string {
  // The five characters HTML gives meaning to: matches "<" and "&" in "<b>&", nothing in "Mama Mboga".
  // https://regex101.com/?regex=%5B%26%3C%3E%22%27%5D&testString=%3Cb%3E%26
  return String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ENTITY[c]);
}

/** "" for null/undefined, else the text. */
export const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

export const num = (value: unknown): number => Number(value) || 0;

/** "KSh 1,250.50" */
export function money(value: unknown): string {
  const n = num(value);
  const text = Math.abs(n).toLocaleString("en-KE", { minimumFractionDigits: MONEY_PLACES, maximumFractionDigits: MONEY_PLACES });
  return `${n < 0 ? "- " : ""}KSh ${text}`;
}

/** "2", "1.5" */
export function qty(value: unknown): string {
  return num(value).toLocaleString("en-KE", { maximumFractionDigits: QTY_PLACES });
}

function parse(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "31 Dec 2026" */
export function day(value: unknown): string {
  const d = parse(value);
  if (!d) return "";
  return new Intl.DateTimeFormat("en-KE", { timeZone: NAIROBI, day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** "14:35" */
export function clock(value: unknown): string {
  const d = parse(value);
  if (!d) return "";
  return new Intl.DateTimeFormat("en-KE", { timeZone: NAIROBI, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** "31 Dec 2026, 14:35" */
export function dateTime(value: unknown): string {
  const d = day(value);
  return d ? `${d}, ${clock(value)}` : "";
}

// Browser and system names, first match wins. Each pattern matches the token in a real user
// agent, e.g. "Edg/120" (Edge), "Firefox/121", "Android 14"; "Chrome/120" alone is Chrome.
// https://regex101.com/?regex=Edg%5C%2F&testString=Mozilla%2F5.0%20Chrome%2F120%20Edg%2F120
const APPS: ReadonlyArray<[RegExp, string]> = [
  [/Denso(?: POS)?|ISMS|Capacitor/i, "The app"],
  [/Edg\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: ReadonlyArray<[RegExp, string]> = [
  [/Android/, "Android"],
  [/iPhone|iPad/, "iPhone or iPad"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];
const nameFrom = (ua: string, list: ReadonlyArray<[RegExp, string]>): string =>
  list.find(([pattern]) => pattern.test(ua))?.[1] ?? "";

/** "Chrome on Windows" from a browser's user agent; the raw string is never shown. */
export function deviceName(userAgent: unknown): string {
  const ua = str(userAgent);
  if (!ua) return "An unknown device";
  const app = nameFrom(ua, APPS) || "A browser";
  const os = nameFrom(ua, SYSTEMS);
  return os ? `${app} on ${os}` : app;
}

/** "Paid", "Part paid"... for a document's payment status. */
export const STATUS_WORD: Readonly<Record<string, string>> = {
  paid: "Paid",
  part_paid: "Part paid",
  unpaid: "Not paid yet",
  credited: "Credited",
  void: "Cancelled",
};
