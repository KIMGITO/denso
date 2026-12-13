// supabase/functions/customer-checkout/index.ts
// Starts a payment prompt for a signed-in customer's own order: M-Pesa (STK push) or
// Airtel Money (USSD push), with the shop's own Daraja or Airtel keys, or through its Paystack
// account when it has none (mpesa-payments/paystackPrompt.ts).
// Actions: pay (method "mpesa" by default, or "airtel") | check (both kinds)

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { handleCors, jsonResponse, errorResponse, enforceRateLimit } from "../shared/cors.ts";
import { needsConfirm } from "../shared/freshSignIn.ts";
import { darajaKeys, isStkAmount, STK_MAX_AMOUNT, stkCallbackUrl, stkPush } from "./daraja.ts";
import { settlePrompt } from "../mpesa-payments/settle.ts";
import { paystackKeyFor, promptEmail, promptProvider, sendPaystackPrompt, type SendResult, settlePaystackPrompt, realEmail } from "../mpesa-payments/paystackPrompt.ts";
import { MAX_AIRTEL_AMOUNT, newReference, pushPayment } from "../airtel-payments/airtel.ts";
import { keysFor, refreshPrompt } from "../airtel-payments/settle.ts";
import { newReference as newPaystackReference } from "../card-payments/paystack.ts";
import { toAirtelMsisdn } from "../airtel-payments/phone.ts";
import { networkOf, normalizeKenyanPhone as toDarajaPhone, promptRefusal } from "../shared/kenyaPhone.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the customer reads after a prompt through Paystack (they never see whose account it is). */
function paystackAnswer(sent: SendResult, name: string, on: string): Response {
  // The order page may offer Paystack's page when this prompt doesn't arrive.
  // With no clear answer the prompt may still arrive, so the page waits for it the same way.
  if (sent.sent || sent.uncertain) return jsonResponse({ success: true, payLink: true });
  return errorResponse(`${name} couldn't send the payment prompt. Check the number is ${on} and try again in a minute.`, 502, "PAYSTACK_REJECTED");
}

/** The shopper's own email (as they gave it), never their login's placeholder address. */
async function accountEmail(admin: any, user: { id: string; email?: string }): Promise<string | null> {
  const { data } = await admin.from("customer_accounts").select("email").eq("id", user.id).maybeSingle();
  return realEmail(data?.email, user.email);
}

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return errorResponse("Please sign in again.", 401, "AUTH_REQUIRED");

    const { action, orderId, phone, method, ported: portedFlag } = await req.json().catch(() => ({}));
    // The customer said their number moved network: the prefix no longer decides (kenyaPhone.ts).
    const ported = portedFlag === true;
    if (typeof orderId !== "string" || !UUID_PATTERN.test(orderId)) {
      return errorResponse("Order not found.", 400);
    }

    // Account holders confirm it's them before money is asked for; guests can't and don't.
    if (action === "pay" && needsConfirm(token, user.app_metadata, Date.now())) {
      // An older page open in a browser shows only this sentence, so it says what to do.
      return errorResponse("Refresh this page, then confirm it's you to pay.", 401, "CONFIRM_NEEDED");
    }

    if (action === "pay" && method === "airtel") {
      const limited = await enforceRateLimit(`checkout:user:${user.id}`, 6, 600);
      if (limited) return limited;

      const msisdn = toAirtelMsisdn(phone);
      if (!msisdn) return errorResponse("Please enter a valid Airtel number, like 0733 123 456.", 400, "BAD_PHONE");
      const wrongNetwork = promptRefusal(msisdn, "airtel", ported);
      if (wrongNetwork) return errorResponse(wrongNetwork, 400, "WRONG_NETWORK");

      const { data: order, error } = await admin.rpc("begin_order_payment", { p_order_id: orderId, p_user_id: user.id });
      if (error) {
        if (error.code === "P0001") return errorResponse(error.message, 409);
        throw error;
      }

      const provider = await promptProvider(admin, order.businessId, "Airtel Money");
      const keys = provider === "own" ? await keysFor(admin, order.businessId) : null;
      const secret = provider === "paystack" ? await paystackKeyFor(admin, order.businessId) : null;
      const email = secret ? await promptEmail(admin, order.businessId, await accountEmail(admin, user)) : null;
      if (!keys && !(secret && email)) {
        return errorResponse("This shop isn't taking Airtel Money online right now. Please pay with M-Pesa.", 409, "METHOD_OFF");
      }

      const amount = Number(order.total);
      if (!Number.isInteger(amount)) {
        return errorResponse("Airtel Money only takes whole shillings, and this order has cents. Please pay with M-Pesa.", 409, "NOT_WHOLE");
      }
      if (amount < 1 || amount > MAX_AIRTEL_AMOUNT) {
        return errorResponse(`Airtel Money takes payments up to Ksh ${MAX_AIRTEL_AMOUNT.toLocaleString()}. Please pay with M-Pesa.`, 409, "AMOUNT_LIMIT");
      }

      // The customer at the order's own branch (the account may have moved to another branch since).
      let customerId: string | null = null;
      const { data: storeCustomer, error: storeError } = await admin.rpc("fn_account_customer", { p_account_id: user.id, p_business_id: order.businessId });
      if (!storeError) {
        customerId = (storeCustomer as string | null) ?? null;
      } else {
        // Database without branch stores yet (before 20261114006).
        const { data: account } = await admin.from("customer_accounts").select("customer_id").eq("id", user.id).maybeSingle();
        customerId = account?.customer_id ?? null;
      }

      // Saved before the prompt goes out, so a quick callback finds it.
      const reference = newReference();
      const { data: row, error: insertError } = await admin.from("airtel_transactions").insert({
        business_id: order.businessId,
        provider: secret ? "paystack" : "airtel",
        reference,
        phone: `254${msisdn}`,
        amount,
        customer_id: customerId,
        online_order_id: orderId,
        description: `Online order #${order.orderNumber}`,
        requested_by: "Website",
        network_hint: networkOf(msisdn),
        ported,
      }).select("id").single();
      if (insertError) throw insertError;

      if (secret && email) {
        await admin.from("online_orders").update({ status: "pending_payment" }).eq("id", orderId).eq("status", "payment_failed");
        const sent = await sendPaystackPrompt(admin, secret, { reference, phone: `254${msisdn}`, amount, email, network: "atl", purpose: "online_order" });
        return paystackAnswer(sent, "Airtel Money", "on Airtel");
      }

      const push = await pushPayment(keys!, msisdn, amount, reference, `Order ${order.orderNumber}`);
      if (!push.accepted) {
        console.error("[customer-checkout] airtel push rejected:", push.detail);
        await admin.from("airtel_transactions")
          .update({ status: "Failed", result_message: `Not sent: ${push.detail ?? "Airtel refused the request"}`, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        return errorResponse("Airtel Money couldn't send the payment prompt. Check the number is on Airtel and try again.", 502, "PUSH_REJECTED");
      }

      await admin.from("online_orders").update({ status: "pending_payment" }).eq("id", orderId).eq("status", "payment_failed");
      return jsonResponse({ success: true });
    }

    if (action === "pay") {
      // Each attempt sends a payment prompt to the number given, so it can't be left unlimited.
      const limited = await enforceRateLimit(`checkout:user:${user.id}`, 6, 600);
      if (limited) return limited;

      const darajaPhone = toDarajaPhone(phone);
      if (!darajaPhone) {
        return errorResponse("Please enter a valid M-Pesa number, like 0712 345 678.", 400);
      }
      const wrongNetwork = promptRefusal(darajaPhone, "mpesa", ported);
      if (wrongNetwork) return errorResponse(wrongNetwork, 400, "WRONG_NETWORK");

      const { data: order, error } = await admin.rpc("begin_order_payment", {
        p_order_id: orderId,
        p_user_id: user.id,
      });
      if (error) {
        // P0001 is a RAISE EXCEPTION written for customers; anything else stays in the logs.
        if (error.code === "P0001") return errorResponse(error.message, 409);
        throw error;
      }

      const provider = await promptProvider(admin, order.businessId, "M-Pesa");
      // The shop's own Daraja app: the money goes to its till, and its token settles the order.
      const mpesaKeys = provider === "own" ? await darajaKeys(admin, order.businessId) : null;
      const secret = provider === "paystack" ? await paystackKeyFor(admin, order.businessId) : null;
      const email = secret ? await promptEmail(admin, order.businessId, await accountEmail(admin, user)) : null;
      if (!mpesaKeys && !(secret && email)) {
        return errorResponse("This shop isn't taking M-Pesa online right now.", 409, "METHOD_OFF");
      }

      // Daraja takes whole shillings only (an order total with cents used to be refused with a
      // misleading "check the number" message).
      const mpesaAmount = Number(order.total);
      if (!Number.isInteger(mpesaAmount)) {
        return errorResponse("M-Pesa only takes whole shillings, and this order has cents. Please ask the shop to adjust the order.", 409, "NOT_WHOLE");
      }
      if (!isStkAmount(mpesaAmount)) {
        return errorResponse(`M-Pesa takes payments from Ksh 1 to Ksh ${STK_MAX_AMOUNT.toLocaleString()}.`, 409, "AMOUNT_LIMIT");
      }
      if (secret && email) {
        // Saved first, so a quick answer finds it.
        const reference = newPaystackReference();
        const { error: recordError } = await admin.rpc("record_order_checkout", {
          p_order_id: orderId, p_checkout_request_id: reference, p_merchant_request_id: reference, p_phone: darajaPhone,
        });
        if (recordError) throw recordError;
        const { error: markError } = await admin.from("mpesa_transactions")
          .update({ provider: "paystack", network_hint: networkOf(darajaPhone), ported }).eq("checkout_request_id", reference);
        if (markError) throw markError;
        const sent = await sendPaystackPrompt(admin, secret, { reference, phone: darajaPhone, amount: mpesaAmount, email, network: "mpesa", purpose: "online_order" });
        return paystackAnswer(sent, "M-Pesa", "on Safaricom");
      }
      const push = await stkPush(mpesaKeys!, darajaPhone, mpesaAmount, `ORDER${order.orderNumber}`, stkCallbackUrl(mpesaKeys!));
      if (!push.accepted) {
        if (push.uncertain) {
          return errorResponse("M-Pesa is slow to answer. Check your phone for the prompt before trying again, so you are not charged twice.", 504, "STK_UNCERTAIN");
        }
        return errorResponse("M-Pesa couldn't send the payment prompt. Check the number is on Safaricom and try again in a minute.", 502, "STK_REJECTED");
      }

      const { error: recordError } = await admin.rpc("record_order_checkout", {
        p_order_id: orderId,
        p_checkout_request_id: push.checkoutRequestId,
        p_merchant_request_id: push.merchantRequestId,
        p_phone: darajaPhone,
      });
      if (recordError) throw recordError;
      // Audit: which network the number looked like, and whether the customer said it moved.
      await admin.from("mpesa_transactions")
        .update({ network_hint: networkOf(darajaPhone), ported })
        .eq("checkout_request_id", push.checkoutRequestId);

      return jsonResponse({ success: true });
    }

    if (action === "check") {
      // Fallback for a callback that never arrived.
      const { data: order, error: orderError } = await admin
        .from("online_orders")
        .select("id, status, order_number")
        .eq("id", orderId)
        .eq("account_id", user.id)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!order) return errorResponse("Order not found.", 404);

      const { data: pending, error: pendingError } = await admin
        .from("mpesa_transactions")
        .select("business_id, checkout_request_id, created_at, amount, provider")
        .eq("online_order_id", orderId)
        .eq("status", "Pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (pendingError) throw pendingError;

      // Same rule as payment-sweep (mpesa-payments/settle.ts): Safaricom's status query settles a
      // prompt whose callback is overdue; a query error or "still processing" changes nothing.
      if (pending?.provider === "paystack") {
        const secret = await paystackKeyFor(admin, pending.business_id);
        if (secret && Date.now() - new Date(pending.created_at).getTime() > 10_000) {
          await settlePaystackPrompt(admin, secret, { reference: pending.checkout_request_id, amount: Number(pending.amount), created_at: pending.created_at })
            .catch((err) => console.error("[customer-checkout] paystack check:", err));
        }
      } else if (pending && Date.now() - new Date(pending.created_at).getTime() > 20_000) {
        const pendingKeys = await darajaKeys(admin, pending.business_id);
        if (pendingKeys) {
          await settlePrompt(admin, pendingKeys, { ...pending, online_order_id: orderId })
            .catch((err) => console.error("[customer-checkout] mpesa check:", err));
        }
      }

      // Airtel prompts for this order: ask Airtel directly, since its callback may be late.
      const { data: airtelPending } = await admin
        .from("airtel_transactions")
        .select("*")
        .eq("online_order_id", orderId)
        .eq("status", "Pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (airtelPending && Date.now() - new Date(airtelPending.created_at).getTime() > 10_000) {
        await refreshPrompt(admin, airtelPending).catch((err) => console.error("[customer-checkout] airtel check:", err));
      }

      const { data: latest, error: latestError } = await admin.from("online_orders").select("status").eq("id", orderId).single();
      if (latestError) throw latestError;
      return jsonResponse({ success: true, status: latest.status });
    }

    return errorResponse("Unknown action.", 400);
  } catch (err: any) {
    console.error("[customer-checkout]", err);
    return errorResponse("The payment service had a problem on our side. Please check your order in a minute before paying again, so you are not charged twice.", 500);
  }
});
