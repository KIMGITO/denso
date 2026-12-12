// supabase/functions/platform-pay/renew.ts
// One automatic renewal (20261231037): the daily job run_subscription_renewals made the charge
// and calls platform-pay {action: "renew", charge_id} with the service key. This charges the
// company's saved card (a Paystack authorization) for it. Paystack's own record decides:
// "success" is settled now (the webhook may come too; repeats are ignored); anything else
// (declined, an OTP or bank page needed, no answer) is one failed try, which the database
// counts and tells the owner about, with Pay now.

import { type PaystackResult, toSubunits } from "../card-payments/paystack.ts";
import { paystackReason, type SettleResult } from "./settle.ts";

export type RpcResult = { data: unknown; error: { message: string } | null };

export interface RenewDeps {
  rpc(name: string, args: Record<string, unknown>): Promise<RpcResult>;
  paystack(method: "POST", path: string, body: unknown): Promise<PaystackResult>;
  settle(reference: string): Promise<SettleResult>;
  newReference(): string;
}

export interface RenewResult {
  status: "paid" | "failed" | "pending" | "unknown" | "skipped";
  reason: string | null;
}

interface RenewalCard {
  charge_id: string;
  status: string;
  authorization_code: string;
  email: string;
}

function isRenewalCard(value: unknown): value is RenewalCard {
  const v = value as Partial<RenewalCard> | null;
  return !!v && typeof v.authorization_code === "string" && typeof v.email === "string" && typeof v.status === "string";
}

export async function renewCharge(deps: RenewDeps, chargeId: string): Promise<RenewResult> {
  const { data: card } = await deps.rpc("platform_renewal_card", { p_charge_id: chargeId });
  if (!isRenewalCard(card)) return { status: "skipped", reason: "No saved card or auto-renew is off." };
  if (card.status !== "open") return { status: "skipped", reason: "The charge is not waiting for payment." };

  const reference = deps.newReference();
  const { data: attempt, error } = await deps.rpc("platform_start_attempt", {
    p_charge_id: chargeId, p_channel: "card", p_phone: null, p_reference: reference, p_user: null,
    p_auto: true, p_save_card: false,
  });
  if (error || !attempt) return { status: "skipped", reason: error?.message ?? "No attempt started." };
  const amount = Number((attempt as { amount: unknown }).amount);

  const fail = async (reason: string): Promise<RenewResult> => {
    await deps.rpc("platform_attempt_failed", { p_reference: reference, p_reason: reason });
    return { status: "failed", reason };
  };
  let res: PaystackResult;
  try {
    res = await deps.paystack("POST", "/transaction/charge_authorization", {
      email: card.email, amount: toSubunits(amount), authorization_code: card.authorization_code,
      reference, currency: "KES", metadata: { purpose: "platform", charge_id: chargeId, renewal: true },
    });
  } catch {
    return fail("Paystack did not answer in time");
  }
  if (!res.ok) return fail(res.message || "Paystack refused the charge");
  const status = String((res.data as { status?: unknown } | null)?.status ?? "");
  if (status === "success") {
    const settled = await deps.settle(reference);
    return { status: settled.status, reason: settled.reason };
  }
  if (status === "failed") return fail(paystackReason(res.data) ?? "The card was declined");
  return fail(`The card needs the owner (${status || "no answer"}): pay once by hand`);
}
