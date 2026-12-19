/**
 * ReceiptService: the one entry point screens use to build, print and share receipts.
 */
import { Transaction } from "../../types";
import { BusinessReceiptSettings, ReceiptContent } from "./types";
import { ReceiptSettingsService } from "./ReceiptSettings";
import { buildReceiptContent, ReceiptExtras, refundStamp } from "./ReceiptGenerator";
import { buildReceiptLines, columnsFor, printerProfile, ReceiptLine, wrap } from "./layout";
import { EscPosGenerator } from "../printer/EscPosGenerator";
import { printerService } from "../printer/PrinterService";
import { PrinterTarget } from "../printer/types";
import { ReceiptShareService } from "./ReceiptShareService";
import { kraService } from "../kra/kraService";
import { getTillPoints } from "../loyalty/tillPoints";
import { loadPointsEnabled } from "../loyalty/pointValue";
import { loadRefundsForSale } from "../salesDocs";

export class ReceiptService {
  public static getSettings(businessId: string): BusinessReceiptSettings {
    return ReceiptSettingsService.getSettings(businessId);
  }

  public static saveSettings(settings: BusinessReceiptSettings): Promise<void> {
    return ReceiptSettingsService.saveSettings(settings);
  }

  /** Builds the receipt, including KRA's signature when this sale has one. */
  public static async buildForTransaction(
    tx: Transaction,
    businessId: string,
    extras: Omit<ReceiptExtras, "kra"> = {},
  ): Promise<{ content: ReceiptContent; settings: BusinessReceiptSettings }> {
    const settings = this.getSettings(businessId);
    const [kra, pointsUsed, pointsOn, refunds] = await Promise.all([
      kraService.getSignature(tx.id).catch(() => null),
      tx.customerId ? getTillPoints(tx.id) : Promise.resolve(null),
      tx.customerId ? loadPointsEnabled(businessId).catch(() => true) : Promise.resolve(true),
      // A sale not saved online yet has no refunds; a failed lookup just leaves the stamp off.
      loadRefundsForSale(tx.id).catch((): { number: string; total: number }[] => []),
    ]);
    const content = buildReceiptContent(tx, settings, { ...extras, pointsUsed, pointsOff: !pointsOn, kra: kra ?? undefined });
    const refund = refundStamp(refunds, content.grandTotal);
    return { content: refund ? { ...content, refund } : content, settings };
  }

  public static lines(content: ReceiptContent, settings: BusinessReceiptSettings): ReceiptLine[] {
    return buildReceiptLines(content, settings);
  }

  /**
   * The settings as this printer prints them: its own roll when it has one set, otherwise the
   * paper in the receipt settings.
   */
  public static forPrinter(settings: BusinessReceiptSettings, printer: PrinterTarget): BusinessReceiptSettings {
    const own = printerService.saved(printer);
    if (!own.paperWidth) return settings;
    return { ...settings, paperWidth: own.paperWidth, charsPerLine: own.charsPerLine || 0 };
  }

  public static escPos(lines: ReceiptLine[], settings: BusinessReceiptSettings, options: { openDrawer?: boolean } = {}): Uint8Array {
    const profile = printerProfile(settings);
    return EscPosGenerator.fromLines(lines, {
      columns: profile.columns,
      dots: profile.dots,
      font: profile.font,
      autoCut: printerService.getPrefs().autoCut,
      openDrawer: options.openDrawer,
    });
  }

  /**
   * Prints the receipt at the printer's own paper width. `openDrawer`: this print is the new
   * sale being finished at the till, so a cash sale opens the drawer (on the first copy only).
   * Reprints never open it.
   */
  public static async print(content: ReceiptContent, settings: BusinessReceiptSettings, printer: PrinterTarget, options: { openDrawer?: boolean } = {}): Promise<void> {
    const paper = this.forPrinter(settings, printer);
    const lines = this.lines(content, paper);
    const kick = !!options.openDrawer && settings.openCashDrawer && content.paymentMethodCode === "Cash";
    const copies = Math.max(1, printerService.getPrefs().copies);
    const jobs = Array.from({ length: copies }, (_, i) => this.escPos(lines, paper, { openDrawer: kick && i === 0 }));
    await printerService.print(printer, jobs);
  }

  /** A short page to check the printer and paper width; prints the real shop header and settings. */
  public static async printTest(settings: BusinessReceiptSettings, printer: PrinterTarget): Promise<void> {
    const paper = this.forPrinter(settings, printer);
    const cols = columnsFor(paper);
    const profile = printerProfile(paper);
    const lines: ReceiptLine[] = [];
    const center = (text: string, bold = false) => wrap(text, cols).forEach((l) => lines.push({ t: "text", text: l, align: "center", bold }));
    const left = (text: string) => wrap(text, cols).forEach((l) => lines.push({ t: "text", text: l, align: "left" }));
    if (paper.businessName) center(paper.businessName.toUpperCase(), true);
    center("PRINTER TEST", true);
    lines.push({ t: "rule", ch: "=" });
    left(`Printer: ${printer.name}`);
    left(`Paper: ${paper.paperWidth}, ${cols} characters per line${profile.font === "B" ? " (small letters)" : ""}`);
    left(`Printed: ${new Date().toLocaleString("en-KE")}`);
    left("The line below should fill the paper exactly:");
    lines.push({ t: "text", text: "1234567890".repeat(Math.ceil(cols / 10)).slice(0, cols), align: "left" });
    lines.push({ t: "rule", ch: "-" });
    lines.push({ t: "text", text: "Large", align: "center", bold: true, big: true });
    left("The code below should scan:");
    lines.push({ t: "qr", data: `Printer test: ${cols} characters per line`, caption: "Printer test" });
    lines.push({ t: "rule", ch: "-" });
    await printerService.print(printer, [this.escPos(lines, paper)]);
  }

  public static share = ReceiptShareService;
}

export { ReceiptShareService };
