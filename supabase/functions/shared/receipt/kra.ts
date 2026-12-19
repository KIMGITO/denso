// A kra_etims_receipts row as the receipt's KRA block, read the same way by the app and the
// email server. Only a row KRA actually signed gives one.
import type { KraSignature } from "./types.ts";

/** The row's columns this reads (snake_case, as stored). */
export type KraReceiptRow = Readonly<Record<string, unknown>>;

const text = (v: unknown): string => {
  if (typeof v === "string") return v;
  return v == null ? "" : String(v);
};
const whole = (v: unknown): number => Number(v) || 0;

export function toSignature(row: KraReceiptRow | null | undefined): KraSignature | null {
  if (!row || row.status !== "signed" || !row.rcpt_signature) return null;
  return {
    pin: text(row.kra_pin),
    branchId: text(row.branch_id),
    invoiceNo: whole(row.invoice_no),
    sdcId: text(row.sdc_id),
    mrcNo: text(row.mrc_no) || undefined,
    rcptNo: whole(row.rcpt_no),
    totRcptNo: row.tot_rcpt_no == null ? undefined : whole(row.tot_rcpt_no),
    internalData: text(row.internal_data),
    signature: text(row.rcpt_signature),
    signedAt: text(row.signed_at_kra) || undefined,
    qrUrl: text(row.qr_url),
    environment: row.environment === "sandbox" ? "sandbox" : "production",
  };
}
