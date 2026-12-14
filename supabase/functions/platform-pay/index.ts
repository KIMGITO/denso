// supabase/functions/platform-pay/index.ts
// A company owner pays the platform (subscription, add-on, maintenance) through OUR Paystack
// account. The amount is worked out in the database and cannot be changed from the app:
//   start   {chargeId, channel: "mpesa" | "card" | "wallet", phone?}
//           M-Pesa: an STK push goes to the phone. Card: Paystack's own page (returns its URL).
//           Wallet: the same card page with Apple Pay switched on; Chrome offers cards saved in
//           Google Pay there (Paystack has no Google Pay channel in Kenya). Fees as card.
//   cancel  {reference}   stops waiting for a payment Paystack says is not paid, so the owner can
//           change add-ons or try another way at once.
//   status  {reference}   asks Paystack whether it was paid and settles it (the webhook and
//           payment-sweep do the same; whichever comes first wins, repeats are ignored).
//           Returns Paystack's reason when it failed ("Request cancelled by user").
// Paystack only calls the webhook when money arrives, never for a cancelled prompt, so the
// checkout screen asks "status" every few seconds while it waits (usePlatformCheckout) and also
// follows platform_checkouts through Realtime.
// An M-Pesa prompt can take Paystack a while (it waits on Safaricom): that call gets 60 s, and a
// call that times out leaves the payment waiting instead of failing it, because the prompt may
// still reach the phone.
//   renew   {charge_id}   service key only (the daily job run_subscription_renewals): charges
//           the saved card for one renewal charge (renew.ts).
//   receipt {paymentId}    the PDF receipt of one payment, drawn by the same code as the email's
//           attachment (fn_platform_receipt_doc). Owner or platform admin; the database checks.
//   remove_card {tenantId} the owner removes the saved card; it is also deactivated at Paystack.
// start takes saveCard: true for a card payment the owner wants to renew automatically with; the
// card is kept after settling only when Paystack says it can be reused (saveCardIfAsked).
// The customer pays Paystack's fee on top: see fn_platform_fee. Sign-up, upgrade and subscription
// charges are switched on when settled (20261231013, 20261231037); add-ons and maintenance wait
// for a platform admin.
// Secret: PLATFORM_PAYSTACK_SECRET_KEY (sk_test_ or sk_live_).

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { enforceRateLimit, errorResponse, handleCors, jsonResponse } from "../shared/cors.ts";
import { normalizeKenyanPhone, promptRefusal, providerByPrefix } from "../shared/kenyaPhone.ts";
import { keyEnvironment, newReference, paystack, toSubunits } from "../card-payments/paystack.ts";
import { settlePlatformReference } from "./settle.ts";
import { renewCharge } from "./renew.ts";
import { safeEqual } from "../shared/guard.ts";
import { paystackKeyAllowed } from "../shared/system.ts";
import { MPESA_CHARGE_TIMEOUT_MS } from "../shared/timeouts.ts";
import { documentFilename, documentPdf } from "../shared/email/pdf.ts";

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

/** Calls the database as the signed-in person, so it checks who they are. */
function asPerson(token: string) {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
  });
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
    const body = await req.json().catch(() => ({}));
    const token = (req.headers.get("Authorization") || "").replace(BEARER, "");

    // Needs no Paystack: works even while online payment is switched off.
    if (body.action === "receipt") {
      if (typeof body.paymentId !== "string" || !UUID.test(body.paymentId)) return errorResponse("Unknown payment.", BAD_REQUEST);
      const { data, error } = await asPerson(token).rpc("owner_payment_receipt", { p_payment_id: body.paymentId });
      if (error || !data?.doc) return errorResponse(error?.message ?? "There is no receipt for that payment.", NOT_FOUND);
      const pdf = documentPdf(data.doc, { name: data.platform?.name }, "platform");
      return jsonResponse({ success: true, filename: documentFilename(data.doc), pdf: encodeBase64(pdf) });
    }

    const secret = Deno.env.get("PLATFORM_PAYSTACK_SECRET_KEY") ?? "";
    // Live never takes an sk_test_ key: a pretend payment must not unlock a real company.
    if (!keyEnvironment(secret) || !paystackKeyAllowed(secret)) {
      return errorResponse("Online payment isn't set up yet. Please pay us another way for now.", UNAVAILABLE, "NOT_CONFIGURED");
    }
    const admin = adminClient();

    // The daily renewal job, with the service key; never an owner's sign-in.
    if (body.action === "renew") {
      if (!safeEqual(token, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))) {
        return errorResponse("Not allowed.", UNAUTHORIZED, "AUTH_REQUIRED");
      }
      if (typeof body.charge_id !== "string" || !UUID.test(body.charge_id)) return errorResponse("Unknown charge.", BAD_REQUEST);
      const result = await renewCharge({
        rpc: async (name, args) => {
          const { data, error } = await admin.rpc(name, args);
          return { data, error: error ? { message: error.message } : null };
        },
        paystack: (method, path, payload) => paystack(secret, method, path, payload),
        settle: (reference) => settlePlatformReference(admin, secret, reference),
        newReference,
      }, body.charge_id);
      console.log("[platform-pay] renew", body.charge_id, result.status, result.reason ?? "");
      return jsonResponse({ success: true, ...result });
    }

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
      // Switched off in the Console. The database refuses too; it stores Google and Apple Pay as card.
      const { data: ways } = await admin.rpc("platform_pay_ways");
      if (ways && ways[choice] === false) return errorResponse("That way of paying is switched off.", CONFLICT, "WAY_OFF");
      // Plans and add-ons are paid by card and the card is kept for renewals (owner, 2026-12-14),
      // unless cards are switched off in the Console.
      const keepsCard = charge.kind !== "maintenance" && ways?.card !== false;
      if (keepsCard && choice !== "card") return errorResponse("Pay for your plan by card, so it can renew.", CONFLICT, "CARD_ONLY");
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
        p_auto: false, p_save_card: channel === "card" && (keepsCard || body.saveCard === true),
      });
      if (error) return errorResponse(error.message, CONFLICT);

      const amount = Number(attempt.amount);
      const common = {
        email: user.email, amount: toSubunits(amount), currency: "KES", reference,
        metadata: { purpose: "platform", charge_id: charge.id },
      };
      const callbackUrl = safeCallback(req, body.returnUrl);
      const waiting = {
        success: true, reference, channel, amount, price: Number(attempt.price_part), fee: Number(attempt.fee),
        expiresAt: attempt.expires_at ?? null,
      };
      let init;
      try {
        init = channel === "mpesa"
          ? await paystack(secret, "POST", "/charge",
            { ...common, mobile_money: { phone: `+${phone}`, provider: "mpesa" } }, MPESA_CHARGE_TIMEOUT_MS)
          : await paystack(secret, "POST", "/transaction/initialize", {
            ...common, channels: PAGE_CHANNELS[choice === "wallet" ? "wallet" : "card"], ...(callbackUrl ? { callback_url: callbackUrl } : {}),
          });
      } catch (err) {
        // No answer in time. An M-Pesa prompt may still arrive, so the payment keeps waiting
        // (the sweep and the webhook settle or close it). A card page we never got is retried.
        console.error("[platform-pay] Paystack did not answer:", (err as Error).message);
        if (channel === "mpesa") {
          return jsonResponse({
            ...waiting, authorizationUrl: null, uncertain: true,
            message: "Paystack is slow to answer. If no prompt reaches your phone within a minute, tap \"No prompt?\" and try again.",
          });
        }
        await admin.rpc("platform_attempt_failed", { p_reference: reference, p_reason: "Paystack did not answer in time" });
        return errorResponse("Paystack didn't answer in time. Please try again.", BAD_GATEWAY, "PAYSTACK_TIMEOUT");
      }
      // Paystack answered, but the charge itself failed at once (wrong number, M-Pesa not
      // switched on for the account): its own words say why.
      const refusedNow = init.ok && init.data?.status === "failed";
      if (!init.ok || refusedNow) {
        const why = refusedNow
          ? String(init.data?.message || init.data?.gateway_response || init.data?.display_text || "the payment was refused")
          : init.message;
        await admin.rpc("platform_attempt_failed", { p_reference: reference, p_reason: why });
        console.error("[platform-pay] Paystack refused:", init.status, why);
        return errorResponse(`Paystack didn't start the payment: ${why}`, BAD_GATEWAY, "PAYSTACK_REFUSED");
      }
      const url = channel === "card" ? String(init.data?.authorization_url ?? "") : "";
      if (url) await admin.rpc("platform_attempt_url", { p_reference: reference, p_url: url });
      return jsonResponse({
        ...waiting, authorizationUrl: url || null,
        message: channel === "mpesa"
          ? String(init.data?.display_text || "Check your phone and enter your M-Pesa PIN.")
          : null,
      });
    }

    if (body.action === "status") {
      const attempt = await ownAttempt(body.reference);
      if (!attempt) return errorResponse("Unknown payment.", NOT_FOUND);
      const { status, reason } = await settlePlatformReference(admin, secret, attempt.reference);
      return jsonResponse({ success: true, status, reason });
    }

    if (body.action === "cancel") {
      const attempt = await ownAttempt(body.reference);
      if (!attempt) return errorResponse("Unknown payment.", NOT_FOUND);
      // Paystack has the last word: money that already arrived is settled, never thrown away.
      const { status, reason } = await settlePlatformReference(admin, secret, attempt.reference);
      if (status === "pending") {
        await admin.rpc("platform_attempt_failed", { p_reference: attempt.reference, p_reason: "Cancelled by you" });
        return jsonResponse({ success: true, status: "failed", reason: "Cancelled by you" });
      }
      return jsonResponse({ success: true, status, reason });
    }

    // Older apps only: the app now calls owner_unlink_card, which keeps the card linkable 30 days.
    if (body.action === "remove_card") {
      if (typeof body.tenantId !== "string" || !UUID.test(body.tenantId)) return errorResponse("Unknown company.", BAD_REQUEST);
      // As the owner (their own sign-in): the database checks they own the company.
      const { data: code, error } = await asPerson(token).rpc("owner_remove_card", { p_tenant_id: body.tenantId });
      if (error) return errorResponse(error.message, CONFLICT);
      if (typeof code === "string" && code) {
        // Our side is already removed; a Paystack hiccup here only leaves an unused authorization.
        const res = await paystack(secret, "POST", "/customer/deactivate_authorization", { authorization_code: code })
          .catch((err) => ({ ok: false, message: (err as Error).message }));
        if (!res.ok) console.error("[platform-pay] deactivate_authorization:", res.message);
      }
      return jsonResponse({ success: true });
    }

    return errorResponse("Unknown action.", BAD_REQUEST);
  } catch (err) {
    console.error("[platform-pay]", err);
    return errorResponse("Something went wrong. Please try again.", SERVER_ERROR);
  }
});
