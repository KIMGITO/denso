// supabase/functions/card-webhook/index.ts
// Paystack calls this when a payment finishes: a card, a payment link, or an M-Pesa or Airtel
// prompt sent through Paystack. Each business has its own Paystack account, so the reference
// finds the business, and that business's secret key must have signed the body. The amount isn't
// taken from the body: the payment is checked with Paystack and settled by settle_paystack_card or
// settle_paystack_prompt, which ignore repeats.
//
// Set this URL as the webhook on each Paystack dashboard: <project>/functions/v1/card-webhook

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { BodyTooLarge, ipAllowed, MAX_CALLBACK_BYTES, readText, securityEvent, tooLarge } from "../shared/guard.ts";
import { cardDetails, fromSubunits, paidMethod, paystack, signatureMatches, transactionOutcome } from "../card-payments/paystack.ts";
import { feeOf } from "../card-payments/settle.ts";
import { paystackKeyFor, settlePaystackPrompt } from "../mpesa-payments/paystackPrompt.ts";
import { findPayment } from "./findPayment.ts";

const ok = () => new Response("ok", { status: 200 });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // Paystack always signs (HMAC-SHA512, 128 hex characters). Anything else is turned away
  // before the database is touched.
  if (!/^[0-9a-f]{128}$/i.test(req.headers.get("x-paystack-signature") || "")) {
    await securityEvent("bad_signature", "card-webhook", req);
    return new Response("Invalid signature", { status: 401 });
  }
  // Optional: Paystack's published webhook IPs, comma-separated (unset = any IP).
  if (!ipAllowed(req, "PAYSTACK_ALLOWED_IPS")) {
    await securityEvent("ip_not_allowed", "card-webhook", req);
    return new Response("Forbidden", { status: 403 });
  }

  let raw: string;
  try {
    raw = await readText(req, MAX_CALLBACK_BYTES);
  } catch (e) {
    if (e instanceof BodyTooLarge) {
      await securityEvent("too_large", "card-webhook", req);
      return tooLarge();
    }
    return new Response("Bad request", { status: 400 });
  }
  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    const data = event?.data ?? {};
    // Online payments carry our reference; reader payments carry the payment request code.
    const candidates = [data.reference, data.request_code, data.offline_reference, data.metadata?.reference]
      .filter((v) => typeof v === "string" && v.length > 0 && v.length < 100);
    if (candidates.length === 0) return ok();

    const found = await findPayment(admin, candidates);
    // Not ours (another app on the same Paystack account): nothing to do, and Paystack stops retrying.
    if (!found) return ok();
    const { row } = found;

    const secret = await paystackKeyFor(admin, row.business_id);
    if (!secret) {
      // Ours, but Paystack was disconnected while it waited. An error makes Paystack try again for
      // days, so the payment is recorded if the key comes back.
      const waiting = found.kind === "card" ? row.status === "pending" : row.status === "Pending";
      if (!waiting) return ok();
      console.error("[card-webhook] no Paystack key for a waiting payment:", row.id);
      return new Response("No key", { status: 500 });
    }
    if (!(await signatureMatches(secret, raw, req.headers.get("x-paystack-signature")))) {
      console.warn("[card-webhook] signature mismatch for", row.id);
      await securityEvent("bad_signature", "card-webhook", req);
      return new Response("Invalid signature", { status: 401 });
    }
    // Proof for the setup screen that Paystack reaches us (Settings > Paystack, "Payment updates").
    await admin.from("card_payment_settings").update({ last_webhook_at: new Date().toISOString() }).eq("business_id", row.business_id);

    if (found.kind !== "card") {
      if (row.status === "Completed") return ok();
      await settlePaystackPrompt(admin, secret, { reference: found.kind === "mpesa" ? row.checkout_request_id : row.reference, amount: Number(row.amount), created_at: row.created_at });
      return ok();
    }
    // A card reader payment may be settled before its fee is known: its transaction is read below.
    const readerCharge = row.channel !== "online" && event.event === "charge.success" && typeof data.reference === "string";
    if (row.status === "success" && !readerCharge) return ok();

    let success: boolean | null = null;
    let amount: number | null = null;
    let card = cardDetails(data);
    let providerRef: string | null = row.provider_reference;
    let reason: string | null = null;
    let fee: number | null = null;
    let method = "Card";

    if (row.channel === "online") {
      const verify = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(row.reference)}`);
      if (!verify.ok || !verify.data) throw new Error(`verify failed: ${verify.message}`);
      const outcome = transactionOutcome(verify.data.status);
      if (outcome === "pending") return ok();
      success = outcome === "success" && String(verify.data.currency || "KES").toUpperCase() === row.currency;
      amount = fromSubunits(verify.data.amount);
      fee = feeOf(verify.data);
      method = paidMethod(verify.data);
      card = cardDetails(verify.data);
      providerRef = String(verify.data.id ?? providerRef ?? "");
      reason = verify.data.gateway_response ?? null;
    } else {
      const verify = await paystack(secret, "GET", `/paymentrequest/verify/${encodeURIComponent(row.provider_reference)}`);
      if (!verify.ok || !verify.data) throw new Error(`paymentrequest verify failed: ${verify.message}`);
      if (verify.data.paid === true || verify.data.status === "success") {
        success = true;
        amount = fromSubunits(verify.data.amount);
        if (!card.last4) card = cardDetails(verify.data);
        if (readerCharge) {
          const charge = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(data.reference)}`);
          if (charge.ok && transactionOutcome(charge.data?.status) === "success") {
            fee = feeOf(charge.data);
            // Payouts list the reader's own reference, not ours.
            await admin.from("card_payments").update({ charge_reference: data.reference }).eq("id", row.id);
          }
        }
        if (fee === null) console.warn("[card-webhook] paystack_fee_missing", row.reference);
      } else if (event.event === "charge.failed" || event.event === "paymentrequest.failed") {
        success = false;
        reason = data.gateway_response ?? "Card was declined";
      } else {
        return ok();
      }
    }

    const { error } = await admin.rpc("settle_paystack_card", {
      p_reference: row.reference,
      p_success: success,
      p_amount_paid: amount,
      p_fee: fee,
      p_provider_reference: providerRef,
      p_card_brand: card.brand,
      p_card_last4: card.last4,
      p_paid_method: method,
      p_failure_reason: reason,
      p_raw: { source: "webhook", event: event.event },
    });
    if (error) throw error;
    return ok();
  } catch (err) {
    // A 500 makes Paystack try again later, so a passing outage doesn't lose the payment.
    console.error("[card-webhook]", err);
    return new Response("Error", { status: 500 });
  }
});
