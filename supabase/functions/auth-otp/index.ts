// supabase/functions/auth-otp/index.ts
// Server-only OTP lifecycle for email verification and password recovery.
// Codes are generated, stored and checked here and are never returned to the client.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  bumpRateLimit, clearRateLimit, clientIp, corsHeaders, enforceRateLimit, errorResponse, handleCors, jsonResponse, peekRateLimit,
} from "../shared/cors.ts";
import { BodyTooLarge, readJson, tooLarge } from "../shared/guard.ts";

const OTP_TYPES = ["signup", "password_reset"];
const MIN_PASSWORD_LENGTH = 8;
const COOLDOWN_SECONDS = 45;
const SEND_TIMEOUT_MS = 15000;
// Send limits count emails that really went out, so an email outage or a repeat tap inside the
// 45 s wait (which sends nothing) can't use them up.
const SEND_PER_EMAIL = 6;
const HOUR_S = 3600;
const TEN_MIN_S = 600;
// Per network, not per app. Many phones share one IP (mobile carriers in Kenya put whole areas
// behind one address), so these are high: they stop a script, not a busy shop or office.
const SEND_PER_IP = 60;
const REQUESTS_PER_IP = 300;
const CHECKS_PER_IP = 150;
const CHECKS_PER_EMAIL = 60;
// Platform-wide cap on sign-up and reset emails, a cost guard only.
const SEND_PER_DAY = 3000;
const DAY_S = 86400;
const PER_EMAIL_FULL = (wait: string) =>
  `You've asked for ${SEND_PER_EMAIL} codes for this email in the last hour. Use the newest code we sent ` +
  `(check spam too), or ask for another in ${wait}.`;
const PER_IP_FULL = (wait: string) =>
  `Many codes have been asked for from this network in the last few minutes. Please try again in ${wait}.`;
const ALL_FULL = (wait: string) => `We're sending a lot of emails right now. Please try again in ${wait}.`;
const CHECKS_FULL = (wait: string) => `Too many code checks in a short time. Please try again in ${wait}.`;
// After this many failed sends within BREAKER_WINDOW_S, stop calling the provider for the rest of it.
const BREAKER_FAILS = 3;
const BREAKER_WINDOW_S = 60;
const BREAKER_KEY = "otp:mail:fail";
const MAIL_SLOW = "Email is slow right now. Please wait a minute, then ask for a new code.";
const INVALID_CODE = "Invalid or expired code. Please check it or request a new one.";

const UINT32_MAX = 0xffffffff;
const CODE_MIN = 100000;
const CODE_COUNT = 900000;
const SAMPLE_LIMIT = Math.floor(UINT32_MAX / CODE_COUNT) * CODE_COUNT;
const KIB = 1024;
const BODY_LIMIT = 8 * KIB;
const BAD_REQUEST = 400;
const SERVER_ERROR = 500;

/** A 6-digit code. Rejection sampling keeps all 900000 codes equally likely. */
function generateOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] >= SAMPLE_LIMIT ? generateOtp() : String(CODE_MIN + (buf[0] % CODE_COUNT));
}

async function dispatchEmail(to: string, type: string, variables: Record<string, unknown>) {
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify({ to, type, variables, user: true }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`send-email responded with ${res.status}`);
}

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;

  try {
    let body: Record<string, unknown>;
    try {
      const raw: unknown = await readJson(req, BODY_LIMIT);
      body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    } catch (e) {
      if (e instanceof BodyTooLarge) return tooLarge(corsHeaders);
      return errorResponse("Invalid request.", BAD_REQUEST);
    }

    const action = String(body.action ?? "");
    const type = String(body.type ?? "");
    const { code, password } = body;
    const email = String(body.email || "").trim().toLowerCase();

    if (!email || !email.includes("@")) {
      return errorResponse("Please enter a valid email address.", BAD_REQUEST);
    }

    // Per-code guess limits live in otp_check (5 tries a code). These stop one source probing
    // many accounts. Every limit is per email or per network; "" (IP unknown) skips the network
    // limit so unknown callers never share one bucket. Each refusal says how long to wait.
    const ip = clientIp(req);
    if (!ip) console.warn("[auth-otp] no client IP header; network limits skipped for this request");
    // Asking for codes and checking codes are limited apart, so guessing at someone's address
    // can't lock them out of asking for a code, and sending fails closed if the limiter is down.
    const limited = action === "send"
      ? (ip ? await enforceRateLimit(`otp:req:ip:${ip}`, REQUESTS_PER_IP, TEN_MIN_S, true, PER_IP_FULL) : null) ||
        (ip ? await peekRateLimit(`otp:send:ip:${ip}`, SEND_PER_IP, TEN_MIN_S, true, PER_IP_FULL) : null) ||
        (await peekRateLimit(`otp:send:email:${email}`, SEND_PER_EMAIL, HOUR_S, true, PER_EMAIL_FULL)) ||
        (await peekRateLimit(`otp:send:all`, SEND_PER_DAY, DAY_S, true, ALL_FULL))
      : (ip ? await enforceRateLimit(`otp:check:ip:${ip}`, CHECKS_PER_IP, TEN_MIN_S, false, CHECKS_FULL) : null) ||
        (await enforceRateLimit(`otp:check:email:${email}`, CHECKS_PER_EMAIL, HOUR_S, false, CHECKS_FULL));
    if (limited) return limited;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const checkCode = async (otpType: string, consume: boolean): Promise<boolean> => {
      const { data, error } = await supabase.rpc("otp_check", {
        p_email: email,
        p_type: otpType,
        p_code: String(code || ""),
        p_consume: consume,
      });
      if (error) throw error;
      return data === true;
    };

    // ── SEND ─────────────────────────────────────────────────────────────
    // Responds the same whether or not the account exists, so emails can't be enumerated.
    if (action === "send") {
      if (!OTP_TYPES.includes(type)) return errorResponse("Invalid request.", BAD_REQUEST);

      // The provider has failed several times in a row: answer at once instead of waiting 15 s
      // on each tap. Same reply for every address, so nothing about accounts is given away.
      if ((await peekRateLimit(BREAKER_KEY, BREAKER_FAILS, BREAKER_WINDOW_S)) !== null) {
        return jsonResponse({ success: false, error: MAIL_SLOW, retryIn: BREAKER_WINDOW_S });
      }

      // Same shape for every address, so nothing says whether an account exists.
      const accepted = { success: true, retryIn: COOLDOWN_SECONDS };

      const { data: found, error: lookupErr } = await supabase.rpc("otp_lookup_user", { p_email: email });
      if (lookupErr) throw lookupErr;
      const account = Array.isArray(found) ? found[0] : found;
      if (!account) return jsonResponse(accepted);

      // An inbox already proven needs no sign-up code (a second "Create account" with the
      // same email must not mail its owner). Same reply, so nothing is given away.
      if (type === "signup") {
        const { data: profile } = await supabase
          .from("users")
          .select("verified_email")
          .eq("auth_user_id", account.auth_user_id)
          .maybeSingle();
        if (String(profile?.verified_email || "").trim().toLowerCase() === email) {
          return jsonResponse(accepted);
        }
      }

      // One step in the database decides: only one of any simultaneous requests gets to send.
      const otp = generateOtp();
      const { data: wait, error: issueErr } = await supabase.rpc("otp_issue_wait", {
        p_email: email,
        p_type: type,
        p_code: otp,
      });
      if (issueErr) throw issueErr;
      if (typeof wait !== "number") throw new Error("otp_issue_wait gave an unexpected answer");
      // A code went out less than a minute ago: it is still good, so no second email.
      if (wait > 0) return jsonResponse({ success: true, retryIn: wait });

      try {
        await dispatchEmail(email, type === "signup" ? "verification_code" : "password_reset", {
          code: otp,
          name: String(body.name || "").trim() || account.user_name || "User",
        });
      } catch (mailErr) {
        // Not sent: free the slot so trying again works now instead of after the wait.
        console.error("[auth-otp] email not sent:", (mailErr as Error).message);
        await bumpRateLimit(BREAKER_KEY, BREAKER_WINDOW_S);
        await supabase.rpc("otp_release", { p_email: email, p_type: type, p_code: otp });
        return jsonResponse({ success: false, error: "We could not send the email. Please try again in a minute." });
      }
      await clearRateLimit(BREAKER_KEY);
      if (ip) await bumpRateLimit(`otp:send:ip:${ip}`, TEN_MIN_S);
      await bumpRateLimit(`otp:send:email:${email}`, HOUR_S);
      await bumpRateLimit(`otp:send:all`, DAY_S);
      return jsonResponse(accepted);
    }

    // ── PHONE CHECK (before a staff sign-up) ─────────────────────────────
    // The owner's rule (2026-12-12): a taken phone stops the sign-up with a clear message and
    // nothing is saved. handle_new_user refuses it too (20261231034); this lets the app say why.
    // Limited like code checks (per network and per email).
    if (action === "phone_check") {
      const phone = String(body.phone ?? "").trim();
      if (!phone) return jsonResponse({ success: true, taken: false });
      const { data: taken, error: phoneErr } = await supabase.rpc("staff_phone_taken", { p_phone: phone });
      if (phoneErr) throw phoneErr;
      return jsonResponse({ success: true, taken: taken === true });
    }

    // ── VERIFY SIGNUP ────────────────────────────────────────────────────
    if (action === "verify_signup") {
      if (!(await checkCode("signup", true))) {
        return jsonResponse({ success: false, error: INVALID_CODE });
      }

      const { error: confirmErr } = await supabase.rpc("otp_confirm_signup", { p_email: email });
      if (confirmErr) throw confirmErr;

      // The "account ready" email is queued by the database when the email is confirmed
      // (users.verified_email, 20261223001), so it isn't sent from here.
      return jsonResponse({ success: true });
    }

    // ── VERIFY RESET ─────────────────────────────────────────────────────
    // Keeps the code valid so that reset_password can re-check it in the next step.
    if (action === "verify_reset") {
      const valid = await checkCode("password_reset", false);
      return jsonResponse(valid ? { success: true } : { success: false, error: INVALID_CODE });
    }

    // ── RESET PASSWORD ───────────────────────────────────────────────────
    if (action === "reset_password") {
      if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
        return jsonResponse({
          success: false,
          error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        });
      }
      if (!(await checkCode("password_reset", false))) {
        return jsonResponse({ success: false, error: INVALID_CODE });
      }

      const { data: found, error: lookupErr } = await supabase.rpc("otp_lookup_user", { p_email: email });
      if (lookupErr) throw lookupErr;
      const account = Array.isArray(found) ? found[0] : found;
      if (!account) return jsonResponse({ success: false, error: INVALID_CODE });

      const { error: updateErr } = await supabase.auth.admin.updateUserById(account.auth_user_id, { password });
      if (updateErr) {
        console.error("[auth-otp] password update failed:", updateErr);
        return jsonResponse({
          success: false,
          error: "This password could not be used. Please choose a different one.",
        });
      }

      await checkCode("password_reset", true);

      // Inbox proven: mark verified, sign out old sessions, drop claims made with the old password.
      const { error: afterErr } = await supabase.rpc("otp_after_password_reset", {
        p_auth_user_id: account.auth_user_id,
      });
      if (afterErr) console.error("[auth-otp] post-reset cleanup failed:", afterErr);
      return jsonResponse({ success: true });
    }

    return errorResponse("Invalid request.", BAD_REQUEST);
  } catch (err: unknown) {
    console.error("[auth-otp] Critical error:", err);
    return errorResponse("Something went wrong. Please try again.", SERVER_ERROR);
  }
});
