// Receipt PDF drawn from the same lines as the paper receipt, at the paper roll's width. Used on
// the device (Save PDF, share) and by the email server (the attached receipt), so both are the
// receipt the printer gives. Black on white like thermal paper.
//
// jsPDF and the QR maker are handed in: the app and Deno load them from different places.
import type { ReceiptLine } from "./layout.ts";
import { columnsFor } from "./layout.ts";
import { code128Modules } from "./code128.ts";
import type { BusinessReceiptSettings } from "./types.ts";

/** The parts of a jsPDF document this file draws with. */
export interface PdfDoc {
  setFont(name: string, style: string): unknown;
  setFontSize(size: number): unknown;
  setTextColor(r: number, g: number, b: number): unknown;
  setFillColor(r: number, g: number, b: number): unknown;
  setProperties(props: { title?: string; author?: string; creator?: string }): unknown;
  text(text: string, x: number, y: number, options?: { align?: "left" | "center" | "right" }): unknown;
  rect(x: number, y: number, w: number, h: number, style?: string): unknown;
}

export type PdfMaker<D extends PdfDoc> = (options: { orientation: "portrait"; unit: "mm"; format: [number, number] }) => D;

/** The QR maker's matrix (qrcode's QRCode.create). */
export type QrMatrix = (data: string, options: { errorCorrectionLevel: "M" }) => { modules: { size: number; get(row: number, col: number): boolean | number } };

const MM_PER_INCH = 25.4;
const PT_PER_INCH = 72;
const PT_TO_MM = MM_PER_INCH / PT_PER_INCH;
// Courier glyphs are 0.6 em wide.
const COURIER_WIDTH = 0.6;
const LINE_SPACING = 1.35;
const BASELINE = 0.78;
const DOUBLE = 2;
const TOP_MM = 6;
const BOTTOM_MM = 8;
const MIN_PAGE_MM = 60;
const QR_SHARE = 0.6;
const QR_MAX_MM = 38;
const QR_QUIET_MODULES = 2;
const CODE_GAP_MM = 2;
const BAR_HEIGHT_MM = 10;
const BAR_MAX_MODULE_MM = 0.35;
const BAR_SHARE = 0.9;
/** QR squares are drawn a hair larger than their cell, so neighbours meet without white seams. */
const CELL_OVERLAP = 1.04;

/** Paper and print widths in mm: 48 mm prints on a 58 mm roll, 72 mm on an 80 mm roll. */
const ROLL_58 = 58;
const PRINT_58 = 48;
const ROLL_80 = 80;
const PRINT_80 = 72;
const PAPER_MM = { "58mm": { page: ROLL_58, printable: PRINT_58 }, "80mm": { page: ROLL_80, printable: PRINT_80 } } as const;

interface Metrics {
  page: number;
  margin: number;
  printable: number;
  cols: number;
  fontPt: number;
  lineMm: number;
  qrMm: number;
}

function metrics(settings: BusinessReceiptSettings): Metrics {
  const { page, printable } = PAPER_MM[settings.paperWidth] ?? PAPER_MM["58mm"];
  const cols = columnsFor(settings);
  const fontPt = printable / cols / COURIER_WIDTH / PT_TO_MM;
  return {
    page,
    margin: (page - printable) / DOUBLE,
    printable,
    cols,
    fontPt,
    lineMm: fontPt * LINE_SPACING * PT_TO_MM,
    qrMm: Math.min(printable * QR_SHARE, QR_MAX_MM),
  };
}

const HEIGHTS: { [K in ReceiptLine["t"]]: (line: Extract<ReceiptLine, { t: K }>, m: Metrics) => number } = {
  text: (line, m) => (line.big ? m.lineMm * DOUBLE : m.lineMm),
  qr: (line, m) => m.qrMm + CODE_GAP_MM + (line.caption ? m.lineMm : 0),
  barcode: (_line, m) => BAR_HEIGHT_MM + m.lineMm + CODE_GAP_MM,
  rule: (_line, m) => m.lineMm,
  blank: (_line, m) => m.lineMm,
};

const heightOf = (line: ReceiptLine, m: Metrics): number => (HEIGHTS[line.t] as (l: ReceiptLine, m: Metrics) => number)(line, m);

/** The receipt as a PDF document, one page as long as the receipt. */
export function buildReceiptPdf<D extends PdfDoc>(lines: ReceiptLine[], settings: BusinessReceiptSettings, makePdf: PdfMaker<D>, qr: QrMatrix): D {
  const m = metrics(settings);
  const height = TOP_MM + lines.reduce((sum, l) => sum + heightOf(l, m), 0) + BOTTOM_MM;
  const doc = makePdf({ orientation: "portrait", unit: "mm", format: [m.page, Math.max(height, MIN_PAGE_MM)] });
  if (settings.businessName) doc.setProperties({ title: "Receipt", author: settings.businessName, creator: settings.businessName });
  doc.setTextColor(0, 0, 0);
  doc.setFillColor(0, 0, 0);
  const center = m.page / DOUBLE;

  const write = (y: number, text: string, align: "left" | "center" | "right", bold = false, big = false): number => {
    doc.setFont("courier", bold ? "bold" : "normal");
    doc.setFontSize(big ? m.fontPt * DOUBLE : m.fontPt);
    const h = big ? m.lineMm * DOUBLE : m.lineMm;
    const x = { left: m.margin, right: m.page - m.margin, center }[align];
    // Leading spaces matter in a monospaced layout, so left text is drawn as-is.
    doc.text(text, x, y + h * BASELINE, { align });
    return y + h;
  };

  const drawQr = (y: number, data: string): void => {
    const { modules } = qr(data, { errorCorrectionLevel: "M" });
    const cells = modules.size + QR_QUIET_MODULES * DOUBLE;
    const cell = m.qrMm / cells;
    const left = center - m.qrMm / DOUBLE + QR_QUIET_MODULES * cell;
    const top = y + 1 + QR_QUIET_MODULES * cell;
    Array.from({ length: modules.size }, (_, row) => row).forEach((row) =>
      Array.from({ length: modules.size }, (_, col) => col)
        .filter((col) => modules.get(row, col))
        .forEach((col) => doc.rect(left + col * cell, top + row * cell, cell * CELL_OVERLAP, cell * CELL_OVERLAP, "F")),
    );
  };

  const drawBarcode = (y: number, data: string): void => {
    const modules = code128Modules(data);
    const moduleMm = Math.min(BAR_MAX_MODULE_MM, (m.printable * BAR_SHARE) / modules.length);
    const start = center - (modules.length * moduleMm) / DOUBLE;
    modules.forEach((bar, i) => {
      if (bar) doc.rect(start + i * moduleMm, y + 1, moduleMm, BAR_HEIGHT_MM, "F");
    });
  };

  const DRAW: { [K in ReceiptLine["t"]]: (line: Extract<ReceiptLine, { t: K }>, y: number) => number } = {
    text: (line, y) => write(y, line.text, line.align, line.bold, line.big),
    rule: (line, y) => write(y, line.ch.repeat(m.cols), "left"),
    blank: (_line, y) => y + m.lineMm,
    qr: (line, y) => {
      drawQr(y, line.data);
      const below = y + m.qrMm + CODE_GAP_MM;
      return line.caption ? write(below, line.caption, "center") : below;
    },
    barcode: (line, y) => {
      drawBarcode(y, line.data);
      return write(y + BAR_HEIGHT_MM + CODE_GAP_MM, line.data, "center");
    },
  };

  lines.reduce((y, line) => (DRAW[line.t] as (l: ReceiptLine, y: number) => number)(line, y), TOP_MM);
  return doc;
}
