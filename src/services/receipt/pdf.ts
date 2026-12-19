// The receipt PDF on the device: the shared drawing (supabase/functions/shared/receipt/pdf.ts)
// with this app's jsPDF and QR maker.
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { buildReceiptPdf as drawReceiptPdf } from "../../../supabase/functions/shared/receipt/pdf.ts";
import type { ReceiptLine } from "./layout";
import type { BusinessReceiptSettings } from "./types";

export async function buildReceiptPdf(lines: ReceiptLine[], settings: BusinessReceiptSettings): Promise<jsPDF> {
  return drawReceiptPdf(lines, settings, (options) => new jsPDF(options), (data, options) => QRCode.create(data, options));
}
