// supabase/functions/kra-etims/conn.ts
// What every sender in this function shares: the shop's connection, a saved sale read back from
// the database, and how a try that failed is written down.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { type Env, type SaleLine, type SaleTx, retryDelayMinutes } from "./etims.ts";

export const HTTP_BAD_REQUEST = 400;
export const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;
export const HTTP_BAD_GATEWAY = 502;
const MINUTE_MS = 60_000;

/** kra: Denso calls KRA itself. digitax: through DigiTax with the shop's own key. */
export type Provider = "kra" | "digitax";

export type Settings = {
  business_id: string;
  provider: Provider;
  provider_business_id: string | null;
  environment: Env;
  kra_pin: string;
  branch_id: string;
  device_serial: string | null;
  taxpayer_name: string | null;
  sdc_id: string | null;
  mrc_no: string | null;
  item_class_code: string;
  no_vat_tax_type: string;
  status: string;
  last_error: string | null;
  connected_at: string | null;
  last_invoice_no: number;
};

export type Actor = { id: string; name: string };

/** A business's live connection: settings, the key (KRA's cmcKey or the DigiTax key), and who is sending. */
export type Conn = { admin: SupabaseClient; settings: Settings; key: string; actor: Actor };

/** waiting: taken by DigiTax, not signed yet; look again later. */
export type Outcome =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; message: string; code: string; status: number; waiting?: boolean };

export const failed = (message: string, code: string, status = HTTP_BAD_GATEWAY): Outcome => ({ ok: false, message, code, status });

export const later = (attempts: number) => new Date(Date.now() + retryDelayMinutes(attempts) * MINUTE_MS).toISOString();

export type SavedSale = SaleTx & {
  id: string;
  payment_method: string;
  customer_id: string | null;
  customer_name: string | null;
  staff_name: string | null;
  timestamp: string;
};

/** The sale and its lines as recorded, or why it can't be reported. */
export async function readSale(c: Conn, transactionId: string): Promise<{ tx: SavedSale; lines: SaleLine[] } | { problem: Outcome & { ok: false } }> {
  const problem = (message: string, code: string, status: number) => ({ problem: failed(message, code, status) as Outcome & { ok: false } });
  const { data: tx } = await c.admin
    .from("transactions")
    .select("id, business_id, total, discount, tax, final_total, payment_method, customer_id, customer_name, staff_name, timestamp, is_delivery, delivery_fee, deleted_at")
    .eq("id", transactionId)
    .eq("business_id", c.settings.business_id)
    .maybeSingle();
  if (!tx || tx.deleted_at) return problem("Sale not found.", "KRA_NO_SALE", HTTP_NOT_FOUND);

  const { data: lineRows } = await c.admin
    .from("transaction_items")
    .select("id, product_id, product_name, unit_price, quantity, discount_percentage, vat_type, products(unit)")
    .eq("transaction_id", transactionId)
    .order("id");
  // The product's unit comes back as one row or a list of one, depending on the client's guess.
  const unitOf = (p: unknown): string | null => {
    const one = (Array.isArray(p) ? p[0] : p) as { unit?: string | null } | null | undefined;
    return one?.unit ?? null;
  };
  const lines: SaleLine[] = (lineRows ?? []).map(({ products, ...l }) => ({ ...l, unit: unitOf(products) }));
  if (!lines.length) return problem("This sale has no items to report.", "KRA_NO_ITEMS", HTTP_BAD_REQUEST);
  return { tx: tx as SavedSale, lines };
}
