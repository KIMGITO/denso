// What a receipt says, made from a saved sale and the shop's settings. The app (for print, PDF
// and chat) and the email server (for the attached PDF) both use this, so every copy agrees.
import { packLabel } from "../packs.ts";
import type { BusinessReceiptSettings, KraSignature, ReceiptContent, ReceiptItem, ReceiptSale } from "./types.ts";
import { customerName, receiptNumber, roundMoney } from "./format.ts";

export interface ReceiptExtras {
  customerPhone?: string;
  customerEmail?: string;
  kra?: KraSignature;
  /** Points spent on this sale (from the till) */
  pointsUsed?: { points: number; value: number } | null;
  /** The customer's points balance now */
  customerPoints?: number;
  /** Points switched off for the business: the receipt says nothing about points */
  pointsOff?: boolean;
}

/** Points per KSh 1 on a paid sale (delivery excluded). Same as fn_sale_points in the database. */
export const POINTS_PER_KSH = 2;
const PERCENT = 100;
/** VAT rates a whole sale can be at; a mixed basket just says "VAT". */
const STANDARD_VAT = 16;
const FUEL_VAT = 8;
const KNOWN_VAT_RATES: ReadonlySet<number> = new Set([STANDARD_VAT, FUEL_VAT]);

const CREDIT_METHODS: ReadonlySet<string> = new Set(["Credit_Debt", "Credit"]);

/**
 * Points earned on a sale. On a credit sale only the part paid from the customer's wallet
 * earns (it is paid); the rest earns as the debt is paid.
 */
export function pointsEarned(finalTotal: number, deliveryFee = 0, paymentMethod?: string, walletApplied = 0): number {
  const goods = (Number(finalTotal) || 0) - (Number(deliveryFee) || 0);
  if (CREDIT_METHODS.has(paymentMethod ?? "")) {
    return Math.max(0, Math.floor(Math.min(Number(walletApplied) || 0, goods) * POINTS_PER_KSH));
  }
  return Math.max(0, Math.floor(goods * POINTS_PER_KSH));
}

const PAYMENT_LABELS: Readonly<Record<string, string>> = {
  Cash: "Cash",
  "M-Pesa": "M-Pesa",
  "Airtel Money": "Airtel Money",
  Card: "Card",
  Bank: "Bank transfer",
  Credit_Debt: "Credit",
  Credit: "Credit",
};

export function paymentLabel(method: string | undefined): string {
  return PAYMENT_LABELS[method || ""] || method || "Cash";
}

export function isCreditSale(method: string | undefined): boolean {
  return CREDIT_METHODS.has(method ?? "");
}

/**
 * The receipt number: TXN- and the first 8 characters of the sale's id, the same everywhere
 * (Sales Log, search, logs, books memos, rider bills; fn_receipt_number() in the database).
 * It is not counted: the code comes from the sale's id, so a sale made offline already has it.
 * The old prefix and format settings are ignored; search still finds RCT-2026-… on old paper.
 */
export function formatReceiptNo(txId: string): string {
  return receiptNumber(txId);
}

// Anything but a digit: matches "+" and " " in "+254 712", nothing in "254712".
// https://regex101.com/?regex=%5CD&flags=g&testString=%2B254%20712
const NOT_DIGIT = /\D/g;
// A leading 0 of a Kenyan number: matches "0" in "0712345678", nothing in "254712345678".
// https://regex101.com/?regex=%5E0&testString=0712345678
const LEADING_ZERO = /^0/;
// A web address's scheme: matches "https://" in "https://shop.co.ke", nothing in "shop.co.ke".
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F&flags=i&testString=https%3A%2F%2Fshop.co.ke
const WEB_SCHEME = /^https?:\/\//i;

type ExtraQrMaker = (settings: BusinessReceiptSettings, receiptNumber: string, about: string) => ReceiptContent["extraQr"];

const EXTRA_QR_MAKERS: Readonly<Record<string, ExtraQrMaker>> = {
  business_website: (settings) => {
    const site = settings.website.trim().replace(WEB_SCHEME, "");
    return site ? { url: `https://${site}`, caption: "Visit us online" } : undefined;
  },
  whatsapp_chat: (settings, number, about) => {
    const phone = settings.phone.replace(NOT_DIGIT, "").replace(LEADING_ZERO, "254");
    return phone
      ? { url: `https://wa.me/${phone}?text=${encodeURIComponent(`Hello, about ${about} ${number}`.trim())}`, caption: "Chat with us on WhatsApp" }
      : undefined;
  },
  google_review: (settings) =>
    settings.businessName
      ? { url: `https://search.google.com/local/writereview?q=${encodeURIComponent(settings.businessName)}`, caption: "Review us on Google" }
      : undefined,
  custom_url: (settings) => {
    const url = settings.customQrUrl.trim();
    return WEB_SCHEME.test(url) ? { url, caption: "Scan me" } : undefined;
  },
};

/** The extra QR code chosen in the receipt settings. `about` names the paper in the WhatsApp greeting. */
export function extraQr(settings: BusinessReceiptSettings, number: string, about = "receipt"): ReceiptContent["extraQr"] {
  return EXTRA_QR_MAKERS[settings.extraQr]?.(settings, number, about);
}

type DateParts = Record<"day" | "month" | "year" | "hour" | "minute", string>;

/** The sale's date and time on the business's clock (the server runs on UTC). */
function clockParts(date: Date, timeZone?: string): DateParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: keyof DateParts) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: get("day"), month: get("month"), year: get("year"), hour: get("hour"), minute: get("minute") };
}

const DATE_FORMATTERS: Readonly<Record<BusinessReceiptSettings["dateFormat"], (p: DateParts, date: Date, timeZone?: string) => string>> = {
  "DD/MM/YYYY": (p) => `${p.day}/${p.month}/${p.year}`,
  "MM/DD/YYYY": (p) => `${p.month}/${p.day}/${p.year}`,
  "YYYY-MM-DD": (p) => `${p.year}-${p.month}-${p.day}`,
  medium: (_p, date, timeZone) => date.toLocaleDateString("en-KE", { dateStyle: "medium", timeZone }),
};

const NOON = 12;

function formatTime(p: DateParts, format: BusinessReceiptSettings["timeFormat"]): string {
  if (format !== "12h") return `${p.hour}:${p.minute}`;
  const h = Number(p.hour);
  return `${h % NOON || NOON}:${p.minute} ${h >= NOON ? "PM" : "AM"}`;
}

/** Points on the receipt: only for a named customer, and only when there is something to say. */
function loyaltyFor(tx: ReceiptSale, extras: ReceiptExtras): ReceiptContent["loyalty"] {
  if (!tx.customerId || extras.pointsOff) return undefined;
  const pointsUsed = extras.pointsUsed?.points || 0;
  const pointsValue = roundMoney(extras.pointsUsed?.value || 0);
  const earned = pointsEarned(Number(tx.finalTotal) || 0, tx.isDelivery ? Number(tx.deliveryFee) || 0 : 0, tx.paymentMethod, Number(tx.walletApplied) || 0);
  const balance = typeof extras.customerPoints === "number" && Number.isFinite(extras.customerPoints) ? extras.customerPoints : undefined;
  if (!pointsUsed && !earned && balance === undefined) return undefined;
  return { pointsUsed, pointsValue, pointsEarned: earned, balance };
}

/** "Wallet", "Wallet + credit" or the method's name. */
function paidHow(tx: ReceiptSale, credit: boolean, walletPaid: number, owed: number): string {
  if (!credit || walletPaid <= 0) return paymentLabel(tx.paymentMethod);
  return owed === 0 ? "Wallet" : "Wallet + credit";
}

/** Maps a saved sale onto what a receipt shows. Uses only the sale's own figures. */
export function buildReceiptContent(tx: ReceiptSale, settings: BusinessReceiptSettings, extras: ReceiptExtras = {}): ReceiptContent {
  const when = new Date(tx.timestamp || Date.now());
  const number = formatReceiptNo(tx.id);
  const clock = clockParts(when, settings.timeZone);

  const items: ReceiptItem[] = (tx.items || []).map((item) => {
    const unitPrice = Number(item.product?.price) || 0;
    const quantity = Number(item.quantity) || 0;
    const discountPercentage = Number(item.discountPercentage) || 0;
    return {
      id: item.product?.id || "",
      // A pack line reads "Eggs, Tray (30)" and counts trays.
      name: item.pack ? `${item.product?.name || "Item"}, ${packLabel(item.pack)}` : item.product?.name || "Item",
      unit: item.pack ? item.pack.name : item.product?.unit || undefined,
      quantity,
      unitPrice,
      discountPercentage,
      total: roundMoney(unitPrice * quantity * (1 - discountPercentage / PERCENT)),
    };
  });

  const grandTotal = roundMoney(tx.finalTotal);
  const credit = isCreditSale(tx.paymentMethod);
  // A credit sale takes the customer's wallet money first; only the rest is owed.
  const walletPaid = credit ? Math.min(grandTotal, roundMoney(Number(tx.walletApplied) || 0)) : 0;
  const owed = credit ? roundMoney(grandTotal - walletPaid) : 0;
  const tax = roundMoney(tx.tax);
  const subtotalBeforeTax = roundMoney((Number(tx.total) || 0) - (Number(tx.discount) || 0));
  const rate = tax > 0 && subtotalBeforeTax > 0 ? Math.round((tax / subtotalBeforeTax) * PERCENT) : 0;

  return {
    receiptId: tx.id,
    receiptNumber: number,
    transactionDate: DATE_FORMATTERS[settings.dateFormat](clock, when, settings.timeZone),
    transactionTime: formatTime(clock, settings.timeFormat),
    cashierName: tx.staffName || "",
    customerName: customerName(tx.customerName) || undefined,
    customerPhone: extras.customerPhone || undefined,
    customerEmail: extras.customerEmail || undefined,
    paymentMethodCode: tx.paymentMethod,
    paymentMethod: paidHow(tx, credit, walletPaid, owed),
    items,
    subtotal: roundMoney(tx.total),
    discount: roundMoney(tx.discount),
    taxTotal: tax,
    taxRate: KNOWN_VAT_RATES.has(rate) ? rate : 0,
    deliveryFee: tx.isDelivery ? roundMoney(tx.deliveryFee || 0) : 0,
    freeDelivery: !!tx.isDelivery && tx.deliveryMode === "free",
    payRiderOnDelivery: tx.isDelivery && tx.deliveryMode === "rider_collects" ? roundMoney(tx.riderPay || 0) : 0,
    grandTotal,
    amountPaid: credit ? 0 : grandTotal,
    paymentRef: credit ? undefined : tx.paymentRef || undefined,
    walletPaid,
    balanceDue: owed,
    note: tx.note || undefined,
    promotion: tx.promotionCode && (tx.promotionDiscount || 0) > 0
      ? { code: tx.promotionCode, discount: roundMoney(tx.promotionDiscount || 0) }
      : undefined,
    loyalty: loyaltyFor(tx, extras),
    kra: extras.kra,
    extraQr: extraQr(settings, number),
  };
}

/** Refunds made on the sale (its credit notes), as the REFUNDED stamp shows them. */
export function refundStamp(refunds: readonly { number: string; total: number }[], grandTotal: number): ReceiptContent["refund"] {
  const total = roundMoney(refunds.reduce((sum, r) => sum + (Number(r.total) || 0), 0));
  return total > 0 ? { total, numbers: refunds.map((r) => r.number), full: total >= roundMoney(grandTotal) } : undefined;
}
