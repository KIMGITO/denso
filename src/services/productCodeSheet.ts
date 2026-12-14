// src/services/productCodeSheet.ts
// The list of product names and codes as a picture or PDF: each product with the short code a
// person writes on paper, a QR code for phone cameras and a bar code for scanners.
import QRCode from 'qrcode';
import { saveToDevice } from '../core/native/FileService';
import { shortCode, type Coded } from '../utils/productCode';
import { titleCase } from '../utils/stringUtils';
import { code128Modules } from './receipt/code128';

/** Products on one picture or page. */
export const CODES_PER_PAGE = 30;

const W = 1240;
const H = 1754; // A4 at 150 dots an inch
const PAD = 50;
const TOP = 150;
const COLS = 2;
const ROW = (H - TOP - PAD) / (CODES_PER_PAGE / COLS);
const COL = (W - PAD * 2) / COLS;
const font = (size: number, weight = 500) => `${weight} ${size}px Poppins, "Segoe UI", Roboto, Arial, sans-serif`;

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

async function drawPage(products: readonly Coded[], title: string, pageLabel: string): Promise<HTMLCanvasElement> {
  const rows = Math.ceil(products.length / COLS);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Math.round(TOP + rows * ROW + PAD);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not make the picture.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, canvas.height);
  ctx.fillStyle = '#0f172a';
  ctx.font = font(38, 700);
  ctx.fillText(fit(ctx, title, W - PAD * 2 - 180), PAD, 70);
  ctx.font = font(22);
  ctx.fillStyle = '#475569';
  ctx.fillText('Write the quantity after the code: FISH-1230.5 is half, FISH-12310 is 10.', PAD, 112);
  if (pageLabel) {
    ctx.textAlign = 'right';
    ctx.fillText(pageLabel, W - PAD, 70);
    ctx.textAlign = 'left';
  }

  const qrs = await Promise.all(products.map(async (p) => {
    const qr = document.createElement('canvas');
    await QRCode.toCanvas(qr, shortCode(p.sku), { margin: 0, width: 80, errorCorrectionLevel: 'M' });
    return qr;
  }));
  products.forEach((p, i) => {
    const x = PAD + (i % COLS) * COL;
    const y = TOP + Math.floor(i / COLS) * ROW;
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(x, y, COL, ROW);
    ctx.drawImage(qrs[i], x + 12, y + (ROW - 80) / 2, 80, 80);
    const code = shortCode(p.sku);
    const bars = code128Modules(code);
    const unit = bars.length * 2 <= 260 ? 2 : 1;
    const barsWidth = bars.length * unit;
    ctx.fillStyle = '#0f172a';
    bars.forEach((on, k) => { if (on) ctx.fillRect(x + COL - 16 - barsWidth + k * unit, y + 24, unit, ROW - 48); });
    const textWidth = COL - 108 - barsWidth - 40;
    // Long names get smaller letters before they are cut.
    const name = titleCase(p.name);
    const size = [23, 21, 19, 17].find((px) => { ctx.font = font(px, 600); return ctx.measureText(name).width <= textWidth; }) ?? 17;
    ctx.font = font(size, 600);
    ctx.fillText(fit(ctx, name, textWidth), x + 108, y + ROW / 2 - 8);
    ctx.font = '700 27px "JetBrains Mono", Consolas, "Courier New", monospace';
    ctx.fillText(fit(ctx, code, textWidth), x + 108, y + ROW / 2 + 28);
  });
  return canvas;
}

const pagesOf = (products: readonly Coded[]) =>
  Array.from({ length: Math.ceil(products.length / CODES_PER_PAGE) }, (_, i) => products.slice(i * CODES_PER_PAGE, (i + 1) * CODES_PER_PAGE));

const fileBase = (title: string) => title.replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-') || 'Product-codes';

/** Saves one page as a picture; the Saved sheet then offers WhatsApp, Share and Open. */
export async function saveCodesPicture(products: readonly Coded[], title: string, page: number): Promise<void> {
  const pages = pagesOf(products);
  const many = pages.length > 1;
  const canvas = await drawPage(pages[page] ?? [], title, many ? `${page + 1} of ${pages.length}` : '');
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png'));
  await saveToDevice(blob, `${fileBase(title)}${many ? `-${page + 1}` : ''}.png`);
}

/** Saves every page in one PDF, for printing. */
export async function saveCodesPdf(products: readonly Coded[], title: string): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'px', format: [W, H], hotfixes: ['px_scaling'], compress: true });
  const pages = pagesOf(products);
  // One page at a time: many large canvases at once can run a phone out of memory.
  for (const [i, items] of pages.entries()) {
    // eslint-disable-next-line no-await-in-loop
    const canvas = await drawPage(items, title, pages.length > 1 ? `${i + 1} of ${pages.length}` : '');
    if (i) pdf.addPage([W, H]);
    pdf.addImage(canvas, 'PNG', 0, 0, W, canvas.height);
  }
  await saveToDevice(pdf.output('blob'), `${fileBase(title)}.pdf`);
}
