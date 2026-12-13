// supabase/functions/mpesa-payments/paystackPrompt.ts
// M-Pesa and Airtel Money prompts through the business's own Paystack account (20261231038), for a
// business without its own Daraja or Airtel keys. Used by mpesa-payments, airtel-payments,
// customer-checkout, card-webhook and payment-sweep.
//
// The prompt is an ordinary mpesa_transactions / airtel_transactions row with provider 'paystack',
// saved BEFORE Paystack is called. Money is recorded only from Paystack's verify answer.

// deno-lint-ignore-file no-explicit-any
import { fromSubunits, paystack, type PaystackResult, toSubunits, transactionOutcome } from "../card-payments/paystack.ts";
import { paystackKeyAllowed } from "../shared/system.ts";
import { MPESA_CHARGE_TIMEOUT_MS } from "../shared/timeouts.ts";

export type PromptMethod = "M-Pesa" | "Airtel Money";
export type PaystackNetwork = "mpesa" | "atl";

/** The business's Paystack key, or null when there is none this system may use. */
export async function paystackKeyFor(admin: any, businessId: string): Promise<string | null> {
  const { data } = await admin.from("card_payment_secrets").select("secret_key").eq("business_id", businessId).maybeSingle();
  // Live: a saved sk_test_ key counts as no key, so no pretend payment becomes money.
  return data?.secret_key && paystackKeyAllowed(data.secret_key) ? data.secret_key : null;
}

/** Who sends this business's prompts: its own Daraja/Airtel app first, else Paystack, else nobody. */
export async function promptProvider(admin: any, businessId: string, method: PromptMethod): Promise<"own" | "paystack" | null> {
  const { data, error } = await admin.rpc("fn_prompt_provider", { p_business_id: businessId, p_method: method });
  if (error) throw error;
  if (data !== "paystack") return data ?? null;
  return (await paystackKeyFor(admin, businessId)) ? "paystack" : null;
}

/** Paystack needs an email for every payment: the payer's, else the business's, else the owner's. */
/** The first real address given; a shop login's placeholder (shoppers.invalid) is not one. */
export function realEmail(...candidates: (string | null | undefined)[]): string | null {
  const alias = (Deno.env.get("ALIAS_DOMAIN") ?? "shoppers.invalid").toLowerCase();
  for (const c of candidates) {
    const e = typeof c === "string" ? c.trim() : "";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.toLowerCase().endsWith(`@${alias}`) && !e.toLowerCase().endsWith("@shoppers.invalid")) return e;
  }
  return null;
}

export async function promptEmail(admin: any, businessId: string, payerEmail: string | null | undefined): Promise<string | null> {
  const usable = (e: unknown): e is string => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  const payer = realEmail(payerEmail);
  if (payer) return payer;
  const { data: business } = await admin.from("businesses").select("contact_email, tenant_id").eq("id", businessId).maybeSingle();
  if (usable(business?.contact_email)) return business.contact_email.trim();
  const { data: owner } = await admin.rpc("fn_email_tenant_owner", { p_tenant_id: business?.tenant_id });
  const email = (Array.isArray(owner) ? owner[0] : owner)?.email;
  return usable(email) ? email.trim() : null;
}

export interface PaystackPrompt {
  reference: string;
  /** 254712345678 */
  phone: string;
  amount: number;
  email: string;
  network: PaystackNetwork;
  purpose: "till" | "online_order";
}
export type SendResult = { sent: true } | { sent: false; uncertain: boolean; detail: string };

async function settle(admin: any, reference: string, success: boolean, amount: number | null, fee: number | null, raw: unknown): Promise<void> {
  const { error } = await admin.rpc("settle_paystack_prompt", {
    p_reference: reference, p_success: success, p_amount: amount, p_fee: fee, p_raw: raw,
  });
  if (error) throw error;
}

/** Sends the prompt for a row already saved. A refusal closes the row; no answer leaves it waiting. */
export async function sendPaystackPrompt(admin: any, secret: string, p: PaystackPrompt): Promise<SendResult> {
  let res: PaystackResult;
  try {
    res = await paystack(secret, "POST", "/charge", {
      email: p.email,
      amount: toSubunits(p.amount),
      currency: "KES",
      reference: p.reference,
      mobile_money: { phone: `+${p.phone}`, provider: p.network },
      metadata: { purpose: p.purpose },
    }, MPESA_CHARGE_TIMEOUT_MS);
  } catch (err) {
    // The prompt may still reach the phone, so the webhook or the sweep decides.
    console.error("[paystack-prompt] no answer:", p.reference, (err as Error).message);
    return { sent: false, uncertain: true, detail: "Paystack is slow to answer" };
  }
  if (res.ok && res.data?.status !== "failed") return { sent: true };
  // A 5xx can come after the prompt went out.
  if (!res.ok && res.status >= 500) return { sent: false, uncertain: true, detail: "Paystack is slow to answer" };
  const detail = String((res.ok && (res.data?.message || res.data?.gateway_response)) || res.message || "no reason given").slice(0, 200);
  console.error("[paystack-prompt] refused:", p.reference, res.status, detail);
  await settle(admin, p.reference, false, null, null, { source: "paystack", reason: `Not sent: ${detail}` });
  return { sent: false, uncertain: false, detail };
}

/** What a payment link's page offers. */
export function linkChannels(phones: boolean, cards: boolean): string[] {
  return [...(phones ? ["mobile_money"] : []), ...(cards ? ["card"] : [])];
}

/** Paystack and the networks end a prompt after this long. */
const PROMPT_ENDS_MS = 180_000;

/**
 * Before a payment link is made for something a prompt was sent for: the prompt is asked about once
 * more, so one thing isn't paid twice. Returns why not, or null when the link may be made.
 */
export async function promptBlocksLink(admin: any, row: any): Promise<string | null> {
  let status = row.status as string;
  if (status === "Pending" && row.provider === "paystack") {
    const secret = await paystackKeyFor(admin, row.business_id);
    if (secret) {
      status = (await settlePaystackPrompt(admin, secret, { reference: row.checkout_request_id ?? row.reference, amount: Number(row.amount), created_at: row.created_at })).status;
    }
  }
  if (status === "Completed") return "This prompt was just paid.";
  if (status === "Pending" && Date.now() - new Date(row.created_at).getTime() < PROMPT_ENDS_MS) return "Wait for the prompt to finish.";
  return null;
}

/** Asks Paystack about a prompt and records a final answer. */
export async function settlePaystackPrompt(
  admin: any, secret: string, row: { reference: string; amount: number; created_at?: string },
): Promise<{ status: "Pending" | "Completed" | "Failed" }> {
  const res = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(row.reference)}`);
  if (!res.ok || !res.data) return { status: "Pending" };
  const outcome = transactionOutcome(res.data.status);
  if (outcome === "pending") return { status: "Pending" };
  // "Abandoned" also means nobody finished yet: the prompt may still be on the phone.
  if (res.data.status === "abandoned" && row.created_at && Date.now() - new Date(row.created_at).getTime() < PROMPT_ENDS_MS) return { status: "Pending" };
  const reason = String(res.data.gateway_response || res.data.message || "").trim().slice(0, 200) || null;
  const raw = { source: "paystack", id: res.data.id, status: res.data.status, channel: res.data.channel, reason };
  if (outcome === "failed") {
    await settle(admin, row.reference, false, null, null, raw);
    return { status: "Failed" };
  }
  if (String(res.data.currency ?? "").toUpperCase() !== "KES") {
    console.error("[paystack-prompt] paid in another currency:", row.reference, res.data.currency);
    return { status: "Pending" };
  }
  await settle(admin, row.reference, true, fromSubunits(res.data.amount), res.data.fees == null ? null : fromSubunits(res.data.fees), raw);
  return { status: "Completed" };
}
