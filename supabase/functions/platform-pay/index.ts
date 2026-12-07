// supabase/functions/platform-pay/index.ts
// A company owner pays the platform (subscription, add-on, maintenance) through OUR Paystack
// account. The amount is worked out in the database and cannot be changed from the app:
//   start   {chargeId, channel: "mpesa" | "card" | "wallet", phone?}
//           M-Pesa: an STK push goes to the phone. Card: Paystack's own page (returns its URL).
//           Wallet: the same card page with Apple Pay switched on; Chrome offers cards saved in
//           Google Pay there (Paystack has no Google Pay channel in Kenya). Fees as card.
//   cancel  {reference}   stops waiting for a payment Paystack says is not paid, so the owner can
//           change add-ons or try another way at once.
//   status  {reference}   asks Paystack whether it was paid and settles it (the webhook does the
//           same; whichever comes first wins, repeats are ignored).
// The customer pays Paystack's fee on top: see fn_platform_fee. Sign-up and upgrade charges are
// switched on when settled (20261231013); renewals and maintenance wait for a platform admin.
// Secret: PLATFORM_PAYSTACK_SECRET_KEY (sk_test_ or sk_live_).

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { enforceRateLimit, errorResponse, handleCors, jsonResponse } from "../shared/cors.ts";
import { normalizeKenyanPhone, promptRefusal, providerByPrefix } from "../shared/kenyaPhone.ts";
import { fromSubunits, keyEnvironment, newReference, paystack, toSubunits, transactionOutcome } from "../card-payments/paystack.ts";

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;
const CONFLICT = 409;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
const UNAVAILABLE = 503;
const START_LIMIT = 20;
const START_WINDOW_SECONDS = 3600;

// A UUID. Matches "0b6e1c1a-5d3e-4c2f-9a41-3f2d8e7b6a10"; rejects "not-a-uuid".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&flags=i&testString=0b6e1c1a-5d3e-4c2f-9a41-3f2d8e7b6a10
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Our payment reference (newReference): capital letters and digits. Matches "KKM1A2B3C4D5E"; rejects "kk-1".
// https://regex101.com/?regex=%5E%5BA-Z0-9%5D%7B8%2C40%7D%24&testString=KKM1A2B3C4D5E
const REFERENCE = /^[A-Z0-9]{8,40}$/;
// The word "Bearer " in front of a token. Matches "Bearer abc123"; rejects "abc123".
// https://regex101.com/?regex=%5EBearer%5Cs%2B&flags=i&testString=Bearer%20abc123
const BEARER = /^Bearer\s+/i;
// http or https only, for the page Paystack sends the customer back to. Matches "https:"; rejects "javascript:".
// https://regex101.com/?regex=%5Ehttps%3F%3A%24&testString=https%3A
const WEB_PROTOCOL = /^https?:$/;

type Choice = "mpesa" | "card" | "wallet";
const CHOICES: Readonly<Record<string, Choice>> = { mpesa: "mpesa", card: "card", wallet: "wallet" };
/** What Paystack's page offers for each choice. */
const PAGE_CHANNELS: Readonly<Record<"card" | "wallet", string[]>> = { card: ["card"], wallet: ["card", "apple_pay"] };

function adminClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/** Settles one reference from what Paystack says, never from what the app says. */
async function settle(admin: ReturnType<typeof adminClient>, secret: string, reference: string): Promise<string> {
  const { data: row } = await admin.from("platform_checkouts").select("status, channel").eq("reference", reference).maybeSingle();
  if (!row) return "unknown";
  if (row.status !== "pending") return row.status;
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

/** Paystack sends the customer back only to the site that asked, never to another address. */
function safeCallback(req: Request, returnUrl: unknown): string | undefined {
  const origin = req.headers.get("Origin");
  if (typeof returnUrl !== "string" || !origin) return undefined;
  try {
    const url = new URL(returnUrl);
    return url.origin === origin && WEB_PROTOCOL.test(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;
  try {
    const secret = Deno.env.get("PLATFORM_PAYSTACK_SECRET_KEY") ?? "";
    if (!keyEnvironment(secret)) {
      return errorResponse("Online payment isn't set up yet. Please pay us another way for now.", UNAVAILABLE, "NOT_CONFIGURED");
    }
    const body = await req.json().catch(() => ({}));
    const admin = adminClient();
    const token = (req.headers.get("Authorization") || "").replace(BEARER, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return errorResponse("Please sign in again.", UNAUTHORIZED, "AUTH_REQUIRED");

    /** The charge, only when this person owns its company (or, for a sign-up, started it). */
    const ownCharge = async (chargeId: unknown) => {
      if (typeof chargeId !== "string" || !UUID.test(chargeId)) return null;
      const { data: charge } = await admin.from("platform_charges").select("id, tenant_id, status, kind").eq("id", chargeId).maybeSingle();
      if (!charge) return null;
      const { data: owns } = await admin.rpc("fn_platform_charge_owner_check", { p_charge_id: charge.id, p_user: user.id });
      return owns === true ? charge : null;
    };
    /** The attempt behind a reference, only when it is this person's. */
    const ownAttempt = async (reference: unknown) => {
      if (typeof reference !== "string" || !REFERENCE.test(reference)) return null;
      const { data: row } = await admin.from("platform_checkouts").select("charge_id, status").eq("reference", reference).maybeSingle();
      return row && (await ownCharge(row.charge_id)) ? { reference, status: row.status as string } : null;
    };

    if (body.action === "start") {
      const limited = await enforceRateLimit(`platform-pay:user:${user.id}`, START_LIMIT, START_WINDOW_SECONDS);
      if (limited) return limited;
      const charge = await ownCharge(body.chargeId);
      if (!charge) return errorResponse("That charge wasn't found.", NOT_FOUND);
      if (charge.status !== "open") return errorResponse("That charge isn't waiting for payment.", CONFLICT);
      const choice = CHOICES[String(body.channel)];
      if (!choice) return errorResponse("Choose M-Pesa, card or Google Pay / Apple Pay.", BAD_REQUEST);
      const channel: "mpesa" | "card" = choice === "mpesa" ? "mpesa" : "card";
      let phone: string | null = null;
      if (channel === "mpesa") {
        phone = normalizeKenyanPhone(body.phone);
        const refusal = promptRefusal(body.phone, "mpesa", false);
        if (!phone || refusal) return errorResponse(refusal ?? "Enter a Safaricom number like 0712 345 678.", BAD_REQUEST);
        if (providerByPrefix(phone) !== "mpesa") return errorResponse("Use a Safaricom (M-Pesa) number.", BAD_REQUEST);
      }
      if (!user.email) return errorResponse("Add an email address to your account to pay.", BAD_REQUEST, "EMAIL_REQUIRED");

      const reference = newReference();
      const { data: attempt, error } = await admin.rpc("platform_start_attempt", {
        p_charge_id: charge.id, p_channel: channel, p_phone: phone, p_reference: reference, p_user: user.id,
      });
      if (error) return errorResponse(error.message, CONFLICT);

      const amount = Number(attempt.amount);
      const common = {
        email: user.email, amount: toSubunits(amount), currency: "KES", reference,
        metadata: { purpose: "platform", charge_id: charge.id },
      };
      const callbackUrl = safeCallback(req, body.returnUrl);
      const init = channel === "mpesa"
        ? await paystack(secret, "POST", "/charge", { ...common, mobile_money: { phone: `+${phone}`, provider: "mpesa" } })
        : await paystack(secret, "POST", "/transaction/initialize", {
          ...common, channels: PAGE_CHANNELS[choice === "wallet" ? "wallet" : "card"], ...(callbackUrl ? { callback_url: callbackUrl } : {}),
        });
      if (!init.ok) {
        await admin.rpc("platform_attempt_failed", { p_reference: reference });
        console.error("[platform-pay] Paystack refused:", init.message);
        return errorResponse(`Paystack didn't start the payment: ${init.message}`, BAD_GATEWAY, "PAYSTACK_REFUSED");
      }
      const url = channel === "card" ? String(init.data?.authorization_url ?? "") : "";
      if (url) await admin.rpc("platform_attempt_url", { p_reference: reference, p_url: url });
      return jsonResponse({
        success: true, reference, channel, amount, price: Number(attempt.price_part), fee: Number(attempt.fee),
        authorizationUrl: url || null, message: channel === "mpesa" ? "Check your phone and enter your M-Pesa PIN." : null,
      });
    }

    if (body.action === "status") {
      const attempt = await ownAttempt(body.reference);
      if (!attempt) return errorResponse("Unknown payment.", NOT_FOUND);
      const status = await settle(admin, secret, attempt.reference);
      return jsonResponse({ success: true, status });
    }

    if (body.action === "cancel") {
      const attempt = await ownAttempt(body.reference);
      if (!attempt) return errorResponse("Unknown payment.", NOT_FOUND);
      // Paystack has the last word: money that already arrived is settled, never thrown away.
      const status = await settle(admin, secret, attempt.reference);
      if (status === "pending") {
        await admin.rpc("platform_attempt_failed", { p_reference: attempt.reference });
        return jsonResponse({ success: true, status: "failed" });
      }
      return jsonResponse({ success: true, status });
    }

    return errorResponse("Unknown action.", BAD_REQUEST);
  } catch (err) {
    console.error("[platform-pay]", err);
    return errorResponse("Something went wrong. Please try again.", SERVER_ERROR);
  }
});
