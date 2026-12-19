/* eslint-disable ts-patterns/no-magic-numbers -- test data: the literal sizes, prices and printer bytes are what is checked */
// Receipts and printing (2026-12-19): the printer profile behind "characters per line", the
// printer's QR image actually scanning, one paper feed before the cut, the cash drawer only on the
// first copy of a new cash sale, each printer's own roll, odd characters keeping columns lined up,
// the business's time zone, the PDF at the roll's width, and the shared receipt code agreeing
// with the app's own number and code rules.
import jsQR from "jsqr";
import { PRINTER_PROFILES, printerProfile, buildReceiptLines, columnsFor } from "../services/receipt/layout";
import { normalizeReceiptSettings } from "../services/receipt/ReceiptSettings";
import { buildReceiptContent, refundStamp } from "../services/receipt/ReceiptGenerator";
import { buildReceiptPdf } from "../services/receipt/pdf";
import { EscPosGenerator } from "../services/printer/EscPosGenerator";
import { printerService, maybePrinter } from "../services/printer/PrinterService";
import { ReceiptService, ReceiptShareService } from "../services/receipt/ReceiptService";
import type { PrinterTarget } from "../services/printer/types";
import type { BusinessReceiptSettings } from "../services/receipt/types";
import * as shared from "../../supabase/functions/shared/receipt/format.ts";
import { formatQty, moneyNumber } from "../utils/money";
import { getShortId } from "../utils/idUtils";
import { needsPaymentCode } from "../utils/paymentProof";
import { customerName } from "../utils/stringUtils";

type Run = (name: string, fn: () => void) => void;

const ESC = 0x1b;
const GS = 0x1d;
const RGBA = 4;
const QUIET_PX = 16;
const WHITE = 255;

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const sale = {
  id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  timestamp: "2026-12-19T11:05:00.000Z",
  staffName: "Wanjiru",
  customerName: "zoë achieng’",
  paymentMethod: "Cash",
  items: [
    { product: { id: "p1", name: "🍞 Bread 400g", price: 65, unit: "loaf" }, quantity: 2, discountPercentage: 0 },
    { product: { id: "p2", name: "Sugar", price: 180, unit: "kg" }, quantity: 1.5, discountPercentage: 10 },
  ],
  total: 400, discount: 27, tax: 0, finalTotal: 373,
};

const shop = (patch: Record<string, unknown> = {}): BusinessReceiptSettings =>
  ({ ...normalizeReceiptSettings({ settingsVersion: 2, businessName: "Mama Njeri Shop", phone: "0712345678", extraQr: "whatsapp_chat", ...patch }), timeZone: "Africa/Nairobi" });

/** Finds every command `cmd` (a byte prefix) and returns where each starts. */
function find(bytes: Uint8Array, cmd: readonly number[]): number[] {
  return Array.from({ length: bytes.length - cmd.length + 1 }, (_, i) => i).filter((i) => cmd.every((b, k) => bytes[i + k] === b));
}

/** Rebuilds the GS v 0 raster image(s) of a print job as one black-and-white picture. */
function rasterPicture(bytes: Uint8Array): { width: number; height: number; rgba: Uint8ClampedArray } {
  const bands = find(bytes, [GS, 0x76, 0x30, 0]).map((at) => {
    const widthBytes = bytes[at + 4] + bytes[at + 5] * 256;
    const rows = bytes[at + 6] + bytes[at + 7] * 256;
    return { widthBytes, rows, data: bytes.slice(at + 8, at + 8 + widthBytes * rows) };
  });
  if (!bands.length) throw new Error("No raster image in the print job");
  const widthBytes = bands[0].widthBytes;
  const width = widthBytes * 8 + QUIET_PX * 2;
  const rows = bands.reduce((n, b) => n + b.rows, 0);
  const height = rows + QUIET_PX * 2;
  const rgba = new Uint8ClampedArray(width * height * RGBA).fill(WHITE);
  const all = bands.flatMap((b) => Array.from(b.data));
  Array.from({ length: rows }, (_, y) => y).forEach((y) =>
    Array.from({ length: widthBytes * 8 }, (_, x) => x).forEach((x) => {
      const on = (all[y * widthBytes + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
      if (!on) return;
      const at = ((y + QUIET_PX) * width + x + QUIET_PX) * RGBA;
      rgba[at] = 0;
      rgba[at + 1] = 0;
      rgba[at + 2] = 0;
    }),
  );
  return { width, height, rgba };
}

/** Tests that wait run one after another: two of them swap printerService.print for a recorder. */
let queue: Promise<void> = Promise.resolve();
function serial(name: string, fn: () => Promise<void>): void {
  queue = queue.then(async () => {
    try {
      await fn();
      console.log(`✅ TEST PASSED: ${name}`);
    } catch (e) {
      console.error(`❌ TEST FAILED: ${name}`);
      console.error(e);
      process.exit(1);
    }
  });
}

export function runReceiptPrintTests(runTest: Run) {
  runTest("Receipt printer: each characters-per-line choice has the right font and head width", () => {
    eq(printerProfile({ paperWidth: "58mm", charsPerLine: 0 }), { columns: 32, dots: 384, font: "A" }, "58mm standard");
    eq(printerProfile({ paperWidth: "58mm", charsPerLine: 42 }), { columns: 42, dots: 384, font: "B" }, "58mm small letters");
    eq(printerProfile({ paperWidth: "80mm", charsPerLine: 0 }), { columns: 48, dots: 576, font: "A" }, "80mm standard");
    eq(printerProfile({ paperWidth: "80mm", charsPerLine: 42 }), { columns: 42, dots: 512, font: "A" }, "80mm 512-dot head");
    eq(printerProfile({ paperWidth: "80mm", charsPerLine: 64 }), { columns: 64, dots: 576, font: "B" }, "80mm small letters");
    // 48 on a 58mm roll can't be printed: the standard is used.
    eq(columnsFor({ paperWidth: "58mm", charsPerLine: 48 }), 32, "48 on 58mm");
    eq(normalizeReceiptSettings({ paperWidth: "58mm", charsPerLine: 48 }).charsPerLine, 0, "saved 48 on 58mm");
    eq(normalizeReceiptSettings({ paperWidth: "80mm", charsPerLine: 42 }).charsPerLine, 42, "saved 42 on 80mm");
    eq(normalizeReceiptSettings({ paperWidth: "80mm", charsPerLine: 32 }).charsPerLine, 0, "saved 32 on 80mm");
  });

  runTest("Receipt printer: the job picks the font, and the QR image is the head's width and scans", () => {
    (Object.keys(PRINTER_PROFILES) as Array<keyof typeof PRINTER_PROFILES>).forEach((paper) =>
      PRINTER_PROFILES[paper].forEach((p) => {
        const settings = shop({ paperWidth: paper, charsPerLine: p.columns });
        const lines = buildReceiptLines(buildReceiptContent(sale, settings), settings);
        lines.filter((l) => l.t === "text").forEach((l) => {
          if (l.t === "text" && l.text.length > (l.big ? p.columns / 2 : p.columns)) throw new Error(`${paper}/${p.columns}: line too long "${l.text}"`);
        });
        const bytes = ReceiptService.escPos(lines, settings);
        eq(find(bytes, [ESC, 0x4d, p.font === "B" ? 1 : 0]).length > 0, true, `${paper}/${p.columns} font ${p.font} command`);
        const picture = rasterPicture(bytes);
        eq(picture.width - QUIET_PX * 2, p.dots, `${paper}/${p.columns} image width`);
        const code = jsQR(picture.rgba, picture.width, picture.height);
        eq(code?.data, "https://wa.me/254712345678?text=Hello%2C%20about%20receipt%20TXN-3FA85F64", `${paper}/${p.columns} printed QR`);
      }),
    );
  });

  runTest("Receipt printer: one feed before the cut; feed past the tear bar without a cutter", () => {
    const settings = shop();
    const lines = buildReceiptLines(buildReceiptContent(sale, settings), settings);
    const cut = EscPosGenerator.fromLines(lines, { columns: 32, dots: 384, autoCut: true });
    eq(Array.from(cut.slice(-4)), [GS, 0x56, 66, 0], "ends with feed-and-cut");
    eq(find(cut, [ESC, 0x64]).length, 0, "no extra feed before the cut");
    const tear = EscPosGenerator.fromLines(lines, { columns: 32, dots: 384, autoCut: false });
    eq(Array.from(tear.slice(-3)), [ESC, 0x64, 4], "feeds 4 lines without a cutter");
  });

  serial("Cash drawer: only the first copy of a new cash sale opens it; reprints and M-Pesa never", async () => {
    const drawer = [ESC, 0x70, 0, 25, 250];
    const printer: PrinterTarget = { id: "net:10.0.0.9:9100", kind: "network", name: "Till", address: "10.0.0.9", port: 9100 };
    const sent: Uint8Array[][] = [];
    const real = printerService.print.bind(printerService);
    printerService.print = async (_p, jobs) => {
      sent.push(jobs);
    };
    const before = printerService.getPrefs();
    try {
      printerService.savePrefs({ copies: 2, printers: [] });
      const settings = shop({ openCashDrawer: true });
      const content = buildReceiptContent(sale, settings);
      await ReceiptService.print(content, settings, printer, { openDrawer: true });
      await ReceiptService.print(content, settings, printer);
      await ReceiptService.print({ ...content, paymentMethodCode: "M-Pesa" }, settings, printer, { openDrawer: true });
      await ReceiptService.print(content, shop({ openCashDrawer: false }), printer, { openDrawer: true });
      const kicks = sent.map((jobs) => jobs.map((j) => find(j, drawer).length));
      eq(kicks, [[1, 0], [0, 0], [0, 0], [0, 0]], "drawer pulses per copy");
    } finally {
      printerService.print = real;
      printerService.savePrefs(before);
    }
  });

  serial("Printers: each keeps its own roll; the receipt is laid out for it", async () => {
    const before = printerService.getPrefs();
    const sent: Uint8Array[][] = [];
    const real = printerService.print.bind(printerService);
    printerService.print = async (_p, jobs) => {
      sent.push(jobs);
    };
    try {
      const wide: PrinterTarget = { id: "net:10.0.0.8:9100", kind: "network", name: "Counter", address: "10.0.0.8", port: 9100 };
      printerService.savePrefs({ printers: [], copies: 1 });
      printerService.remember(wide);
      printerService.setPaper(wide.id, { paperWidth: "80mm", charsPerLine: 0 });
      const settings = shop({ paperWidth: "58mm" });
      eq(columnsFor(ReceiptService.forPrinter(settings, wide)), 48, "the counter printer prints 48 per line");
      // Saving the printer again (after a print) keeps its roll.
      printerService.remember({ ...wide });
      eq(printerService.saved(wide).paperWidth, "80mm", "roll kept after remember()");
      await ReceiptService.print(buildReceiptContent(sale, settings), settings, wide);
      eq(rasterPicture(sent[0][0]).width - QUIET_PX * 2, 576, "printed at the 80mm head width");
      printerService.setPaper(wide.id, {});
      eq(columnsFor(ReceiptService.forPrinter(settings, wide)), 32, "back to the receipt settings' roll");
    } finally {
      printerService.print = real;
      printerService.savePrefs(before);
    }
  });

  runTest("Receipt: emoji and accents keep the amounts lined up on every copy", () => {
    const settings = shop();
    const content = buildReceiptContent(sale, settings);
    const lines = buildReceiptLines(content, settings);
    const texts = lines.flatMap((l) => (l.t === "text" ? [l.text] : []));
    if (!texts.includes("? Bread 400g")) throw new Error(`emoji not folded: ${texts.join(" | ")}`);
    if (!texts.some((t) => t.startsWith("Customer:") && t.endsWith("Zoe Achieng'"))) throw new Error("accented name not folded");
    texts.filter((t) => t.startsWith("  ")).forEach((t) => {
      if (t.length !== 32 && !t.includes("discount")) throw new Error(`item row not full width: "${t}"`);
    });
    const chat = ReceiptShareService.receiptChatText(content, shop({ returnPolicy: "Returns in 7 days", thankYouMessage: "Asante!" }));
    if (!chat.endsWith("_Returns in 7 days_\n*Asante!*")) throw new Error(`chat closing lines: ${chat.slice(-60)}`);
  });

  runTest("Receipt: the date and time are the business's, not the computer's or server's", () => {
    const content = buildReceiptContent(sale, shop());
    eq([content.transactionDate, content.transactionTime], ["19/12/2026", "14:05"], "Nairobi time");
    eq(buildReceiptContent(sale, shop({ timeFormat: "12h" })).transactionTime, "2:05 PM", "12-hour clock");
    eq(buildReceiptContent(sale, { ...shop({ dateFormat: "YYYY-MM-DD" }), timeZone: "Europe/London" }).transactionDate, "2026-12-19", "other zone");
    eq(buildReceiptContent(sale, { ...shop(), timeZone: "Europe/London" }).transactionTime, "11:05", "London time");
  });

  serial("Receipt PDF: the page is the roll's width, black on white like the paper", async () => {
    const settings = shop({ paperWidth: "80mm" });
    const lines = buildReceiptLines({ ...buildReceiptContent(sale, settings), refund: refundStamp([{ number: "CN-1", total: 373 }], 373) }, settings);
    const doc = await buildReceiptPdf(lines, settings);
    eq(Math.round(doc.internal.pageSize.getWidth()), 80, "80mm page");
    const narrow = await buildReceiptPdf(buildReceiptLines(buildReceiptContent(sale, shop()), shop()), shop());
    eq(Math.round(narrow.internal.pageSize.getWidth()), 58, "58mm page");
    const raw = doc.output();
    if (raw.includes("0.082 0.502 0.239 rg") || raw.includes("0.725 0.11 0.11 rg")) throw new Error("PDF has green or red text; paper is black");
  });

  runTest("Receipt: refunds stamp the receipt, a full refund says REFUNDED", () => {
    eq(refundStamp([], 100), undefined, "no refunds");
    eq(refundStamp([{ number: "CN-1", total: 40 }], 100), { total: 40, numbers: ["CN-1"], full: false }, "part");
    eq(refundStamp([{ number: "CN-1", total: 40 }, { number: "CN-2", total: 60 }], 100)?.full, true, "full");
  });

  runTest("Bluetooth search: unpaired printers that report no type are listed; headsets and phones are not", () => {
    const device = (patch: Record<string, unknown>) => ({ address: "00:11:22:33:44:55", paired: false, inRange: true, isPrinter: false, connected: false, ...patch });
    eq(maybePrinter(device({ name: "MTP-II" })), true, "printer by name");
    eq(maybePrinter(device({ name: "ABC123", majorClass: 0x1f00 })), true, "uncategorised device");
    eq(maybePrinter(device({ name: "ABC123" })), true, "no class at all");
    eq(maybePrinter(device({ name: "JBL Flip 5", majorClass: 0x0400 })), false, "speaker");
    eq(maybePrinter(device({ name: "Galaxy A14", majorClass: 0x0200 })), false, "phone");
    eq(maybePrinter(device({ name: "Galaxy A14", majorClass: 0x0200, paired: true })), true, "anything paired");
  });

  runTest("Shared receipt rules agree with the app's own number, code and name rules", () => {
    [0, 1.005, 1250.5, -30, 1234567.891].forEach((n) => eq(shared.moneyNumber(n), moneyNumber(n), `money ${n}`));
    [0, 1.45, 2, 1200.04].forEach((n) => eq(shared.formatQty(n), formatQty(n), `qty ${n}`));
    ["3fa85f64-5717-4562-b3fc-2c963f66afa6", "74782d31-3730-3030-3030-303030303030", ""].forEach((id) => eq(shared.shortId(id), getShortId(id), `short id ${id}`));
    ["Cash", "M-Pesa", "Airtel Money", "Bank", "Card", "Credit_Debt"].forEach((m) => eq(shared.needsPaymentCode(m), needsPaymentCode(m), `code for ${m}`));
    ["zoe  otieno", " mary ", ""].forEach((n) => eq(shared.customerName(n), customerName(n), `name ${n}`));
  });
}
