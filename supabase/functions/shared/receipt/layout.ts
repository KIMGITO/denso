/**
 * The single receipt layout. The printer, the PDF (on the device and the one the server emails),
 * the on-screen preview and the WhatsApp/email text are all drawn from these lines, so every copy
 * matches the paper.
 */
import type { BusinessReceiptSettings, ReceiptContent, PaperWidth } from "./types.ts";
import { formatQty, moneyNumber, needsPaymentCode, roundMoney, shortId, toPrinterText } from "./format.ts";

export type Align = "left" | "center" | "right";

export type ReceiptLine =
  | { t: "text"; text: string; align: Align; bold?: boolean; big?: boolean }
  | { t: "rule"; ch: "-" | "=" }
  | { t: "blank" }
  | { t: "qr"; data: string; caption?: string }
  | { t: "barcode"; data: string };

/** ESC/POS font A is 12 dots wide, font B 9; double-size print takes two places. */
const FONT_A_DOTS = 12;
const FONT_B_DOTS = 9;
const DOUBLE = 2;
/** Dots across the head at 203 dpi: 48 mm print on 58 mm paper, 72 mm (or 64 mm) on 80 mm. */
const HEAD_58 = 384;
const HEAD_80 = 576;
const HEAD_80_NARROW = 512;

/**
 * What the printer does for a paper width and characters per line: the font that gives that many
 * characters, and how many dots its head prints across (the width QR images are drawn at).
 */
export interface PrinterProfile {
  columns: number;
  dots: number;
  font: "A" | "B";
}

/** Each choice a shop can make, by paper. The first is the standard one. */
export const PRINTER_PROFILES: Readonly<Record<PaperWidth, readonly PrinterProfile[]>> = {
  // 384 dots: 32 in font A, 42 in font B.
  "58mm": [
    { columns: HEAD_58 / FONT_A_DOTS, dots: HEAD_58, font: "A" },
    { columns: Math.floor(HEAD_58 / FONT_B_DOTS), dots: HEAD_58, font: "B" },
  ],
  // 576 dots: 48 in font A, 64 in font B. Older or Epson-style 80mm heads are 512 dots: 42 in font A.
  "80mm": [
    { columns: HEAD_80 / FONT_A_DOTS, dots: HEAD_80, font: "A" },
    { columns: Math.floor(HEAD_80_NARROW / FONT_A_DOTS), dots: HEAD_80_NARROW, font: "A" },
    { columns: HEAD_80 / FONT_B_DOTS, dots: HEAD_80, font: "B" },
  ],
};

/** The printer setup for these settings; an unknown characters-per-line gets the standard one. */
export function printerProfile(settings: Pick<BusinessReceiptSettings, "paperWidth" | "charsPerLine">): PrinterProfile {
  const options = PRINTER_PROFILES[settings.paperWidth] ?? PRINTER_PROFILES["58mm"];
  return options.find((p) => p.columns === settings.charsPerLine) ?? options[0];
}

/** Characters per line in the printer's font. */
export function columnsFor(settings: Pick<BusinessReceiptSettings, "paperWidth" | "charsPerLine">): number {
  return printerProfile(settings).columns;
}

/** Printable dots across the head at 203 dpi. */
export function dotsFor(settings: Pick<BusinessReceiptSettings, "paperWidth" | "charsPerLine">): number {
  return printerProfile(settings).dots;
}

export const formatMoney = moneyNumber;
export { formatQty };

// Leading spaces of a paragraph: matches "  " in "  12 x 50", nothing in "Sugar".
// https://regex101.com/?regex=%5E%20*&testString=%20%2012%20x%2050
const LEADING_SPACES = /^ */;
// Any run of spaces or line breaks between words: matches " " in "Maize flour".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Maize%20flour
const BETWEEN_WORDS = /\s+/;
// A carriage return: matches the "\r" of a Windows line break, nothing in "a\nb".
// https://regex101.com/?regex=%5Cr&flags=g&testString=a%0D%0Ab
const CARRIAGE_RETURN = /\r/g;

/** Splits a word longer than the line into line-long pieces and the rest. */
function chop(word: string, width: number): { pieces: string[]; rest: string } {
  const count = Math.floor((word.length - 1) / width);
  const pieces = Array.from({ length: count }, (_, i) => word.slice(i * width, (i + 1) * width));
  return { pieces, rest: word.slice(count * width) };
}

interface WrapState {
  out: readonly string[];
  line: string;
}

/** Adds one word that fits on a line to the wrap so far. */
function placeWord(state: WrapState, word: string, width: number): WrapState {
  if (!state.line.trim()) return { out: state.out, line: state.line.length + word.length <= width ? state.line + word : word };
  if (state.line.length + 1 + word.length <= width) return { out: state.out, line: `${state.line} ${word}` };
  return { out: [...state.out, state.line], line: word };
}

/** Adds one word, first cutting it into line-long pieces when it is longer than a line. */
function addWord(state: WrapState, word: string, width: number): WrapState {
  if (word.length <= width) return placeWord(state, word, width);
  const { pieces, rest } = chop(word, width);
  const out = [...state.out, ...(state.line.trim() ? [state.line] : []), ...pieces];
  return placeWord({ out, line: "" }, rest, width);
}

/** Word-wraps one paragraph to width; its leading spaces (item detail indent) stay on line one. */
function wrapParagraph(paragraph: string, width: number): string[] {
  const indent = (paragraph.match(LEADING_SPACES)?.[0] ?? "").slice(0, Math.max(0, width - 1));
  const words = paragraph.split(BETWEEN_WORDS).filter(Boolean);
  const state = words.reduce<WrapState>((acc, word) => addWord(acc, word, width), { out: [], line: indent });
  return [...state.out, state.line];
}

/** Word-wraps to width, breaking words that are longer than a line. */
export function wrap(text: string, width: number): string[] {
  return String(text).replace(CARRIAGE_RETURN, "").split("\n").flatMap((p) => wrapParagraph(p, width));
}

/** Left and right text on one line, or right moved to its own line when both do not fit. */
export function pair(left: string, right: string, width: number): string[] {
  if (left.length + 1 + right.length <= width) {
    return [left + " ".repeat(width - left.length - right.length) + right];
  }
  return [...wrap(left, width), ...wrap(right, width).map((r) => " ".repeat(Math.max(0, width - r.length)) + r)];
}

// Anything but a letter or digit: matches "-" in "AB-CD", nothing in "ABCD".
// https://regex101.com/?regex=%5B%5EA-Za-z0-9%5D&flags=g&testString=AB-CD
const NOT_ALNUM = /[^A-Za-z0-9]/g;
// Up to four characters at a time: "ABCDEFGHIJ" gives "ABCD", "EFGH", "IJ".
// https://regex101.com/?regex=.%7B1%2C4%7D&flags=g&testString=ABCDEFGHIJ
const FOURS = /.{1,4}/g;

/** Splits a long code into groups of four for readability: ABCD-EFGH-IJKL. */
function grouped(code: string): string {
  return code.replace(NOT_ALNUM, "").match(FOURS)?.join("-") || code;
}

// Units that need not be printed after the quantity: matches "pcs", "Unit"; rejects "kg".
// https://regex101.com/?regex=%5E(unit%7Cunits%7Cpcs%3F%7Cpiece%7Cpieces)%24&flags=i&testString=pcs
const PLAIN_UNIT = /^(unit|units|pcs?|piece|pieces)$/i;

type Style = { bold?: boolean; big?: boolean };

export function buildReceiptLines(content: ReceiptContent, settings: BusinessReceiptSettings): ReceiptLine[] {
  const w = columnsFor(settings);
  const lines: ReceiptLine[] = [];
  const text = (value: string, align: Align = "left", extra: Style = {}) => {
    // Large print is double width, so it holds half as many characters.
    const width = extra.big ? Math.floor(w / DOUBLE) : w;
    wrap(toPrinterText(value), width).forEach((l) => lines.push({ t: "text", text: l, align, ...extra }));
  };
  const row = (left: string, right: string, bold = false) => {
    pair(toPrinterText(left), toPrinterText(right), w).forEach((l) => lines.push({ t: "text", text: l, align: "left", bold }));
  };
  const rule = (ch: "-" | "=" = "-") => lines.push({ t: "rule", ch });
  const cur = settings.currencyFormat || "KSh";

  // Header
  if (settings.businessName) text(settings.businessName.toUpperCase(), "center", { bold: true, big: true });
  if (settings.headerMessage) text(settings.headerMessage, "center");
  if (settings.address) text(settings.address, "center");
  if (settings.phone) text(`Tel: ${settings.phone}`, "center");
  if (settings.email) text(settings.email, "center");
  if (settings.website) text(settings.website, "center");
  if (settings.pinNumber) text(`PIN: ${settings.pinNumber}`, "center");
  if (settings.registrationNumber) text(`Reg No: ${settings.registrationNumber}`, "center");
  rule("=");

  // Refunded: a big stamp before anything else, so nobody takes it for a paid sale.
  const refund = content.refund;
  if (refund && refund.total > 0) {
    text(refund.full ? "REFUNDED" : "PART REFUNDED", "center", { bold: true, big: true });
    rule("=");
  }

  // Sale details
  row("Receipt:", content.receiptNumber, true);
  row("Date:", `${content.transactionDate} ${content.transactionTime}`);
  if (content.cashierName) row("Served by:", content.cashierName);
  if (content.customerName) row("Customer:", content.customerName);
  if (content.customerPhone) row("Phone:", content.customerPhone);
  rule();

  // Items
  row("ITEM", "TOTAL", true);
  rule();
  content.items.forEach((item) => {
    text(item.name, "left", { bold: true });
    const unit = item.unit && !PLAIN_UNIT.test(item.unit) ? ` ${item.unit}` : "";
    row(`  ${formatQty(item.quantity)}${unit} x ${formatMoney(item.unitPrice)}`, formatMoney(item.total));
    if (item.discountPercentage > 0) text(`  Less ${formatQty(item.discountPercentage)}% discount`);
  });
  rule();

  // Totals
  row("Subtotal", formatMoney(content.subtotal));
  // Points paid part of the bill: shown on their own line, apart from ordinary discounts
  // and so is a promotion or referral code.
  const pointsValue = Math.min(content.loyalty?.pointsValue || 0, content.discount);
  const promoValue = Math.min(content.promotion?.discount || 0, Math.max(0, content.discount - pointsValue));
  const otherDiscount = roundMoney(content.discount - pointsValue - promoValue);
  if (otherDiscount > 0) row("Discount", `-${formatMoney(otherDiscount)}`);
  if (promoValue > 0) row(`Code ${content.promotion!.code}`, `-${formatMoney(promoValue)}`);
  if (pointsValue > 0) row(`Paid with ${formatQty(content.loyalty!.pointsUsed)} points`, `-${formatMoney(pointsValue)}`);
  if (content.taxTotal > 0) row(content.taxRate ? `VAT ${formatQty(content.taxRate)}%` : "VAT", formatMoney(content.taxTotal));
  if (content.deliveryFee > 0) row("Delivery", formatMoney(content.deliveryFee));
  else if (content.freeDelivery) row("Delivery", "Free");
  rule("=");
  row("TOTAL", `${cur} ${formatMoney(content.grandTotal)}`, true);
  if (content.amountPaid > 0) row(`Paid (${content.paymentMethod})`, `${cur} ${formatMoney(content.amountPaid)}`);
  if (content.amountPaid > 0 && content.paymentRef) row("Payment code", content.paymentRef);
  // Older M-Pesa / Airtel / bank sales were saved before the code was required (20261217001).
  else if (content.amountPaid > 0 && needsPaymentCode(content.paymentMethodCode)) row("Payment code", "Not recorded");
  // Wallet money the customer had already paid in covers this first.
  if ((content.walletPaid || 0) > 0) row("Paid from wallet", `${cur} ${formatMoney(content.walletPaid!)}`);
  if (content.balanceDue > 0) {
    // A credit sale is a debt, not a payment.
    row("Payment:", "On credit, not paid");
    row("BALANCE DUE", `${cur} ${formatMoney(content.balanceDue)}`, true);
  }
  // Delivery paid straight to the rider: not ours, but the customer must know to pay it.
  if ((content.payRiderOnDelivery || 0) > 0) row("Delivery: pay the rider", `${cur} ${formatMoney(content.payRiderOnDelivery!)}`);
  if (refund && refund.total > 0) {
    rule();
    row("REFUNDED", `-${cur} ${formatMoney(refund.total)}`, true);
    if (refund.numbers.length) text(`Credit note ${refund.numbers.join(", ")}`);
  }
  rule("=");

  // Loyalty points
  const pts = content.loyalty;
  if (pts) {
    text("LOYALTY POINTS", "center", { bold: true });
    if (pts.pointsUsed > 0) row("Points used", `${formatQty(pts.pointsUsed)} (-${formatMoney(pts.pointsValue)})`);
    if (pts.pointsEarned > 0) row("Points earned", `+${formatQty(pts.pointsEarned)}`);
    if (typeof pts.balance === "number") row("Points balance", formatQty(pts.balance), true);
    rule();
  }

  // Footer
  if (content.note) text(`Note: ${content.note}`);
  if (settings.footerMessage) text(settings.footerMessage, "center");
  if (settings.showBarcode) {
    lines.push({ t: "blank" });
    lines.push({ t: "barcode", data: shortId(content.receiptId) });
  }

  // KRA block: only for a sale KRA has actually signed.
  const kra = content.kra;
  if (kra) {
    lines.push({ t: "blank" });
    text(kra.environment === "sandbox" ? "KRA eTIMS (TEST - NOT VALID)" : "KRA eTIMS TAX INVOICE", "center", { bold: true });
    rule();
    row("PIN:", kra.pin);
    row("CU Serial No:", kra.sdcId);
    row("CU Invoice No:", `${kra.sdcId}/${kra.rcptNo}`);
    if (kra.signedAt) row("CU Date:", kra.signedAt);
    text("Internal Data:");
    text(grouped(kra.internalData));
    text("Receipt Signature:");
    text(grouped(kra.signature));
    lines.push({ t: "qr", data: kra.qrUrl, caption: "Scan to verify with KRA" });
  }

  if (content.extraQr) {
    lines.push({ t: "blank" });
    lines.push({ t: "qr", data: content.extraQr.url, caption: toPrinterText(content.extraQr.caption) });
  }

  // The returns policy and the thank-you line always close the receipt.
  if (settings.returnPolicy || settings.thankYouMessage) lines.push({ t: "blank" });
  if (settings.returnPolicy) text(settings.returnPolicy, "center");
  if (settings.thankYouMessage) text(settings.thankYouMessage, "center", { bold: true });
  return lines;
}

function alignText(value: string, align: Align, width: number): string {
  if (align === "left" || value.length >= width) return value;
  const pad = width - value.length;
  return align === "right" ? " ".repeat(pad) + value : " ".repeat(Math.floor(pad / DOUBLE)) + value;
}

// Spaces at the end of a line: matches "   " in "Total   ", nothing in "Total".
// https://regex101.com/?regex=%5Cs%2B%24&testString=Total%20%20%20
const TRAILING_SPACES = /\s+$/;

/** One receipt line as monospaced text lines (codes are only named; their links go after). */
const LINE_AS_TEXT: { [K in ReceiptLine["t"]]: (line: Extract<ReceiptLine, { t: K }>, width: number) => string[] } = {
  text: (line, width) => [alignText(line.text, line.align, width)],
  rule: (line, width) => [line.ch.repeat(width)],
  blank: () => [""],
  barcode: (line, width) => [alignText(`|| ${line.data} ||`, "center", width)],
  qr: (line, width) => (line.caption ? wrap(`(${line.caption} below)`, width).map((l) => alignText(l, "center", width)) : []),
};

function lineAsText(line: ReceiptLine, width: number): string[] {
  return (LINE_AS_TEXT[line.t] as (l: ReceiptLine, w: number) => string[])(line, width);
}

/**
 * The paper receipt as monospaced text. Codes cannot be drawn in text, so their
 * links are returned separately to be sent after the receipt.
 */
export function linesToText(lines: ReceiptLine[], width: number): { body: string; links: Array<{ caption: string; url: string }> } {
  const links = lines.flatMap((l) => (l.t === "qr" ? [{ caption: l.caption || "Link", url: l.data }] : []));
  const body = lines.flatMap((l) => lineAsText(l, width)).map((l) => l.replace(TRAILING_SPACES, "")).join("\n");
  return { body, links };
}

/** Re-lays the receipt at a narrower width (phone chat bubbles fit about 32 monospaced characters). */
export function buildReceiptText(content: ReceiptContent, settings: BusinessReceiptSettings, maxWidth?: number) {
  const width = Math.min(columnsFor(settings), maxWidth || Number.MAX_SAFE_INTEGER);
  const lines = buildReceiptLines(content, { ...settings, ...narrowTo(settings, width) });
  return { ...linesToText(lines, width), width };
}

/**
 * Settings that lay the receipt out at `width` characters (chat bubbles), whatever the paper:
 * a width no printer profile has is laid out directly at that width.
 */
export function narrowTo(settings: Pick<BusinessReceiptSettings, "paperWidth" | "charsPerLine">, width: number): Pick<BusinessReceiptSettings, "paperWidth" | "charsPerLine"> {
  if (columnsFor(settings) === width) return { paperWidth: settings.paperWidth, charsPerLine: settings.charsPerLine };
  const match = (Object.keys(PRINTER_PROFILES) as PaperWidth[]).find((paper) => PRINTER_PROFILES[paper].some((p) => p.columns === width));
  return match ? { paperWidth: match, charsPerLine: width } : { paperWidth: settings.paperWidth, charsPerLine: settings.charsPerLine };
}

/**
 * Splits off the closing lines (returns policy, thank-you) so chat apps can show them with their
 * own italic/bold formatting, which a monospaced block cannot carry.
 */
export function splitStyledTail(lines: ReceiptLine[], settings: Pick<BusinessReceiptSettings, "returnPolicy" | "thankYouMessage">): { main: ReceiptLine[]; tail: Array<{ text: string; italic: boolean; bold: boolean }> } {
  const tail = [
    settings.returnPolicy ? { text: toPrinterText(settings.returnPolicy).replace(BETWEEN_WORDS_ALL, " ").trim(), italic: true, bold: false } : null,
    settings.thankYouMessage ? { text: toPrinterText(settings.thankYouMessage).replace(BETWEEN_WORDS_ALL, " ").trim(), italic: false, bold: true } : null,
  ].filter((t): t is { text: string; italic: boolean; bold: boolean } => !!t);
  // The closing block is the last blank line and everything after it, when there is one.
  if (!tail.length) return { main: lines, tail };
  const lastBlank = lines.map((l) => l.t).lastIndexOf("blank");
  const main = lastBlank >= 0 ? lines.slice(0, lastBlank) : lines;
  return { main, tail };
}

// Every run of spaces or line breaks: matches "\n" in "Returns\nwithin".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Returns%0Awithin
const BETWEEN_WORDS_ALL = /\s+/g;
