// supabase/functions/platform-pay/settle.ts
// Settling one payment to the platform from what Paystack says, never from what the app says.
// Shared by platform-pay (the owner's "check" and "cancel") and payment-sweep (every 2 minutes,
// so a payment is recorded even when the webhook goes missing and nobody is watching). Each
// change to platform_checkouts reaches the open checkout through Realtime (20261231016).

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { fromSubunits, paystack, transactionOutcome } from "../card-payments/paystack.ts";

export type SettleStatus = "paid" | "failed" | "pending" | "unknown";

/** Records the money when Paystack says it is paid, closes the attempt when Paystack says it failed. */
export async function settlePlatformReference(admin: SupabaseClient, secret: string, reference: string): Promise<SettleStatus> {
  const { data: row } = await admin.from("platform_checkouts").select("status, channel").eq("reference", reference).maybeSingle();
  if (!row) return "unknown";
  if (row.status !== "pending") return row.status as SettleStatus;
  const res = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  if (!res.ok || !res.data) return "pending";
  const outcome = transactionOutcome(res.data.status);
  if (outcome === "pending") return "pending";
  if (outcome === "failed") {
    await admin.rpc("platform_attempt_failed", { p_reference: reference });
    return "failed";
  }
  const { error } = await admin.rpc("platform_settle_paystack", {
    p_reference: reference,
    p_amount: fromSubunits(res.data.amount),
    p_provider_fee: fromSubunits(res.data.fees ?? 0),
    p_channel: row.channel,
    p_currency: String(res.data.currency || "").toUpperCase(),
    p_paystack_id: String(res.data.id ?? ""),
  });
  if (error) throw error;
  return "paid";
}

/** The window a payment stays open, as fn_platform_attempt_window (20261231016). */
const MS_PER_MINUTE = 60_000;
const MPESA_WINDOW_MINUTES = 15;
const CARD_WINDOW_MINUTES = 30;

export function attemptWindowMs(channel: string): number {
  return (channel === "mpesa" ? MPESA_WINDOW_MINUTES : CARD_WINDOW_MINUTES) * MS_PER_MINUTE;
}
