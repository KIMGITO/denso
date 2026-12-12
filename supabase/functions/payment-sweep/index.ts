// supabase/functions/payment-sweep/index.ts
// Called every 2 minutes by run_payment_sweep (pg_cron, 20261212008). Service key only.
// Deploy with --no-verify-jwt: the Vault key may be an sb_secret_ key, which the JWT gate refuses.
//
// 0. Stored Safaricom callbacks that failed or arrived before their prompt row are processed
//    again (daraja_callback_retry, 20261215001).
// 1. Prompts whose Safaricom callback is overdue are settled from Safaricom's status query, so a
//    paid prompt is recorded within minutes even if the callback is lost and nobody is watching.
// 2. Sandbox tills are registered again: the sandbox short codes (600000...) are shared by every
//    Daraja developer and the last registration wins, so ours is renewed every few minutes.
//    Live tills are registered once by the owner and never touched here.
//    Prompts sent through Paystack (M-Pesa and Airtel) are settled from Paystack's verify, and
//    so are shop cards and payment links nobody is watching (20261231038).
// 3. Paid till prompts no sale used within 30 minutes are recorded as walk-in payments.
// 4. Payments to the platform (platform-pay) still waiting: settled from Paystack's verify, so a
//    paid sign-up or upgrade switches on even if the webhook is lost, and a cancelled one closes
//    (Paystack sends no webhook for that); one Paystack still calls pending after its window
//    (15 min M-Pesa, 30 min card) is closed. run_payment_sweep wakes for these since
//    20261231032. Each change reaches the open checkout through Realtime (20261231016).

// With { "task": "payouts" } (run_paystack_payouts, once a day) it only records what Paystack paid
// out to each business (payouts.ts).

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { isServiceKey } from "../shared/guard.ts";
import { darajaKeys, DarajaKeys } from "../customer-checkout/daraja.ts";
import { PAID_GRACE_SECONDS, registerTill, settleOverduePrompt } from "../mpesa-payments/settle.ts";
import { refreshPrompt } from "../airtel-payments/settle.ts";
import { refreshCardPayment } from "../card-payments/settle.ts";
import { paystackKeyFor } from "../mpesa-payments/paystackPrompt.ts";
import { recordPayouts } from "./payouts.ts";
import { keyEnvironment } from "../card-payments/paystack.ts";
import { attemptWindowMs, settlePlatformReference } from "../platform-pay/settle.ts";
import { paystackKeyAllowed } from "../shared/system.ts";

const MAX_PROMPTS = 50;
const RENEW_SANDBOX_MINUTES = 4;
/** Paystack calls a payment page "abandoned" while the customer is still on it, so links wait. */
const CARD_PAGE_MINUTES = 30;
/** How long a paid Airtel till prompt waits for its sale before it is recorded as a walk-in payment. */
const AIRTEL_TILL_HOLD_MINUTES = 30;
/** A platform payment younger than this is left to the webhook (the person may still be typing the PIN). */
const PLATFORM_SETTLE_AFTER_MS = 45_000;
const MAX_PLATFORM_ATTEMPTS = 40;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST" || !(await isServiceKey(req))) return json({ error: "Not allowed." }, 403);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { task } = await req.json().catch(() => ({})) as { task?: string };
  if (task === "payouts") {
    const { data: connected } = await admin.from("card_payment_secrets").select("business_id");
    const done = { branches: 0, moved: 0, errors: 0 };
    for (const { business_id } of connected ?? []) {
      try {
        const secret = await paystackKeyFor(admin, business_id);
        if (!secret) continue;
        done.moved += await recordPayouts(admin, business_id, secret);
        done.branches++;
      } catch (err) {
        done.errors++;
        console.error("[payment-sweep] payouts", business_id, (err as Error).message);
      }
    }
    console.log("[payment-sweep] payouts", JSON.stringify(done));
    return json(done);
  }

  const keyCache = new Map<string, DarajaKeys | null>();
  const keysFor = async (businessId: string) => {
    if (!keyCache.has(businessId)) keyCache.set(businessId, await darajaKeys(admin, businessId));
    return keyCache.get(businessId)!;
  };

  const out = { prompts: 0, settled: 0, renewed: 0, airtelTill: 0, paystackTill: 0, platform: 0, platformClosed: 0, errors: 0, callbacks: null as unknown };

  // 0. Stored callbacks due for another try.
  const { data: retried, error: retryError } = await admin.rpc("daraja_callback_retry", { p_limit: 100 });
  if (retryError) {
    out.errors++;
    console.error("[payment-sweep] callback retry:", retryError.message);
  } else {
    out.callbacks = retried;
  }

  // 1. Overdue prompts from the last day, newest first: a prompt Safaricom never answers for
  //    can't hold back the ones a customer just paid.
  const now = Date.now();
  const { data: prompts, error } = await admin.from("mpesa_transactions")
    .select("business_id, checkout_request_id, created_at, amount, online_order_id, provider")
    .eq("status", "Pending")
    .not("checkout_request_id", "is", null)
    .lt("created_at", new Date(now - PAID_GRACE_SECONDS * 1000).toISOString())
    .gt("created_at", new Date(now - 86400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_PROMPTS);
  if (error) {
    console.error("[payment-sweep] prompts:", error.message);
    return json({ error: "Couldn't read prompts." }, 500);
  }
  for (const row of prompts ?? []) {
    out.prompts++;
    try {
      const result = await settleOverduePrompt(admin, row, keysFor);
      if (result.status !== "Pending") out.settled++;
    } catch (err) {
      out.errors++;
      console.error("[payment-sweep]", row.checkout_request_id, (err as Error).message);
    }
  }

  // 1b. The same for Airtel prompts sent through Paystack, and for cards and payment links.
  const waiting = async (table: string, pending: string, olderThanMs: number, only: [string, string]) => {
    const { data, error: readError } = await admin.from(table).select("*")
      .eq("status", pending).eq(only[0], only[1])
      .lt("created_at", new Date(now - olderThanMs).toISOString())
      .gt("created_at", new Date(now - 86400_000).toISOString())
      .order("created_at", { ascending: false }).limit(MAX_PROMPTS);
    if (readError) {
      out.errors++;
      console.error("[payment-sweep]", table, readError.message);
    }
    return data ?? [];
  };
  const others = [
    ...(await waiting("airtel_transactions", "Pending", PAID_GRACE_SECONDS * 1000, ["provider", "paystack"]))
      .map((row) => async () => (await refreshPrompt(admin, row)) !== "Pending"),
    ...(await waiting("card_payments", "pending", CARD_PAGE_MINUTES * 60_000, ["channel", "online"]))
      .map((row) => async () => (await refreshCardPayment(admin, row)).status !== "pending"),
  ];
  for (const settle of others) {
    out.prompts++;
    try {
      if (await settle()) out.settled++;
    } catch (err) {
      out.errors++;
      console.error("[payment-sweep] paystack", (err as Error).message);
    }
  }

  // 2. Sandbox tills registered earlier: register again so test payments keep arriving.
  const { data: tills } = await admin.from("mpesa_settings")
    .select("business_id, till_number, registered_at")
    .not("registered_at", "is", null)
    .lt("registered_at", new Date(now - RENEW_SANDBOX_MINUTES * 60_000).toISOString());
  for (const t of tills ?? []) {
    try {
      const keys = await keysFor(t.business_id);
      if (!keys || keys.environment !== "sandbox") continue;
      const result = await registerTill(admin, keys, t.till_number ?? "", "Automatic");
      if (result.ok) out.renewed++;
      else console.error("[payment-sweep] renew", t.business_id, result.detail);
    } catch (err) {
      out.errors++;
      console.error("[payment-sweep] renew", t.business_id, (err as Error).message);
    }
  }

  // 3. Airtel Money paid at the till that no sale used within 30 minutes: recorded as a
  //    walk-in payment so the money is never lost (20261219002).
  const { data: swept, error: sweepError } = await admin.rpc("fn_airtel_till_sweep", { p_minutes: AIRTEL_TILL_HOLD_MINUTES });
  if (sweepError) {
    out.errors++;
    console.error("[payment-sweep] airtel till:", sweepError.message);
  } else {
    out.airtelTill = Number(swept ?? 0);
  }

  // M-Pesa till prompts paid through Paystack, the same way.
  const { data: psSwept, error: psSweepError } = await admin.rpc("fn_paystack_till_sweep", { p_minutes: AIRTEL_TILL_HOLD_MINUTES });
  if (psSweepError) {
    out.errors++;
    console.error("[payment-sweep] paystack till:", psSweepError.message);
  } else {
    out.paystackTill = Number(psSwept ?? 0);
  }

  // 4. Payments to the platform still waiting.
  const platformKey = Deno.env.get("PLATFORM_PAYSTACK_SECRET_KEY") ?? "";
  if (keyEnvironment(platformKey) && paystackKeyAllowed(platformKey)) {
    const { data: attempts, error: attemptError } = await admin.from("platform_checkouts")
      .select("reference, channel, created_at")
      .eq("status", "pending")
      .lt("created_at", new Date(now - PLATFORM_SETTLE_AFTER_MS).toISOString())
      .gt("created_at", new Date(now - 86400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(MAX_PLATFORM_ATTEMPTS);
    if (attemptError) {
      out.errors++;
      console.error("[payment-sweep] platform:", attemptError.message);
    }
    for (const a of attempts ?? []) {
      try {
        const { status } = await settlePlatformReference(admin, platformKey, a.reference);
        if (status === "paid") out.platform++;
        const over = now - new Date(a.created_at).getTime() > attemptWindowMs(a.channel);
        if (status === "pending" && over) {
          await admin.rpc("platform_attempt_failed", { p_reference: a.reference, p_reason: "No payment within the time allowed" });
          out.platformClosed++;
        }
      } catch (err) {
        out.errors++;
        console.error("[payment-sweep] platform", a.reference, (err as Error).message);
      }
    }
  }

  console.log("[payment-sweep]", JSON.stringify(out));
  return json(out);
});
