// supabase/functions/platform-webhook/index.ts
// Paystack calls this when a payment to the PLATFORM finishes (subscription, add-on, maintenance).
// Deploy with --no-verify-jwt and set it as the webhook URL on the platform's Paystack account:
//   <project>/functions/v1/platform-webhook
// The body must be signed with PLATFORM_PAYSTACK_SECRET_KEY. The amount is never taken from the
// body: the payment is checked with Paystack, then settled by platform_settle_paystack, which
// ignores repeats and keeps any payment it can't match to a charge as "Unlinked" for an admin.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { BodyTooLarge, ipAllowed, MAX_CALLBACK_BYTES, readText, securityEvent, tooLarge } from "../shared/guard.ts";
import { fromSubunits, keyEnvironment, paystack, signatureMatches, transactionOutcome } from "../card-payments/paystack.ts";
import { paystackReason, saveCardIfAsked } from "../platform-pay/settle.ts";
import { paystackKeyAllowed } from "../shared/system.ts";

const OK_STATUS = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_ALLOWED = 405;
const SERVER_ERROR = 500;
const MAX_REFERENCE = 100;

// Paystack's signature: HMAC-SHA512 as 128 hex characters. Matches "a1b2…" (128 of them); rejects "abc".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B128%7D%24&flags=i&testString=abc
const SIGNATURE = /^[0-9a-f]{128}$/i;

const ok = () => new Response("ok", { status: OK_STATUS });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: NOT_ALLOWED });

  const secret = Deno.env.get("PLATFORM_PAYSTACK_SECRET_KEY") ?? "";
  if (!keyEnvironment(secret) || !paystackKeyAllowed(secret)) return new Response("Not set up", { status: SERVER_ERROR });

  if (!SIGNATURE.test(req.headers.get("x-paystack-signature") || "")) {
    await securityEvent("bad_signature", "platform-webhook", req);
    return new Response("Invalid signature", { status: UNAUTHORIZED });
  }
  if (!ipAllowed(req, "PAYSTACK_ALLOWED_IPS")) {
    await securityEvent("ip_not_allowed", "platform-webhook", req);
    return new Response("Forbidden", { status: FORBIDDEN });
  }

  let raw: string;
  try {
    raw = await readText(req, MAX_CALLBACK_BYTES);
  } catch (e) {
    if (e instanceof BodyTooLarge) {
      await securityEvent("too_large", "platform-webhook", req);
      return tooLarge();
    }
    return new Response("Bad request", { status: BAD_REQUEST });
  }
  if (!(await signatureMatches(secret, raw, req.headers.get("x-paystack-signature")))) {
    await securityEvent("bad_signature", "platform-webhook", req);
    return new Response("Invalid signature", { status: UNAUTHORIZED });
  }

  let event: { data?: { reference?: unknown } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: BAD_REQUEST });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    const reference = event?.data?.reference;
    if (typeof reference !== "string" || !reference || reference.length > MAX_REFERENCE) return ok();

    const verify = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`);
    if (!verify.ok || !verify.data) throw new Error(`verify failed: ${verify.message}`);
    const outcome = transactionOutcome(verify.data.status);
    // "abandoned" is a page still open (platform-pay/settle.ts): the checkout and the sweep decide that one.
    if (outcome === "pending" || verify.data.status === "abandoned") return ok();
    if (outcome === "failed") {
      await admin.rpc("platform_attempt_failed", { p_reference: reference, p_reason: paystackReason(verify.data) });
      return ok();
    }

    // Which of our channels it was: an M-Pesa STK push, or anything else (card).
    const channel = verify.data.channel === "mobile_money" ? "mpesa" : "card";
    const { error } = await admin.rpc("platform_settle_paystack", {
      p_reference: reference,
      p_amount: fromSubunits(verify.data.amount),
      p_provider_fee: fromSubunits(verify.data.fees ?? 0),
      p_channel: channel,
      p_currency: String(verify.data.currency || "").toUpperCase(),
      p_paystack_id: String(verify.data.id ?? ""),
    });
    if (error) throw error;
    await saveCardIfAsked(admin, reference, verify.data);
    return ok();
  } catch (err) {
    // A 500 makes Paystack try again later, so a passing outage doesn't lose the payment.
    console.error("[platform-webhook]", err);
    return new Response("Error", { status: SERVER_ERROR });
  }
});
