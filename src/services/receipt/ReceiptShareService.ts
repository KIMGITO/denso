import { Filesystem, Directory } from "@capacitor/filesystem";
import type { jsPDF } from "jspdf";
import { ReceiptContent, BusinessReceiptSettings } from "./types";
import { buildReceiptLines, buildReceiptText, columnsFor, linesToText, narrowTo, splitStyledTail } from "./layout";
import { buildReceiptPdf } from "./pdf";
import { saveToDevice } from "../../core/native/FileService";
import { nativePlatformService } from "../../core/native/NativePlatformService";
import { ReceiptMail } from "../../core/native/BluetoothService";
import { normalizePhone } from "../../utils/phoneUtils";
import { getFirstName } from "../../utils/stringUtils";
import { moneyNumber } from '../../utils/money';

/** Phone chat bubbles fit about this many monospaced characters without wrapping. */
const CHAT_COLUMNS = 32;
/**
 * Longest mailto: link sent whole. Windows refuses longer ones (its limit is about 2,000
 * characters), so a long receipt's email says the PDF is attached instead of carrying the text.
 */
const MAILTO_MAX = 1900;

function pdfFileName(content: ReceiptContent) {
  return `receipt_${content.receiptNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
}

function pdfBase64(doc: jsPDF): string {
  return doc.output("datauristring").split(",")[1];
}

export class ReceiptShareService {
  /** Opens a link outside the app without crashing Tauri or mobile webviews. */
  public static async openExternalUrl(url: string): Promise<boolean> {
    // Only links meant for a browser, mail, phone or WhatsApp; never file: or javascript:
    if (!/^(https?:\/\/|mailto:|tel:|sms:|whatsapp:\/\/)/i.test(url)) {
      console.warn("Refused to open a link of an unsupported kind.");
      return false;
    }
    try {
      if (typeof window !== "undefined" && (window as any).__TAURI__) {
        await (window as any).__TAURI__.core.invoke("open_url", { url });
        return true;
      }
      window.open(url, "_blank");
      return true;
    } catch (err) {
      console.error("Failed to open external URL:", err);
      return false;
    }
  }

  /** Opens WhatsApp with the text, addressed to the number when one is given. */
  public static async shareTextViaWhatsApp(phoneNumber: string, text: string): Promise<boolean> {
    const phone = phoneNumber ? normalizePhone(phoneNumber).replace(/\D/g, "") : "";
    const appUrl = `whatsapp://send?${phone ? `phone=${phone}&` : ""}text=${encodeURIComponent(text)}`;
    const webUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

    if (nativePlatformService.isNative()) {
      return new Promise<boolean>((resolve) => {
        let left = false;
        const cleanup = nativePlatformService.onAppPause(() => {
          left = true;
        });
        try {
          window.open(appUrl, "_self");
        } catch (e) {
          console.warn("Direct WhatsApp link failed:", e);
        }
        // If the app is still in front, WhatsApp is not installed: use the web link instead.
        setTimeout(async () => {
          cleanup();
          if (left) return resolve(true);
          resolve(await this.openExternalUrl(webUrl));
        }, 1500);
      });
    }
    return this.openExternalUrl(webUrl);
  }

  public static async shareTextViaEmail(recipientEmail: string, subject: string, body: string): Promise<boolean> {
    const url = `mailto:${encodeURIComponent(recipientEmail || "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return this.openExternalUrl(url);
  }

  /** The receipt as chat text: the paper layout in a monospaced block, then any links. */
  public static receiptChatText(content: ReceiptContent, settings: BusinessReceiptSettings): string {
    const width = Math.min(columnsFor(settings), CHAT_COLUMNS);
    const { main, tail } = splitStyledTail(buildReceiptLines(content, { ...settings, ...narrowTo(settings, width) }), settings);
    const { body, links } = linesToText(main, width);
    let text = "```\n" + body + "\n```";
    for (const link of links) text += `\n${link.caption}: ${link.url}`;
    // Policy in italics, thank-you in bold, last as on the paper.
    if (tail.length) text += "\n";
    for (const t of tail) text += "\n" + (t.italic ? `_${t.text}_` : t.bold ? `*${t.text}*` : t.text);
    return text;
  }

  /** The receipt as plain text at the paper's own width (copy, .txt, email body). */
  public static receiptPlainText(content: ReceiptContent, settings: BusinessReceiptSettings): string {
    const { body, links } = buildReceiptText(content, settings);
    return [body, ...links.map((l) => `${l.caption}: ${l.url}`)].join("\n");
  }

  public static async whatsapp(content: ReceiptContent, settings: BusinessReceiptSettings, phone: string): Promise<boolean> {
    return this.shareTextViaWhatsApp(phone, this.receiptChatText(content, settings));
  }

  public static async buildPdf(content: ReceiptContent, settings: BusinessReceiptSettings): Promise<jsPDF> {
    return buildReceiptPdf(buildReceiptLines(content, settings), settings);
  }

  /** Writes the PDF where other Android apps can open it (the FileProvider covers the cache folder). */
  private static async writeNativePdf(content: ReceiptContent, settings: BusinessReceiptSettings): Promise<string> {
    const doc = await this.buildPdf(content, settings);
    const result = await Filesystem.writeFile({
      path: `receipts/${pdfFileName(content)}`,
      data: pdfBase64(doc),
      directory: Directory.Cache,
      recursive: true,
    });
    return result.uri;
  }

  /** Saves the receipt as a PDF; the sheet that opens says where and sends it on. */
  public static async downloadPdf(content: ReceiptContent, settings: BusinessReceiptSettings, phone?: string): Promise<void> {
    const doc = await this.buildPdf(content, settings);
    const text = `Receipt ${content.receiptNumber}${settings.businessName ? ` from ${settings.businessName}` : ""}`;
    await saveToDevice(doc.output("blob"), pdfFileName(content), { text, phone });
  }

  /**
   * Android: opens the email app addressed to the customer with the PDF attached.
   * Elsewhere: saves the PDF and opens an email with the receipt text, since mailto cannot attach files.
   */
  public static async email(content: ReceiptContent, settings: BusinessReceiptSettings, to: string): Promise<"attached" | "text_only"> {
    const subject = `Receipt ${content.receiptNumber}${settings.businessName ? ` from ${settings.businessName}` : ""}`;
    const greeting = `Dear ${getFirstName(content.customerName) || "Customer"},`;
    const sign = settings.businessName ? `\n\nRegards,\n${settings.businessName}` : "";

    if (nativePlatformService.isAndroid()) {
      const path = await this.writeNativePdf(content, settings);
      const body = `${greeting}\n\nYour receipt ${content.receiptNumber} for ${settings.currencyFormat} ${moneyNumber(content.grandTotal)} is attached.${sign}`;
      await ReceiptMail.compose({ to, subject, body, path });
      return "attached";
    }

    await this.downloadPdf(content, settings);
    const full = `${greeting}\n\nHere is your receipt:\n\n${this.receiptPlainText(content, settings)}${sign}`;
    const short = `${greeting}\n\nYour receipt ${content.receiptNumber} for ${settings.currencyFormat} ${moneyNumber(content.grandTotal)} is attached.${sign}`;
    const fits = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(full)}`.length <= MAILTO_MAX;
    await this.shareTextViaEmail(to, subject, fits ? full : short);
    return "text_only";
  }

  public static async copyText(content: ReceiptContent, settings: BusinessReceiptSettings): Promise<boolean> {
    const text = this.receiptPlainText(content, settings);
    try {
      if (nativePlatformService.isNative()) {
        const { Clipboard } = await import("@capacitor/clipboard");
        await Clipboard.write({ string: text });
        return true;
      }
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}
