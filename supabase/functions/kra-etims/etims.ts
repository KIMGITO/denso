// supabase/functions/kra-etims/etims.ts
// The pieces of a sale or credit note any KRA provider is sent: tax types, line amounts after
// discounts (VAT inside), units and retries. The builders take plain rows and return plain
// objects, so their amounts are checked by supabase/tests/functions/kra_etims_test.ts without a
// provider or a database. The monthly KRA file's lines (kra_tax_lines, 20261231061) use the same
// amounts, worked out in SQL. Direct KRA (OSCU) calls were removed in 20261231062.
import { linePieces } from "../shared/packs.ts";

export type Env = "sandbox" | "production";

const VAT_STANDARD = 16;
const VAT_REDUCED = 8;
const PERCENT = 100;
const CENTS = 100;
/** Below this a sale's tax counts as none (half a cent). */
const NO_TAX_BELOW = 0.004;
const HTTP_BAD_GATEWAY = 502;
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

/** Minutes to wait before trying again after this many failed tries: 1, 2, 4 ... at most 6 hours. */
export function retryDelayMinutes(attempts: number): number {
  return Math.min(RETRY_GROWTH ** Math.max(0, attempts - 1), RETRY_MAX_MINUTES);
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
  /** Pieces in the pack it was sold in (1 = pieces, 20261231090). KRA is told pieces. */
  pack_size?: number | string | null;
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
    // A pack line goes as its pieces (2 trays of 30 = 60 eggs) at the price per piece, so KRA's
    // stock moves like ours; the line's money is the same.
    qty: linePieces(Number(l.quantity), Number(l.pack_size) || 1),
    prc: (Number(l.unit_price) / (Number(l.pack_size) || 1)) * (1 + rate),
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

/** Each line's amount after discounts; the last line takes up the rounding so they add up to finalTotal. */
export function lineTotals(rows: SaleRow[], finalTotal: number): number[] {
  const rounded = rows.map((r) => round2(r.supply - r.disc));
  const before = round2(rounded.slice(0, -1).reduce((a, b) => a + b, 0));
  return rounded.map((t, i) => (i === rounded.length - 1 ? round2(finalTotal - before) : t));
}

// ── Credit notes ───────────────────────────────────────────────────────────────────────────────

export type CreditNoteLine = {
  transaction_item_id: string | null;
  name: string;
  quantity: number | string;
  line_total: number | string;
  /** Pieces in the pack the refunded line was sold in (1 = pieces). */
  pack_size?: number | string | null;
};
