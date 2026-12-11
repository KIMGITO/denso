// supabase/functions/platform-pay/settle.ts
// Settling one payment to the platform from what Paystack says, never from what the app says.
// Shared by platform-pay (the owner's "check" and "cancel") and payment-sweep (every 2 minutes,
// so a payment is recorded even when the webhook goes missing and nobody is watching). Each
// change to platform_checkouts reaches the open checkout through Realtime (20261231016).

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { fromSubunits, paystack, transactionOutcome } from "../card-payments/paystack.ts";

export type SettleStatus = "paid" | "failed" | "pending" | "unknown";

/** The status, and Paystack's own words when it failed ("Request cancelled by user"). */
export interface SettleResult {
  status: SettleStatus;
  reason: string | null;
}

/** Paystack's reason for a failed transaction, short enough to show. */
// deno-lint-ignore no-explicit-any
export function paystackReason(data: any): string | null {
  const text = String(data?.gateway_response || data?.message || "").trim();
  return text ? text.slice(0, 200) : null;
}

/** Records the money when Paystack says it is paid, closes the attempt when Paystack says it failed. */
export async function settlePlatformReference(admin: SupabaseClient, secret: string, reference: string): Promise<SettleResult> {
  const { data: row } = await admin.from("platform_checkouts").select("status, channel, failure_reason").eq("reference", reference).maybeSingle();
  if (!row) return { status: "unknown", reason: null };
  if (row.status !== "pending") return { status: row.status as SettleStatus, reason: row.failure_reason ?? null };
  const res = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  if (!res.ok || !res.data) return { status: "pending", reason: null };
  const outcome = transactionOutcome(res.data.status);
  if (outcome === "pending") return { status: "pending", reason: null };
  if (outcome === "failed") {
    const reason = paystackReason(res.data);
    await admin.rpc("platform_attempt_failed", { p_reference: reference, p_reason: reason });
    return { status: "failed", reason };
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
  return { status: "paid", reason: null };
}

/** The window a payment stays open, as fn_platform_attempt_window (20261231016). */
const MS_PER_MINUTE = 60_000;
const MPESA_WINDOW_MINUTES = 15;
const CARD_WINDOW_MINUTES = 30;

export function attemptWindowMs(channel: string): number {
  return (channel === "mpesa" ? MPESA_WINDOW_MINUTES : CARD_WINDOW_MINUTES) * MS_PER_MINUTE;
}
