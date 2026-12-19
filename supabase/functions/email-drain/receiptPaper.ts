// The receipt attached to a "sale receipt" email: the paper receipt, drawn by the same code as the
// printer and the app's Save PDF (shared/receipt/), at the shop's roll width, with its header,
// footer, returns policy, thank-you, points, wallet, REFUNDED stamp and KRA block.
// The sale is read with fn_receipt_paper (20261231071).
import { jsPDF } from "npm:jspdf@4.2.1";
import QRCode from "npm:qrcode@1.5.4";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildReceiptContent, refundStamp } from "../shared/receipt/content.ts";
import { buildReceiptLines } from "../shared/receipt/layout.ts";
import { buildReceiptPdf } from "../shared/receipt/pdf.ts";
import { receiptSettingsFor, type SavedReceiptConfig } from "../shared/receipt/settings.ts";
import { toSignature, type KraReceiptRow } from "../shared/receipt/kra.ts";
import type { ReceiptBusiness, ReceiptSale } from "../shared/receipt/types.ts";

// Anything but a letter, digit, "_" or "-": matches "/" in "TXN/1", nothing in "TXN-1".
// https://regex101.com/?regex=%5B%5EA-Za-z0-9_-%5D&flags=g&testString=TXN%2F1
const UNSAFE_FILE_CHARS = /[^A-Za-z0-9_-]/g;

interface PaperRow {
  sale: ReceiptSale;
  business: ReceiptBusiness;
  settings: SavedReceiptConfig | null;
  pointsOn: boolean | null;
  pointsUsed: { points: number; value: number } | null;
  customer: { phone?: string | null; email?: string | null; points?: number | null } | null;
  refunds: { number: string; total: number }[];
  kra: KraReceiptRow | null;
}

/** The emailed copy of the sale's receipt, or null when the sale can't be read (the A4 page is sent instead). */
export async function receiptPaperPdf(admin: SupabaseClient, transactionId: string): Promise<{ filename: string; content: Uint8Array } | null> {
  const { data, error } = await admin.rpc("fn_receipt_paper", { p_tx: transactionId });
  if (error || !data) return null;
  const row = data as PaperRow;
  const settings = receiptSettingsFor(row.settings, row.business);
  // numeric columns can arrive as text; no customer (or no number) means no balance line.
  const points = row.customer?.points == null ? undefined : Number(row.customer.points);
  const content = buildReceiptContent(row.sale, settings, {
    customerPhone: row.customer?.phone || undefined,
    customerEmail: row.customer?.email || undefined,
    kra: toSignature(row.kra) ?? undefined,
    pointsUsed: row.pointsUsed,
    customerPoints: Number.isFinite(points) ? points : undefined,
    pointsOff: row.pointsOn === false,
  });
  const refund = refundStamp(row.refunds ?? [], content.grandTotal);
  const full = refund ? { ...content, refund } : content;
  const doc = buildReceiptPdf(buildReceiptLines(full, settings), settings, (o) => new jsPDF(o), (text, o) => QRCode.create(text, o));
  // Same file name as the app's Save PDF: receipt_TXN-3FA85F64.pdf
  const filename = `receipt_${full.receiptNumber.replace(UNSAFE_FILE_CHARS, "_")}.pdf`;
  return { filename, content: new Uint8Array(doc.output("arraybuffer")) };
}
