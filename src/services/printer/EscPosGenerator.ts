// src/services/printer/EscPosGenerator.ts
// Turns receipt lines into ESC/POS bytes for 58mm/80mm thermal printers.
import QRCode from "qrcode";
import { ReceiptLine, Align, wrap } from "../receipt/layout";
import { code128Value } from "../receipt/code128";
import { toPrinterText } from "../../../supabase/functions/shared/receipt/format.ts";

export { toPrinterText };

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const BYTE = 0xff;
const BITS_PER_BYTE = 8;
const HIGH_BIT = 0x80;
const BYTE_SHIFT = 8;

// Command letters, as the ESC/POS manual names them.
const C_INIT = 0x40; // ESC @
const C_CODE_PAGE = 0x74; // ESC t
const C_BOLD = 0x45; // ESC E
const C_SIZE = 0x21; // GS !
const SIZE_DOUBLE = 0x11; // double width and double height
const C_FONT = 0x4d; // ESC M
const C_ALIGN = 0x61; // ESC a
const C_DRAWER = 0x70; // ESC p
const DRAWER_PIN_2 = 0;
const DRAWER_ON_2MS = 25; // 50 ms on
const DRAWER_OFF_2MS = 250; // 500 ms off
const C_FEED = 0x64; // ESC d
const C_CUT = 0x56; // GS V
const CUT_FEED_PARTIAL = 66; // function B: feed to the cutter, then part-cut
const C_RASTER = 0x76; // GS v
const RASTER_ZERO = 0x30; // GS v 0
const C_BAR_HEIGHT = 0x68; // GS h
const C_BAR_WIDTH = 0x77; // GS w
const C_BAR_TEXT = 0x48; // GS H
const BAR_TEXT_BELOW = 2;
const C_BAR_FONT = 0x66; // GS f
const C_BARCODE = 0x6b; // GS k
const BARCODE_128 = 73;
const ALIGN_LEFT = 0;
const ALIGN_CENTER = 1;
const ALIGN_RIGHT = 2;
const ALIGN_CODE: Readonly<Record<Align, number>> = { left: ALIGN_LEFT, center: ALIGN_CENTER, right: ALIGN_RIGHT };

const CMD = {
  init: [ESC, C_INIT],
  codePage437: [ESC, C_CODE_PAGE, 0],
  bold: (on: boolean) => [ESC, C_BOLD, on ? 1 : 0],
  size: (big: boolean) => [GS, C_SIZE, big ? SIZE_DOUBLE : 0],
  /** Font A (12 dots) or font B (9 dots). */
  font: (font: "A" | "B") => [ESC, C_FONT, font === "B" ? 1 : 0],
  align: (a: Align) => [ESC, C_ALIGN, ALIGN_CODE[a]],
  drawer: [ESC, C_DRAWER, DRAWER_PIN_2, DRAWER_ON_2MS, DRAWER_OFF_2MS],
  /** Feed n lines (past the tear bar when there is no cutter). */
  feed: (lines: number) => [ESC, C_FEED, lines],
  /** Feed to the cutter and part-cut: one feed, no extra blank paper. */
  cut: [GS, C_CUT, CUT_FEED_PARTIAL, 0],
  raster: (widthBytes: number, rows: number) => [GS, C_RASTER, RASTER_ZERO, 0, widthBytes & BYTE, widthBytes >> BYTE_SHIFT, rows & BYTE, rows >> BYTE_SHIFT],
  barcodeHeight: (dots: number) => [GS, C_BAR_HEIGHT, dots],
  barcodeModule: (dots: number) => [GS, C_BAR_WIDTH, dots],
  /** The code's text below the bars, in font A. */
  barcodeTextBelow: [GS, C_BAR_TEXT, BAR_TEXT_BELOW, GS, C_BAR_FONT, 0],
  code128: (length: number) => [GS, C_BARCODE, BARCODE_128, length],
} as const;

const TEAR_BAR_LINES = 4;
const QR_SHARE = 0.6;
const QR_MAX_DOTS = 300;
const QR_QUIET = 2;
const QR_MIN_SCALE = 2;
const RASTER_BAND_ROWS = 120;
const BARCODE_HEIGHT_DOTS = 60;
const BARCODE_MODULE_DOTS = 2;
const HALF = 2;

export interface EscPosOptions {
  /** Characters per line in the chosen font. */
  columns: number;
  /** Printable dots across the head (384 on 58mm, 576 or 512 on 80mm). */
  dots: number;
  /** Font A (12 dots wide) or the small font B (9 dots). */
  font?: "A" | "B";
  autoCut: boolean;
  openDrawer?: boolean;
}

class ByteWriter {
  private parts: number[] = [];
  push(...bytes: readonly number[]) {
    bytes.forEach((b) => this.parts.push(b & BYTE));
  }
  text(value: string) {
    Array.from(toPrinterText(value)).forEach((ch) => this.parts.push(ch.charCodeAt(0)));
  }
  bytes(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

/** One row of a QR image, as raster bytes the full head width across. */
function qrRow(y: number, qr: QRCode.QRCode, scale: number, left: number, widthBytes: number): Uint8Array {
  const size = qr.modules.size;
  const row = new Uint8Array(widthBytes);
  const my = Math.floor(y / scale) - QR_QUIET;
  if (my < 0 || my >= size) return row;
  const imagePx = (size + QR_QUIET * HALF) * scale;
  Array.from({ length: imagePx }, (_, x) => x)
    .filter((x) => {
      const mx = Math.floor(x / scale) - QR_QUIET;
      return mx >= 0 && mx < size && !!qr.modules.get(my, mx);
    })
    .forEach((x) => {
      const px = left + x;
      row[Math.floor(px / BITS_PER_BYTE)] |= HIGH_BIT >> px % BITS_PER_BYTE;
    });
  return row;
}

/** Draws a QR code as a raster image, which every ESC/POS printer supports (GS ( k does not). */
function rasterQr(w: ByteWriter, data: string, dots: number) {
  const qr = QRCode.create(data, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const target = Math.min(Math.floor(dots * QR_SHARE), QR_MAX_DOTS);
  const scale = Math.max(QR_MIN_SCALE, Math.floor(target / (size + QR_QUIET * HALF)));
  // Never wider than the head: a code too big for the paper is drawn at the largest size that fits.
  const fitted = (size + QR_QUIET * HALF) * scale > dots ? Math.max(1, Math.floor(dots / (size + QR_QUIET * HALF))) : scale;
  const imagePx = (size + QR_QUIET * HALF) * fitted;
  const widthBytes = Math.ceil(dots / BITS_PER_BYTE);
  const left = Math.max(0, Math.floor((dots - imagePx) / HALF));
  const rows = Array.from({ length: imagePx }, (_, y) => qrRow(y, qr, fitted, left, widthBytes));

  // Sent in bands; some printers drop a single tall image.
  w.push(...CMD.align("left"));
  Array.from({ length: Math.ceil(rows.length / RASTER_BAND_ROWS) }, (_, i) => rows.slice(i * RASTER_BAND_ROWS, (i + 1) * RASTER_BAND_ROWS)).forEach((band) => {
    w.push(...CMD.raster(widthBytes, band.length));
    band.forEach((row) => w.push(...row));
  });
}

function barcode(w: ByteWriter, data: string) {
  const value = code128Value(toPrinterText(data));
  if (!value) return;
  const payload = "{B" + value;
  w.push(...CMD.align("center"));
  w.push(...CMD.barcodeHeight(BARCODE_HEIGHT_DOTS));
  w.push(...CMD.barcodeModule(BARCODE_MODULE_DOTS));
  w.push(...CMD.barcodeTextBelow);
  w.push(...CMD.code128(payload.length));
  w.text(payload);
  w.push(LF);
}

export class EscPosGenerator {
  public static fromLines(lines: ReceiptLine[], options: EscPosOptions): Uint8Array {
    const w = new ByteWriter();
    w.push(...CMD.init, ...CMD.codePage437, ...CMD.font(options.font ?? "A"));
    if (options.openDrawer) w.push(...CMD.drawer);

    const style = { bold: false, big: false };
    const setStyle = (bold: boolean, big: boolean) => {
      if (bold !== style.bold) w.push(...CMD.bold(bold));
      if (big !== style.big) w.push(...CMD.size(big));
      style.bold = bold;
      style.big = big;
    };

    lines.forEach((line) => {
      if (line.t === "text") {
        setStyle(!!line.bold, !!line.big);
        w.push(...CMD.align(line.align));
        w.text(line.text);
        w.push(LF);
        return;
      }
      setStyle(false, false);
      if (line.t === "rule") {
        w.push(...CMD.align("left"));
        w.text(line.ch.repeat(options.columns));
        w.push(LF);
      } else if (line.t === "blank") {
        w.push(LF);
      } else if (line.t === "barcode") {
        barcode(w, line.data);
      } else {
        rasterQr(w, line.data, options.dots);
        if (line.caption) {
          w.push(...CMD.align("center"));
          wrap(line.caption, options.columns).forEach((l) => {
            w.text(l);
            w.push(LF);
          });
        }
      }
    });

    w.push(...CMD.align("left"), ...CMD.bold(false), ...CMD.size(false));
    // With a cutter, GS V feeds to the blade itself; without one, feed past the tear bar.
    w.push(...(options.autoCut ? CMD.cut : CMD.feed(TEAR_BAR_LINES)));
    return w.bytes();
  }
}
