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

/** Paystack's words for a page nobody has finished: no reason worth showing. */
const NOT_FINISHED = /not completed/i;

/**
 * What a verify answer means. Paystack calls a card page "abandoned" while the person is still on
 * it, and after a declined card (the page stays open for another one): that is waiting until the
 * payment's window ends. `reason` then carries why the last card was refused.
 */
export function verifyOutcome(
  // deno-lint-ignore no-explicit-any
  data: any, channel: string, ageMs: number,
): { outcome: "success" | "failed" | "pending"; reason: string | null } {
  const reason = paystackReason(data);
  if (channel === "card" && data?.status === "abandoned" && ageMs < attemptWindowMs(channel)) {
    return { outcome: "pending", reason: reason && !NOT_FINISHED.test(reason) ? reason : null };
  }
  const outcome = transactionOutcome(data?.status);
  return { outcome, reason: outcome === "failed" ? reason : null };
}

/** The one database call saveCardIfAsked needs (a SupabaseClient has it). */
export interface RpcClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
}

/**
 * After a paid checkout that asked "Renew automatically with this card": keeps the card when
 * Paystack says its authorization can be reused (20261231037, platform_save_card decides and
 * tells the owner when it can't). M-Pesa and wallet payments carry no reusable card.
 */
export async function saveCardIfAsked(admin: RpcClient, reference: string, verifyData: unknown): Promise<string> {
  const data = verifyData as { authorization?: unknown; customer?: { email?: unknown } } | null;
  if (!data?.authorization || typeof data.authorization !== "object") return "not_asked";
  const { data: result, error } = await admin.rpc("platform_save_card", {
    p_reference: reference, p_authorization: data.authorization,
    p_email: typeof data.customer?.email === "string" ? data.customer.email : "",
  });
  if (error) {
    console.error("[platform-pay] saving the card failed:", error);
    return "error";
  }
  return String(result ?? "not_asked");
}

/** Records the money when Paystack says it is paid, closes the attempt when Paystack says it failed. */
export async function settlePlatformReference(admin: SupabaseClient, secret: string, reference: string): Promise<SettleResult> {
  const { data: row } = await admin.from("platform_checkouts").select("status, channel, failure_reason, created_at").eq("reference", reference).maybeSingle();
  if (!row) return { status: "unknown", reason: null };
  if (row.status !== "pending") return { status: row.status as SettleStatus, reason: row.failure_reason ?? null };
  const res = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  if (!res.ok || !res.data) return { status: "pending", reason: null };
  const { outcome, reason } = verifyOutcome(res.data, row.channel, Date.now() - new Date(row.created_at).getTime());
  if (outcome === "pending") return { status: "pending", reason };
  if (outcome === "failed") {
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
  await saveCardIfAsked(admin, reference, res.data);
  return { status: "paid", reason: null };
}

/** The window a payment stays open, as fn_platform_attempt_window (20261231016). */
const MS_PER_MINUTE = 60_000;
const MPESA_WINDOW_MINUTES = 15;
const CARD_WINDOW_MINUTES = 30;

export function attemptWindowMs(channel: string): number {
  return (channel === "mpesa" ? MPESA_WINDOW_MINUTES : CARD_WINDOW_MINUTES) * MS_PER_MINUTE;
}
