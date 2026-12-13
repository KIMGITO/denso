// The PDF attached to document emails, drawn on the server from the same payload as the email
// body (fn_email_doc), so the two always show the same numbers, dates and names.
// A4 portrait: the business at the top left, the document title and number at the top right,
// who it is for, the details, the lines, the totals with the payment status, then the notes.
// Sizes and colours are in pdfLayout.json.
import { jsPDF } from "npm:jspdf@4.2.1";
import { docLines, docTotals } from "./documents.ts";
import { day, STATUS_WORD, str } from "./format.ts";
import { PLATFORM_LOGO_PNG } from "./platformLogo.ts";
import { accentFor, hexToRgb } from "./theme.ts";
import type { Doc, Shop } from "./types.ts";
import L from "./pdfLayout.json" with { type: "json" };

type Rgb = [number, number, number];
type Align = "left" | "right";

interface TextStyle {
  size?: number;
  bold?: boolean;
  color?: Rgb;
  align?: Align;
}

const INK = L.color.ink as Rgb;
const MUTED = L.color.muted as Rgb;
const STATUS_RGB: Readonly<Record<string, Rgb>> = { paid: L.color.good as Rgb, part_paid: L.color.warn as Rgb, unpaid: L.color.warn as Rgb };
const RIGHT = L.page.width - L.page.margin;
const CONTENT_WIDTH = L.page.width - L.page.margin * L.gap.inset;

/** Draws top to bottom, starting new pages as needed. */
class Writer {
  readonly pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  y = L.page.margin;

  text(value: string, x: number, s: TextStyle = {}): void {
    this.pdf.setFont("helvetica", s.bold ? "bold" : "normal");
    this.pdf.setFontSize(s.size ?? L.size.body);
    this.pdf.setTextColor(...(s.color ?? INK));
    this.pdf.text(value, x, this.y, { align: s.align ?? "left" });
  }

  rule(): void {
    this.pdf.setDrawColor(...(L.color.rule as Rgb));
    this.pdf.setLineWidth(L.gap.rule);
    this.pdf.line(L.page.margin, this.y, RIGHT, this.y);
  }

  wrap(value: string, width: number): string[] {
    return this.pdf.splitTextToSize(value, width) as string[];
  }

  /** A new page when the next block wouldn't fit; true if one was started. */
  room(needed: number): boolean {
    if (this.y + needed <= L.page.height - L.page.bottom) return false;
    this.pdf.addPage();
    this.y = L.page.margin + L.gap.block;
    return true;
  }

  /** logo: the platform's own, on its receipts; the name then sits beside it. */
  header(doc: Doc, shop: Shop, accent: Rgb, logo?: string): void {
    this.pdf.setFillColor(...accent);
    this.pdf.rect(0, 0, L.page.width, L.gap.accent, "F");
    this.y = L.page.margin + L.gap.line;
    if (logo) this.pdf.addImage(logo, "PNG", L.page.margin, L.logo.top, L.logo.size, L.logo.size);
    const titleY = this.y;
    if (logo) this.y = L.logo.top + L.logo.nameDown;
    this.text(str(shop.name) || "Business", L.page.margin + (logo ? L.logo.size + L.logo.gap : 0), { size: L.size.name, bold: true });
    this.y = titleY;
    this.text(doc.title, RIGHT, { size: L.size.title, bold: true, align: "right" });
    this.y = logo ? L.logo.top + L.logo.size + L.gap.line : this.y + L.gap.line;
    [shop.phone, shop.email, shop.address].filter((x): x is string => !!x).forEach((c) => {
      this.text(c, L.page.margin, { size: L.size.small, color: MUTED });
      this.y += L.lineHeight;
    });
    this.y = Math.max(this.y, L.page.margin + L.gap.line * L.gap.headerLines);
    this.text(str(doc.number), RIGHT, { bold: true, align: "right" });
    this.y += L.gap.block;
  }

  partyAndDetails(doc: Doc): void {
    const top = this.y;
    this.text(str(doc.party?.label ?? "To"), L.page.margin, { size: L.size.small, color: MUTED });
    this.y += L.gap.line;
    [doc.party?.name, doc.party?.phone, doc.party?.email].filter((x): x is string => !!x).forEach((line, i) => {
      this.text(line, L.page.margin, { bold: i === 0 });
      this.y += L.gap.line;
    });
    const leftEnd = this.y;
    this.y = top;
    const details = [["Date", day(doc.date)] as [string, string], ...(doc.details ?? [])].filter(([, v]) => v);
    details.forEach(([k, v]) => {
      this.text(k, L.col.labelsRight - L.gap.detailLabelOffset, { size: L.size.small, color: MUTED, align: "right" });
      this.text(this.wrap(v, RIGHT - L.col.labelsRight + L.gap.block)[0] ?? "", RIGHT, { align: "right" });
      this.y += L.gap.line;
    });
    this.y = Math.max(leftEnd, this.y) + L.gap.line;
  }

  tableHeader(): void {
    this.pdf.setFillColor(...(L.color.wash as Rgb));
    this.pdf.rect(L.page.margin, this.y - L.gap.line, CONTENT_WIDTH, L.gap.row, "F");
    const head: TextStyle = { size: L.size.small, bold: true, color: MUTED };
    this.text("Item", L.page.margin + L.gap.inset, head);
    this.text("Details", L.col.detailsRight, { ...head, align: "right" });
    this.text("Amount", RIGHT - L.gap.inset, { ...head, align: "right" });
    this.y += L.gap.row;
  }

  lines(doc: Doc): void {
    this.tableHeader();
    docLines(doc).forEach((line) => {
      const name = this.wrap(line.name, L.col.detailsRight - L.page.margin - L.gap.nameWidthCut);
      if (this.room(name.length * L.lineHeight + L.gap.line)) this.tableHeader();
      name.forEach((part, i) => {
        this.text(part, L.page.margin + L.gap.inset);
        if (i === 0) {
          this.text(str(line.detail), L.col.detailsRight, { size: L.size.small, color: MUTED, align: "right" });
          this.text(line.amount, RIGHT - L.gap.inset, { align: "right" });
        }
        this.y += L.lineHeight;
      });
      this.rule();
      this.y += L.gap.line;
    });
  }

  totals(doc: Doc): void {
    const rows = docTotals(doc);
    this.room(L.gap.row * (rows.length + L.gap.inset));
    rows.forEach((t) => {
      const size = t.strong ? L.size.figure : L.size.body;
      this.text(t.label, L.col.labelsRight, { size, bold: t.strong, color: t.strong ? INK : MUTED, align: "right" });
      this.text(t.amount, RIGHT - L.gap.inset, { size, bold: t.strong, align: "right" });
      this.y += t.strong ? L.gap.row : L.gap.line;
    });
    const status = doc.status ? STATUS_WORD[doc.status] : undefined;
    if (status) {
      this.text(status, RIGHT - L.gap.inset, { bold: true, color: STATUS_RGB[doc.status ?? ""] ?? MUTED, align: "right" });
      this.y += L.gap.row;
    }
  }

  notes(doc: Doc): void {
    if (!doc.notes) return;
    const wrapped = this.wrap(doc.notes, CONTENT_WIDTH);
    this.room(wrapped.length * L.lineHeight + L.gap.block);
    this.y += L.gap.line;
    this.text("Notes", L.page.margin, { size: L.size.small, color: MUTED });
    this.y += L.gap.line;
    wrapped.forEach((w) => {
      this.room(L.lineHeight);
      this.text(w, L.page.margin, { size: L.size.small });
      this.y += L.lineHeight;
    });
  }

  footers(shop: Shop): void {
    const pages = this.pdf.getNumberOfPages();
    const name = str(shop.name) || "the business";
    Array.from({ length: pages }, (_, i) => i + 1).forEach((n) => {
      this.pdf.setPage(n);
      this.y = L.page.height - L.page.footerFromBottom;
      this.text(`Made from ${name}'s records`, L.page.margin, { size: L.size.small, color: MUTED });
      this.text(`Page ${n} of ${pages}`, RIGHT, { size: L.size.small, color: MUTED, align: "right" });
    });
  }
}

/** The document as PDF bytes. Throws if it can't be drawn (the email is then not sent). */
export function documentPdf(doc: Doc, shop: Shop, identity: "platform" | "business" = "business"): Uint8Array {
  if (!doc?.number || !doc.title) throw new Error("The document has no number.");
  const accent = hexToRgb(accentFor(identity === "business" ? shop.color : null).fill);
  const w = new Writer();
  w.pdf.setProperties({ title: `${doc.title} ${doc.number}`, author: str(shop.name), creator: str(shop.name) });
  w.header(doc, shop, accent, identity === "platform" ? PLATFORM_LOGO_PNG : undefined);
  w.partyAndDetails(doc);
  w.lines(doc);
  w.totals(doc);
  w.notes(doc);
  w.footers(shop);
  return new Uint8Array(w.pdf.output("arraybuffer"));
}

/** "INV-0021.pdf": the document's own number, safe as a file name. */
export function documentFilename(doc: Doc): string {
  // Anything but letters, digits, dot, dash and underscore: matches "/" and " " in "INV/21 A".
  // https://regex101.com/?regex=%5B%5EA-Za-z0-9._-%5D%2B&testString=INV%2F21%20A
  const safe = str(doc.filename || `${doc.number}.pdf`).replace(/[^A-Za-z0-9._-]+/g, "-");
  return safe.toLowerCase().endsWith(".pdf") ? safe : `${safe}.pdf`;
}
