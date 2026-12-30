// src/services/productStickers.ts
// Product stickers on A4: the person picks products and how many stickers of each, and gets a PDF
// with the stickers in a grid and thin cut lines, to print on plain paper and cut with scissors.
// Label printers: one sticker per page at the label's own size, bar code 50 x 25 mm or QR 25 x 25 mm.
// Each sticker carries the product name, its code, and a QR code and/or bar code for the till
// scanner (both hold the code exactly as showCode gives it). Drawn as shapes, not a picture, so
// bars stay sharp on any printer.
import QRCode from 'qrcode';
import { saveToDevice } from '../core/native/FileService';
import { formatMoney } from '../utils/money';
import { showCode, type Coded } from '../utils/productCode';
import { titleCase } from '../utils/stringUtils';
import { code128Modules } from './receipt/code128';

export type StickerSize = 'small' | 'medium' | 'large' | 'label_bar' | 'label_qr';
/** A label-printer roll: one sticker per page, its own size and mark. */
export const isLabel = (size: StickerSize): size is 'label_bar' | 'label_qr' => size === 'label_bar' || size === 'label_qr';
export type StickerMarks = 'both' | 'qr' | 'bar';

interface SizeSpec {
  cols: number;
  rows: number;
  /** Letter sizes in points. */
  namePt: number;
  codePt: number;
}

/* eslint-disable ts-patterns/no-magic-numbers -- the layout table: sizes in mm and points, each named by its key */
/** Stickers on one A4 page, and their letter sizes. Small 48 x 28 mm, medium 65 x 35, large 97 x 56. */
export const STICKER_SIZES: Record<StickerSize, SizeSpec> = {
  small: { cols: 4, rows: 10, namePt: 7, codePt: 7.5 },
  medium: { cols: 3, rows: 8, namePt: 8.5, codePt: 9 },
  large: { cols: 2, rows: 5, namePt: 12, codePt: 13 },
  label_bar: { cols: 1, rows: 1, namePt: 7.5, codePt: 7.5 },
  label_qr: { cols: 1, rows: 1, namePt: 5, codePt: 5.5 },
};

/** Label sizes in mm and the one mark each carries. */
export const LABELS: Record<'label_bar' | 'label_qr', { w: number; h: number; marks: StickerMarks }> = {
  label_bar: { w: 50, h: 25, marks: 'bar' },
  label_qr: { w: 25, h: 25, marks: 'qr' },
};

export const stickersPerPage = (size: StickerSize): number => STICKER_SIZES[size].cols * STICKER_SIZES[size].rows;

/** Most stickers of one product in one go. */
export const MAX_STICKERS = 999;

export interface StickerProduct extends Coded { price?: number }
export interface StickerOrder { product: StickerProduct; count: number }

// Every length below is in millimetres.
const A4 = { w: 210, h: 297 };
const L = {
  margin: 8, // most home and office printers can't print closer to the edge
  pad: 2, // inside each sticker
  gap: 2, // between the QR code and the text
  baseline: 0.5, // the code's last line sits this far above the sticker's padding
  qrShare: 0.45, // most of the sticker's width a QR code takes when it is the only mark
  qrShareWithBars: 0.4,
  barsShare: 0.36, // of the sticker's height, under a QR code
  barsTallest: 18,
  barsTallestWithQr: 14,
  barsGap: 1,
  quietModules: 10, // empty bar widths each side, so the scanner finds the ends
  widestBar: 0.4,
  thinnestBar: 0.19, // thinner than this and cheap scanners miss bars
  lineHeight: 1.2,
  nameLines: 2,
  cutWidth: 0.15,
  cutDash: [1.5, 1.2],
} as const;
const MM_PER_PT = 0.3528;
const INK: [number, number, number] = [15, 23, 42];
const CUT_INK: [number, number, number] = [190, 198, 210];
/* eslint-enable ts-patterns/no-magic-numbers */
/** Padding and quiet zones are on both sides. */
const SIDES = 2;

/** Every sticker in print order, split into pages. A count below 1 prints nothing. */
export function stickerPages(orders: readonly StickerOrder[], size: StickerSize): StickerProduct[][] {
  const all = orders.flatMap((o) => {
    const n = Math.min(MAX_STICKERS, Math.max(0, Math.floor(o.count || 0)));
    return o.product.sku ? Array.from({ length: n }, () => o.product) : [];
  });
  const per = stickersPerPage(size);
  return Array.from({ length: Math.ceil(all.length / per) }, (_, i) => all.slice(i * per, (i + 1) * per));
}

/** Runs of `true` as [start, length]: [F,T,T,F,T] = [[1,2],[4,1]]. One rectangle per run, no hairline gaps. */
export const runsOf = (cells: readonly boolean[]): Array<[number, number]> =>
  cells.reduce<Array<[number, number]>>((runs, on, i) => {
    if (!on) return runs;
    const last = runs[runs.length - 1];
    if (last && last[0] + last[1] === i) last[1] += 1;
    else runs.push([i, 1]);
    return runs;
  }, []);

type Pdf = InstanceType<typeof import('jspdf').jsPDF>;

/** The longest start of `text` that fits `width` on at most `lines` lines, with "…" when cut. */
function fitLines(pdf: Pdf, text: string, width: number, lines: number): string[] {
  const all: string[] = pdf.splitTextToSize(text, width);
  if (all.length <= lines) return all;
  const shorten = (t: string): string => (t.length > 1 && pdf.getTextWidth(`${t}…`) > width ? shorten(t.slice(0, -1)) : t);
  return [...all.slice(0, lines - 1), `${shorten(all[lines - 1]).trimEnd()}…`];
}

function drawQr(pdf: Pdf, code: string, x: number, y: number, side: number): void {
  const { modules } = QRCode.create(code, { errorCorrectionLevel: 'M' });
  const cell = side / modules.size;
  Array.from({ length: modules.size }, (_, r) => {
    const row = Array.from({ length: modules.size }, (__, c) => Boolean(modules.get(r, c)));
    runsOf(row).forEach(([start, len]) => pdf.rect(x + start * cell, y + r * cell, len * cell, cell, 'F'));
    return r;
  });
}

/** The bar code centred in the box; left out when it would be too thin to scan. */
function drawBars(pdf: Pdf, code: string, x: number, y: number, width: number, height: number): void {
  const bars = code128Modules(code);
  const unit = Math.min(L.widestBar, width / (bars.length + L.quietModules * SIDES));
  if (unit < L.thinnestBar || height <= 0) return;
  const left = x + (width - bars.length * unit) / SIDES;
  runsOf(bars).forEach(([start, len]) => pdf.rect(left + start * unit, y, len * unit, height, 'F'));
}

interface Box { x: number; y: number; w: number; h: number }

function drawSticker(pdf: Pdf, p: StickerProduct, cell: Box, spec: SizeSpec, marks: StickerMarks, withPrice: boolean): void {
  const code = showCode(p.sku);
  const nameMm = spec.namePt * MM_PER_PT;
  const lineMm = nameMm * L.lineHeight;
  const codeMm = spec.codePt * MM_PER_PT;
  const inner: Box = { x: cell.x + L.pad, y: cell.y + L.pad, w: cell.w - L.pad * SIDES, h: cell.h - L.pad * SIDES };
  const price = withPrice && p.price != null ? formatMoney(p.price) : '';

  // Name (up to 2 lines) and price from the top of `box`; the code on its bottom line.
  const writeText = (box: Box) => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(spec.namePt);
    const name = fitLines(pdf, titleCase(p.name), box.w, L.nameLines);
    name.forEach((t, i) => pdf.text(t, box.x, box.y + nameMm + i * lineMm));
    if (price) {
      pdf.setFont('helvetica', 'normal');
      pdf.text(fitLines(pdf, price, box.w, 1)[0], box.x, box.y + nameMm + name.length * lineMm);
    }
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(spec.codePt);
    pdf.text(fitLines(pdf, code, box.w, 1)[0], box.x, box.y + box.h - L.baseline);
  };
  const beside = (side: number, h: number): Box => ({ x: inner.x + side + L.gap, y: inner.y, w: inner.w - side - L.gap, h });

  if (marks === 'qr' && cell.w <= cell.h) {
    // A square label: QR code on top, the code under it.
    const side = Math.min(inner.w, inner.h - codeMm - L.barsGap);
    drawQr(pdf, code, inner.x + (inner.w - side) / SIDES, inner.y, side);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(spec.codePt);
    pdf.text(fitLines(pdf, code, inner.w, 1)[0], inner.x + inner.w / SIDES, inner.y + inner.h - L.baseline, { align: 'center' });
    return;
  }

  if (marks === 'qr') {
    const side = Math.min(inner.h, inner.w * L.qrShare);
    drawQr(pdf, code, inner.x, inner.y + (inner.h - side) / SIDES, side);
    writeText(beside(side, inner.h));
    return;
  }

  if (marks === 'bar') {
    const textH = lineMm * L.nameLines + (price ? lineMm : 0);
    const barTop = inner.y + textH + L.barsGap;
    const barH = Math.min(L.barsTallest, inner.y + inner.h - L.baseline - codeMm - L.barsGap - barTop);
    writeText(inner);
    drawBars(pdf, code, inner.x, barTop, inner.w, barH);
    return;
  }

  // Both: QR code with the text beside it on top, the bar code across the full width below.
  const barH = Math.min(L.barsTallestWithQr, inner.h * L.barsShare);
  const topH = inner.h - barH - L.barsGap;
  const side = Math.min(topH, inner.w * L.qrShareWithBars);
  drawQr(pdf, code, inner.x, inner.y, side);
  writeText(beside(side, topH));
  drawBars(pdf, code, inner.x, inner.y + inner.h - barH, inner.w, barH);
}

// Keeps letters, digits, underscores and spaces for the file name, then spaces become dashes.
// Matches the "'" and "&" in "Mama's Shop & Co"; leaves "Shop 2" alone.
// https://regex101.com/?regex=%5B%5E%5Cw+%5D%2B
const NOT_FILE_SAFE = /[^\w ]+/g;
// Runs of spaces: "Mama s  Shop" becomes "Mama-s-Shop". Rejects "Shop".
// https://regex101.com/?regex=%5Cs%2B
const SPACES = /\s+/g;

export interface StickerOptions { size: StickerSize; marks: StickerMarks; withPrice: boolean }

/** The stickers as one PDF of A4 pages. */
export async function stickersPdf(orders: readonly StickerOrder[], opts: StickerOptions): Promise<Blob> {
  const pages = stickerPages(orders, opts.size);
  if (!pages.length) throw new Error('Type how many stickers you need first.');
  const { jsPDF } = await import('jspdf');
  const spec = STICKER_SIZES[opts.size];
  if (isLabel(opts.size)) {
    const label = LABELS[opts.size];
    const orientation = label.w > label.h ? 'landscape' : 'portrait';
    const pdf = new jsPDF({ unit: 'mm', format: [label.w, label.h], orientation, compress: true });
    pages.flat().forEach((p, i) => {
      if (i) pdf.addPage([label.w, label.h], orientation);
      pdf.setFillColor(...INK);
      pdf.setTextColor(...INK);
      drawSticker(pdf, p, { x: 0, y: 0, w: label.w, h: label.h }, spec, label.marks, opts.withPrice);
    });
    return pdf.output('blob');
  }
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const w = (A4.w - L.margin * SIDES) / spec.cols;
  const h = (A4.h - L.margin * SIDES) / spec.rows;

  pages.forEach((items, i) => {
    if (i) pdf.addPage('a4');
    pdf.setFillColor(...INK);
    pdf.setTextColor(...INK);
    items.forEach((p, k) => {
      const cell = { x: L.margin + (k % spec.cols) * w, y: L.margin + Math.floor(k / spec.cols) * h, w, h };
      drawSticker(pdf, p, cell, spec, opts.marks, opts.withPrice);
    });
    // Cut lines from edge to edge of the filled rows, light enough not to spoil the stickers.
    const usedRows = Math.ceil(items.length / spec.cols);
    pdf.setDrawColor(...CUT_INK);
    pdf.setLineWidth(L.cutWidth);
    pdf.setLineDashPattern([...L.cutDash], 0);
    Array.from({ length: spec.cols + 1 }, (_, c) => pdf.line(L.margin + c * w, L.margin, L.margin + c * w, L.margin + usedRows * h));
    Array.from({ length: usedRows + 1 }, (_, r) => pdf.line(L.margin, L.margin + r * h, A4.w - L.margin, L.margin + r * h));
    pdf.setLineDashPattern([], 0);
  });

  return pdf.output('blob');
}

/** Saves the stickers PDF; the Saved sheet then offers Share, Open and Print. */
export async function saveStickersPdf(orders: readonly StickerOrder[], opts: StickerOptions & { fileName: string }): Promise<void> {
  const base = opts.fileName.replace(NOT_FILE_SAFE, '').trim().replace(SPACES, '-') || 'Product-stickers';
  await saveToDevice(await stickersPdf(orders, opts), `${base}.pdf`);
}
