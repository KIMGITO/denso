// supabase/functions/kra-etims/etims.ts
// The KRA eTIMS (OSCU) call and the pieces of a sale or credit note KRA is sent. The builders here
// take plain rows and return plain objects, so their amounts are checked by
// supabase/tests/functions/kra_etims_test.ts without KRA or a database.
// Not yet run against the KRA sandbox: field names follow the OSCU specification.

export type Env = "sandbox" | "production";

export const API: Record<Env, string> = {
  sandbox: Deno.env.get("KRA_ETIMS_SANDBOX_URL") || "https://etims-api-sbx.kra.go.ke/etims-api",
  production: Deno.env.get("KRA_ETIMS_PRODUCTION_URL") || "https://etims-api.kra.go.ke/etims-api",
};

export const VERIFY: Record<Env, string> = {
  sandbox: "https://etims-sbx.kra.go.ke/common/link/etims/receipt/indexEtimsReceiptData?Data=",
  production: "https://etims.kra.go.ke/common/link/etims/receipt/indexEtimsReceiptData?Data=",
};

const VAT_STANDARD = 16;
const VAT_REDUCED = 8;
const PERCENT = 100;
const CENTS = 100;
/** Below this a sale's tax counts as none (half a cent). */
const NO_TAX_BELOW = 0.004;
const NAME_MAX = 200;
const KRA_TIMEOUT_MS = 25_000;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;
const RETRY_GROWTH = 2;
const RETRY_MAX_MINUTES = 360;

// eTIMS tax types and their rates (percent).
export const TAX_RATES: Record<string, number> = { A: 0, B: VAT_STANDARD, C: 0, D: 0, E: VAT_REDUCED };
export const TAX_TYPES = ["A", "B", "C", "D", "E"] as const;

export const PAYMENT_TYPES: Record<string, string> = {
  Cash: "01",
  Credit: "02",
  Credit_Debt: "02",
  Bank: "04",
  Card: "05",
  "M-Pesa": "06",
  "Airtel Money": "06",
};

// Refund reason sent with every credit note. KRA's code list (selectCodeList) holds the choices;
// check this code against it in the sandbox before going live.
export const REFUND_REASON = "06";

// A KRA PIN: one letter, nine digits, one letter. Matches "P051234567X"; rejects "P05123456X".
// https://regex101.com/?regex=%5E%5BA-Z%5D%5B0-9%5D%7B9%7D%5BA-Z%5D%24&testString=P051234567X
export const PIN = /^[A-Z][0-9]{9}[A-Z]$/;

export const round2 = (n: number) => Math.round(n * CENTS) / CENTS;

export class KraError extends Error {
  constructor(message: string, public code = "KRA_REJECTED", public status = HTTP_BAD_GATEWAY) {
    super(message);
  }
}

/** What KRA answers: a result code ("000" is success), a message and the data. */
export type KraReply = { resultCd?: string; resultMsg?: string; data?: Record<string, unknown> | null };

export async function kraPost(env: Env, path: string, body: unknown, headers: Record<string, string> = {}): Promise<KraReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KRA_TIMEOUT_MS);
  try {
    const res = await fetch(`${API[env]}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as KraReply;
    } catch {
      throw new KraError(`KRA answered with something unexpected (HTTP ${res.status}).`, "KRA_BAD_RESPONSE");
    }
  } catch (err) {
    if (err instanceof KraError) throw err;
    if ((err as Error).name === "AbortError") throw new KraError("KRA did not answer in time. Try again.", "KRA_TIMEOUT", HTTP_GATEWAY_TIMEOUT);
    throw new KraError("Could not reach KRA. Try again shortly.", "KRA_UNREACHABLE", HTTP_BAD_GATEWAY);
  } finally {
    clearTimeout(timer);
  }
}

export function ok(reply: KraReply | null | undefined): boolean {
  return reply?.resultCd === "000";
}

export function kraMessage(reply: KraReply | null | undefined, fallback: string): string {
  const msg = String(reply?.resultMsg || "").trim();
  return msg ? `KRA: ${msg}` : fallback;
}

/** Minutes to wait before trying again after this many failed tries: 1, 2, 4 ... at most 6 hours. */
export function retryDelayMinutes(attempts: number): number {
  return Math.min(RETRY_GROWTH ** Math.max(0, attempts - 1), RETRY_MAX_MINUTES);
}

/** yyyyMMddHHmmss in Kenyan time, the format eTIMS uses. */
export function kraDateTime(iso: string): { stamp: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const day = `${get("year")}${get("month")}${get("day")}`;
  return { day, stamp: `${day}${get("hour")}${get("minute")}${get("second")}` };
}

const UNIT_CODES: { code: string; names: string[] }[] = [
  { code: "KG", names: ["kg", "kgs", "kilogram", "kilograms"] },
  { code: "L", names: ["l", "ltr", "litre", "litres", "liter", "liters"] },
  { code: "GRM", names: ["g", "gram", "grams"] },
  { code: "ML", names: ["ml", "millilitre", "millilitres"] },
];

/** eTIMS quantity unit codes for the units this app uses; anything else is a piece ("U"). */
export function qtyUnit(unit: string | null | undefined): string {
  const u = String(unit || "").trim().toLowerCase();
  return UNIT_CODES.find((c) => c.names.includes(u))?.code ?? "U";
}

// ── Sales ──────────────────────────────────────────────────────────────────────────────────────

export type SaleTx = {
  total: number | string;
  discount: number | string;
  tax: number | string;
  final_total: number | string;
  is_delivery?: boolean | null;
  delivery_fee?: number | string | null;
};

export type SaleLine = {
  id: string;
  product_id: string | null;
  product_name: string;
  unit_price: number | string;
  quantity: number | string;
  discount_percentage: number | string;
  unit?: string | null;
  /** The product's VAT type when sold (transaction_items.vat_type). */
  vat_type?: string | null;
};

/** One line as it will be sent: the key names the registered KRA item (product id or "delivery"). */
export type SaleRow = {
  lineId: string;
  key: string;
  name: string;
  unit: string | null;
  qty: number;
  prc: number;
  supply: number;
  disc: number;
  taxType: string;
  service: boolean;
};

/** The line as KRA signed it, kept on the receipt so a credit note can repeat it. */
export type SignedItem = {
  seq: number;
  lineId: string;
  itemCd: string;
  itemClsCd: string;
  itemNm: string;
  qtyUnitCd: string;
  taxTyCd: string;
  prc: number;
  qty: number;
  totAmt: number;
};

/** One line of KRA's itemList. */
export type KraItem = {
  itemSeq: number;
  itemCd: string;
  itemClsCd: string;
  itemNm: string;
  bcd: null;
  pkgUnitCd: string;
  pkg: number;
  qtyUnitCd: string;
  qty: number;
  prc: number;
  splyAmt: number;
  dcRt: number;
  dcAmt: number;
  isrccCd: null;
  isrccNm: null;
  isrcRt: null;
  isrcAmt: null;
  taxTyCd: string;
  taxblAmt: number;
  taxAmt: number;
  totAmt: number;
};

export type ItemCode = { item_code: string; item_class_code: string };

export type Amounts = { taxable: Record<string, number>; taxAmt: Record<string, number> };

/** Whether the sale carried VAT at all (the shop is VAT-registered with eTIMS and VAT was on). */
export function chargedVat(tx: SaleTx): boolean {
  return Number(tx.tax) > NO_TAX_BELOW;
}

/**
 * A line's KRA tax type: its product's type when the sale carried VAT (B 16%, E 8%, C zero-rated,
 * A exempt); otherwise the business's no-VAT type for every line.
 */
export function lineTaxType(line: SaleLine, vatCharged: boolean, noVatTaxType: string): string {
  const type = line.vat_type ?? "B";
  return vatCharged && type in TAX_RATES ? type : noVatTaxType;
}

const share = (pct: number | string) => Number(pct) / PERCENT;

/**
 * VAT-inclusive lines (the app adds VAT on top of each line at its product's rate; eTIMS amounts
 * include it). The last line takes up any rounding, in saleItemList.
 */
export function saleRows(tx: SaleTx, lines: SaleLine[], noVatTaxType: string): SaleRow[] {
  const vatCharged = chargedVat(tx);
  const gross = (l: SaleLine) => Number(l.unit_price) * Number(l.quantity);
  const itemDiscounts = lines.reduce((s, l) => s + gross(l) * share(l.discount_percentage), 0);
  const cartDiscount = Math.max(0, Number(tx.discount) - itemDiscounts);
  const lineNets = lines.map((l) => gross(l) * (1 - share(l.discount_percentage)));
  const netSum = lineNets.reduce((a, b) => a + b, 0) || 1;
  const rows: SaleRow[] = lines.map((l, i) => {
    const taxType = lineTaxType(l, vatCharged, noVatTaxType);
    const rate = TAX_RATES[taxType] / PERCENT;
    return {
    lineId: l.id,
    // A product registered under one tax type gets a new KRA item if its type changes.
    key: `${l.product_id ?? `line:${l.id}`}:${taxType}`,
    name: l.product_name,
    unit: l.unit ?? null,
    qty: Number(l.quantity),
    prc: Number(l.unit_price) * (1 + rate),
    supply: gross(l) * (1 + rate),
    disc: (gross(l) * share(l.discount_percentage) + cartDiscount * (lineNets[i] / netSum)) * (1 + rate),
    taxType,
    service: false,
    };
  });
  const fee = Number(tx.delivery_fee ?? 0);
  // The app charges delivery without VAT, so it is reported under the no-VAT type.
  const delivery: SaleRow[] = tx.is_delivery && fee > 0
    ? [{ lineId: "delivery", key: "delivery", name: "Delivery", unit: null, qty: 1, prc: fee, supply: fee, disc: 0, taxType: noVatTaxType, service: true }]
    : [];
  return [...rows, ...delivery];
}

function emptyAmounts(): Amounts {
  return { taxable: { A: 0, B: 0, C: 0, D: 0, E: 0 }, taxAmt: { A: 0, B: 0, C: 0, D: 0, E: 0 } };
}

function lineTax(total: number, taxType: string): number {
  const r = TAX_RATES[taxType] / PERCENT;
  return r > 0 ? round2((total * r) / (1 + r)) : 0;
}

function addTo(a: Amounts, taxType: string, total: number, tax: number): Amounts {
  return {
    taxable: { ...a.taxable, [taxType]: round2(a.taxable[taxType] + total) },
    taxAmt: { ...a.taxAmt, [taxType]: round2(a.taxAmt[taxType] + tax) },
  };
}

function kraItem(seq: number, code: ItemCode, name: string, qtyUnitCd: string, qty: number, prc: number, supply: number, total: number, taxType: string): KraItem {
  const dcAmt = round2(supply - total);
  return {
    itemSeq: seq,
    itemCd: code.item_code,
    itemClsCd: code.item_class_code,
    itemNm: name.slice(0, NAME_MAX),
    bcd: null,
    pkgUnitCd: "NT",
    pkg: 1,
    qtyUnitCd,
    qty,
    prc: round2(prc),
    splyAmt: supply,
    dcRt: supply > 0 ? round2((dcAmt / supply) * PERCENT) : 0,
    dcAmt,
    isrccCd: null,
    isrccNm: null,
    isrcRt: null,
    isrcAmt: null,
    taxTyCd: taxType,
    taxblAmt: total,
    taxAmt: lineTax(total, taxType),
    totAmt: total,
  };
}

/** Each line's amount after discounts; the last line takes up the rounding so they add up to finalTotal. */
export function lineTotals(rows: SaleRow[], finalTotal: number): number[] {
  const rounded = rows.map((r) => round2(r.supply - r.disc));
  const before = round2(rounded.slice(0, -1).reduce((a, b) => a + b, 0));
  return rounded.map((t, i) => (i === rounded.length - 1 ? round2(finalTotal - before) : t));
}

/** The itemList KRA is sent, and the lines kept for credit notes. */
export function saleItemList(rows: SaleRow[], codes: ItemCode[], finalTotal: number): Amounts & { itemList: KraItem[]; signed: SignedItem[] } {
  const totals = lineTotals(rows, finalTotal);
  const itemList = rows.map((r, i) =>
    kraItem(i + 1, codes[i], r.name, r.service ? "U" : qtyUnit(r.unit), r.qty, r.prc, round2(r.supply), totals[i], r.taxType)
  );
  const signed: SignedItem[] = itemList.map((it, i) => ({
    seq: it.itemSeq,
    lineId: rows[i].lineId,
    itemCd: it.itemCd,
    itemClsCd: it.itemClsCd,
    itemNm: it.itemNm,
    qtyUnitCd: it.qtyUnitCd,
    taxTyCd: it.taxTyCd,
    prc: it.prc,
    qty: it.qty,
    totAmt: it.totAmt,
  }));
  const amounts = itemList.reduce((a, it) => addTo(a, it.taxTyCd, it.totAmt, it.taxAmt), emptyAmounts());
  return { ...amounts, itemList, signed };
}

// ── Credit notes ───────────────────────────────────────────────────────────────────────────────

export type CreditNoteLine = {
  transaction_item_id: string | null;
  name: string;
  quantity: number | string;
  line_total: number | string;
};

/**
 * A credit note's lines as KRA items: each repeats the item code, tax type and price of the sale
 * line it gives back, with the credit note's own quantity and amount.
 */
export function creditNoteItemList(lines: CreditNoteLine[], saleItems: SignedItem[]): (Amounts & { itemList: KraItem[] }) | { error: string } {
  const matched = lines.map((l) => ({ l, item: saleItems.find((s) => s.lineId === l.transaction_item_id) }));
  const missing = matched.find((m) => !m.item);
  if (missing) return { error: `"${missing.l.name}" is not on the sale KRA signed, so it can't be credited.` };
  const itemList = matched.map(({ l, item }, i) => {
    const it = item as SignedItem;
    const qty = Number(l.quantity);
    const total = round2(Number(l.line_total));
    const supply = round2(Math.max(it.prc * qty, total));
    return kraItem(i + 1, { item_code: it.itemCd, item_class_code: it.itemClsCd }, it.itemNm, it.qtyUnitCd, qty, it.prc, supply, total, it.taxTyCd);
  });
  const amounts = itemList.reduce((a, it) => addTo(a, it.taxTyCd, it.totAmt, it.taxAmt), emptyAmounts());
  return { ...amounts, itemList };
}

/** taxblAmtA..E, taxRtA..E, taxAmtA..E and the totals, as KRA wants them on the invoice. */
export function totalsFields(a: Amounts): Record<string, number> {
  const perType = Object.fromEntries(
    TAX_TYPES.flatMap((t) => [[`taxblAmt${t}`, a.taxable[t]], [`taxRt${t}`, TAX_RATES[t]], [`taxAmt${t}`, a.taxAmt[t]]]),
  );
  return {
    totTaxblAmt: round2(Object.values(a.taxable).reduce((x, y) => x + y, 0)),
    totTaxAmt: round2(Object.values(a.taxAmt).reduce((x, y) => x + y, 0)),
    ...perType,
  };
}
