// supabase/functions/kra-etims/digitax.ts
// DigiTax (Namiri Technology), a KRA-approved eTIMS integrator: the call, and the pieces of a
// sale, refund and stock movement it is sent. The builders take plain rows and return plain
// objects, checked by supabase/tests/functions/digitax_test.ts. Field names and rules were proven
// against DigiTax's test system on 2026-12-14. Docs: https://ke.docs.digitax.tech
import { linePieces } from "../shared/packs.ts";
import { type CreditNoteLine, type Env, KraError, PAYMENT_TYPES, qtyUnit, REFUND_REASON, round2, type SaleRow, TAX_RATES } from "./etims.ts";

const API = Deno.env.get("DIGITAX_URL") || "https://api.digitax.tech/ke/v2";
const TIMEOUT_MS = 25_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_GATEWAY_TIMEOUT = 504;
const PERCENT = 100;
const QTY_STEPS = 1000;
const RATE_STEPS = 1_000_000;
const NAME_MAX = 200;
const NO_PRICE = 0.01;
const PIN_LENGTH = 11;
const BRANCH_LENGTH = 2;

// "Finished product"; DigiTax registers items that hold no stock as services by itself.
const ITEM_TYPE_PRODUCT = "2";
const INVOICE_APPROVED = "02";

/** DigiTax's class codes for goods in general, and the ones KRA's VAT return reads for 0% goods. */
export const CLASS_GOODS = "99010000";
const CLASS_SERVICE = "99020000";
const CLASS_BY_TAX_TYPE: Record<string, string> = { A: "99011000", C: "99032000" };

// A DigiTax class code: exactly 8 digits. Matches "99010000"; rejects "5020230100".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B8%7D%24&testString=99010000
export const DIGITAX_CLASS = /^[0-9]{8}$/;
// DigiTax writes TEST into the keys of its test businesses. Matches "ABC_TEST_x"; rejects "latest".
// https://regex101.com/?regex=(%5E%7C_)test(_%7C%24)&testString=ABC_TEST_x&flags=i
const TEST_KEY = /(^|_)test(_|$)/i;
// The signed part of a verify link: PIN (11), branch (2), signature. Matches "Data=P051234567X00ABCD".
// https://regex101.com/?regex=Data%3D(%5BA-Z0-9%5D%7B13%2C%7D)&testString=Data%3DP051234567X00ABCD
const VERIFY_DATA = /Data=([A-Z0-9]{13,})/;

export const isTestKey = (key: string) => TEST_KEY.test(key);

const round3 = (n: number) => Math.round(n * QTY_STEPS) / QTY_STEPS;

// ── The call ───────────────────────────────────────────────────────────────────────────────────

export type DigitaxReply = { status: number; body: Record<string, unknown> };

/** Calls DigiTax. Refusals come back as a reply; only "no answer" and a refused key throw. */
export async function digitaxCall(key: string, method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<DigitaxReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-API-Key": key },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (res.status === HTTP_UNAUTHORIZED || res.status === HTTP_FORBIDDEN) {
      throw new KraError("DigiTax did not accept this shop's key. Copy the key again from DigiTax and reconnect.", "DIGITAX_KEY_REFUSED");
    }
    try {
      return { status: res.status, body: JSON.parse(text) as Record<string, unknown> };
    } catch {
      throw new KraError(`DigiTax answered with something unexpected (HTTP ${res.status}).`, "KRA_BAD_RESPONSE");
    }
  } catch (err) {
    if (err instanceof KraError) throw err;
    if ((err as Error).name === "AbortError") throw new KraError("DigiTax did not answer in time. Try again.", "KRA_TIMEOUT", HTTP_GATEWAY_TIMEOUT);
    throw new KraError("Could not reach DigiTax. Try again shortly.", "KRA_UNREACHABLE");
  } finally {
    clearTimeout(timer);
  }
}

export const accepted = (r: DigitaxReply) => r.status >= 200 && r.status < 300;

export function digitaxMessage(r: DigitaxReply, fallback: string): string {
  const msg = String(r.body?.message || "").trim();
  return msg ? `DigiTax: ${msg}` : fallback;
}

/** The id DigiTax already has for an invoice number sent before. */
export function existingSaleId(r: DigitaxReply): string | null {
  return ((r.body?.metadata as { existing_sale_id?: string } | undefined)?.existing_sale_id) ?? null;
}

// DigiTax refuses a sale of more goods than it holds. Its message: "not enough stock for item".
export const isShortOfStock = (r: DigitaxReply) => r.status === 412 && String(r.body?.message ?? "").includes("not enough stock");

// ── Sales ──────────────────────────────────────────────────────────────────────────────────────

/** One product on the sale, as DigiTax signed it: kept on the receipt so a refund can repeat it. */
export type DigitaxItem = {
  /** Every sale line this covers; DigiTax takes a product once per sale. */
  lineIds: string[];
  barCode: string;
  /** The product whose stock DigiTax holds; null for delivery and typed-in lines. */
  productId: string | null;
  name: string;
  taxType: string;
  classCode: string;
  price: number;
  qty: number;
  net: number;
};

/** The amounts DigiTax wants for a quantity at a price that comes to `net` after discounts. */
export function lineAmounts(price: number, qty: number, net: number, taxType: string) {
  // The total must be exactly quantity x price, and may not be under what was paid: where rounding
  // leaves it short, the price goes up a cent at a time and the discount takes the difference.
  let unit = round2(price);
  while (round2(unit * qty) < net) unit = round2(unit + 0.01);
  const total = round2(unit * qty);
  const discount = round2(total - net);
  const taxable = round2(net / (1 + TAX_RATES[taxType] / PERCENT));
  return {
    quantity: qty,
    unit_price: unit,
    total_amount: total,
    discount_rate: total > 0 ? Math.round((discount / total) * RATE_STEPS) / RATE_STEPS : 0,
    discount_amount: discount,
    taxable_amount: taxable,
    tax_amount: round2(net - taxable),
  };
}

/** The shop's class code, unless it is the general one and the goods are exempt or zero-rated. */
export function classCodeFor(taxType: string, shopCode: string, service: boolean): string {
  if (service) return CLASS_SERVICE;
  return shopCode === CLASS_GOODS ? CLASS_BY_TAX_TYPE[taxType] ?? shopCode : shopCode;
}

/** The sale's lines, the same product on several lines joined into one. `totals` is what each line came to. */
export function saleItems(rows: SaleRow[], totals: number[], productIds: Map<string, string | null>, shopCode: string): DigitaxItem[] {
  const items = new Map<string, DigitaxItem & { supply: number }>();
  rows.forEach((r, i) => {
    const productId = productIds.get(r.lineId) ?? null;
    const barCode = productId ?? (r.service ? "delivery" : `line-${r.lineId}`);
    const before = items.get(barCode);
    const qty = round3((before?.qty ?? 0) + r.qty);
    const supply = (before?.supply ?? 0) + r.supply;
    items.set(barCode, {
      lineIds: [...(before?.lineIds ?? []), r.lineId],
      barCode,
      productId,
      name: r.name.slice(0, NAME_MAX),
      taxType: r.taxType,
      classCode: classCodeFor(r.taxType, shopCode, r.service),
      supply,
      price: round2(supply / qty),
      qty,
      // The last line takes up the rounding, which could leave a free one a cent below nothing.
      net: Math.max(0, round2((before?.net ?? 0) + totals[i])),
    });
  });
  return [...items.values()].map(({ supply: _, ...item }) => item);
}

/** A date DigiTax takes: the Kenyan day, but never past today in UTC (it refuses those). */
export function digitaxDate(iso: string, now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const today = now.toISOString().slice(0, 10);
  return day > today ? today : day;
}

export function saleBody(id: string, timestamp: string, paymentMethod: string, items: DigitaxItem[]) {
  return {
    sale_date: digitaxDate(timestamp),
    trader_invoice_number: id,
    payment_type_code: PAYMENT_TYPES[paymentMethod] || "07",
    invoice_status_code: INVOICE_APPROVED,
    items: items.map((it) => ({
      item_name: it.name,
      item_class_code: it.classCode,
      item_bar_code: it.barCode,
      item_tax_type_code: it.taxType,
      ...lineAmounts(it.price, it.qty, it.net, it.taxType),
      is_stockable: it.productId !== null,
    })),
  };
}

// ── Refunds ────────────────────────────────────────────────────────────────────────────────────

/** The refund's lines as DigiTax items, at the signed sale's price and VAT type. */
export function refundItems(lines: CreditNoteLine[], sold: DigitaxItem[]): DigitaxItem[] | { error: string } {
  const items = new Map<string, DigitaxItem>();
  for (const l of lines) {
    const it = sold.find((s) => l.transaction_item_id !== null && s.lineIds.includes(l.transaction_item_id));
    if (!it) return { error: `"${l.name}" is not on the sale KRA signed, so it can't be credited.` };
    const before = items.get(it.barCode);
    items.set(it.barCode, {
      ...it,
      // In pieces, as the sale was sent (1 tray of 30 = 30).
      qty: round3((before?.qty ?? 0) + linePieces(Number(l.quantity), Number(l.pack_size) || 1)),
      net: round2((before?.net ?? 0) + Number(l.line_total)),
    });
  }
  return [...items.values()];
}

export function refundBody(id: string, saleId: string, timestamp: string, items: DigitaxItem[]) {
  return {
    trader_invoice_number: id,
    sale_id: saleId,
    return_date: digitaxDate(timestamp),
    credit_note_reason: REFUND_REASON,
    items: items.map((it) => ({ item_bar_code: it.barCode, ...lineAmounts(it.price, it.qty, it.net, it.taxType) })),
  };
}

// ── What comes back ────────────────────────────────────────────────────────────────────────────

/** DigiTax's "14/12/2026", "10:55:56 AM" (UTC) as Kenyan time, "14/12/2026 13:55:56". */
export function signedAt(date: string, time: string): string {
  const [d, m, y] = date.split("/").map(Number);
  const [clock, half] = time.split(" ");
  const [h, min, s] = clock.split(":").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d, (h % 12) + (half === "PM" ? 12 : 0), min, s));
  if (Number.isNaN(at.getTime())) return `${date} ${time}`.trim();
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).format(at).replace(",", "");
}

/** Which KRA system signed it, from the verify link. */
export const signedOn = (etimsUrl: string): Env => (etimsUrl.includes("etims-sbx.") ? "sandbox" : "production");

/** The signature fields a receipt or credit note keeps, from a COMPLETED DigiTax sale. */
export function digitaxSignature(sale: Record<string, unknown>, pin: string, branch: string) {
  const url = String(sale.etims_url ?? "");
  // The link carries the PIN KRA signed under (DigiTax's test system signs under its own).
  const data = url.match(VERIFY_DATA)?.[1] ?? "";
  return {
    invoice_no: Number(sale.invoice_number),
    kra_pin: data.slice(0, PIN_LENGTH) || pin,
    branch_id: data.slice(PIN_LENGTH, PIN_LENGTH + BRANCH_LENGTH) || branch,
    sdc_id: String(sale.serial_number ?? ""),
    mrc_no: null,
    rcpt_no: Number(sale.receipt_number),
    tot_rcpt_no: null,
    internal_data: String(sale.internal_data ?? ""),
    rcpt_signature: String(sale.receipt_signature ?? ""),
    signed_at_kra: signedAt(String(sale.date ?? ""), String(sale.time ?? "")),
    qr_url: url,
  };
}

// ── Stock ──────────────────────────────────────────────────────────────────────────────────────

export type StockTarget = {
  name: string;
  unit: string | null;
  price: number | string;
  vat_type: string;
  target: number | string;
  busy: boolean;
  move_in: string;
  move_out: string;
};

export function itemBody(productId: string, t: StockTarget, shopCode: string, stock: number) {
  return {
    item_class_code: classCodeFor(t.vat_type, shopCode, false),
    item_type_code: ITEM_TYPE_PRODUCT,
    item_name: t.name.slice(0, NAME_MAX),
    origin_nation_code: "KE",
    package_unit_code: "NT",
    quantity_unit_code: qtyUnit(t.unit),
    tax_type_code: t.vat_type,
    // DigiTax refuses a product with no price; each sale sends its own price anyway.
    default_unit_price: round2(Number(t.price)) || NO_PRICE,
    stock_quantity: stock,
    item_bar_code: productId,
  };
}

/** The one movement that takes DigiTax's stock to the shop's, or null when they agree. */
export function stockMove(itemId: string, held: number, wanted: number, t: StockTarget) {
  const diff = round3(wanted - held);
  if (diff === 0) return null;
  return {
    item_id: itemId,
    quantity: Math.abs(diff),
    action: diff > 0 ? "ADD" : "DEDUCT",
    movement_type: diff > 0 ? t.move_in : t.move_out,
  };
}
