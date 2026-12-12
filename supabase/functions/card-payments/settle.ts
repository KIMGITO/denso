// supabase/functions/card-payments/settle.ts
// Asks Paystack about one card payment or payment link and records the answer, with the fee
// Paystack took (settle_paystack_card, 20261231038). Used by card-payments and payment-sweep.

// deno-lint-ignore-file no-explicit-any
import { cardDetails, fromSubunits, paidMethod, paystack, transactionOutcome } from "./paystack.ts";
import { paystackKeyFor } from "../mpesa-payments/paystackPrompt.ts";

/** Paystack's fee on a verified transaction, or null when it doesn't say. */
export function feeOf(data: any): number | null {
  return data?.fees == null ? null : fromSubunits(data.fees);
}

/** Paystack calls a page "abandoned" while the customer is still on it, so it counts as waiting this long. */
const PAGE_OPEN_MS = 30 * 60_000;

/** Returns the row's status, and what settling did. */
export async function refreshCardPayment(admin: any, row: any): Promise<{ status: string; result?: string }> {
  if (row.status !== "pending") return { status: row.status };
  const secret = await paystackKeyFor(admin, row.business_id);
  if (!secret) return { status: row.status };

  let outcome: "success" | "failed" | "pending" = "pending";
  let amount: number | null = null;
  let fee: number | null = null;
  let method = "Card";
  let providerRef: string | null = row.provider_reference;
  let card = { brand: null as string | null, last4: null as string | null };
  let reason: string | null = null;
  let raw: any = null;

  if (row.channel === "online") {
    const res = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(row.reference)}`);
    // Until the customer opens the page Paystack doesn't know the reference: still waiting.
    if (!res.ok || !res.data) return { status: "pending" };
    outcome = transactionOutcome(res.data.status);
    if (res.data.status === "abandoned" && Date.now() - new Date(row.created_at).getTime() < PAGE_OPEN_MS) outcome = "pending";
    if (outcome === "success" && String(res.data.currency || "KES").toUpperCase() !== row.currency) outcome = "pending";
    amount = fromSubunits(res.data.amount);
    fee = feeOf(res.data);
    method = paidMethod(res.data);
    providerRef = String(res.data.id ?? providerRef ?? "");
    card = cardDetails(res.data);
    reason = res.data.gateway_response || null;
    raw = { source: "verify", status: res.data.status, id: res.data.id, channel: res.data.channel, gateway_response: res.data.gateway_response };
  } else {
    if (!row.provider_reference) return { status: "pending" };
    const res = await paystack(secret, "GET", `/paymentrequest/verify/${encodeURIComponent(row.provider_reference)}`);
    if (!res.ok || !res.data) return { status: "pending" };
    if (res.data.paid === true || res.data.status === "success") {
      outcome = "success";
      amount = fromSubunits(res.data.amount);
      card = cardDetails(res.data);
      // A card reader's answer has no fee: card-webhook adds it from the transaction itself.
      console.log("[card-payments] paystack_fee_missing", row.reference);
    }
    raw = { source: "paymentrequest_verify", status: res.data.status, paid: res.data.paid };
  }

  if (outcome === "pending") return { status: "pending" };
  const { data: result, error } = await admin.rpc("settle_paystack_card", {
    p_reference: row.reference,
    p_success: outcome === "success",
    p_amount_paid: amount,
    p_fee: fee,
    p_provider_reference: providerRef,
    p_card_brand: card.brand,
    p_card_last4: card.last4,
    p_paid_method: method,
    p_failure_reason: reason,
    p_raw: raw,
  });
  if (error) throw error;
  return { status: outcome, result };
}
