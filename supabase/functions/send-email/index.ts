// Emails that must go straight away, not through the queue:
//   * verification_code / password_reset: from auth-otp only (service key). The code is in this
//     request and is never stored; the log row (fn_email_log_direct) has no code.
//   * customer_message: a bulk message staff send (communication.send), with the customer's
//     opt-out checked.
// Invitations and the account-ready email are queued by the database now (20261223001); an older
// app that still asks for them here gets "queued" back and nothing is sent twice.
// Deploy: npx supabase functions deploy send-email --no-verify-jwt
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { contactAllowed, enforceRateLimit, requirePermission } from "../shared/cors.ts";
import { safeEqual } from "../shared/guard.ts";
import { sendMail } from "../shared/mailer.ts";
import { renderEmail } from "../shared/email/render.ts";
import type { Platform, Shop } from "../shared/email/types.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_FAILED = 500;
const HTTP_UNAVAILABLE = 503;
const MESSAGE_MAX = 5000;
const MAIL_LIMIT_PER_HOUR = 30;
const HOUR_S = 3600;
/** Codes are 6 digits (20261219001). */
// Six digits: matches "482913", rejects "48291" and "abc123".
// https://regex101.com/?regex=%5E%5Cd%7B6%7D%24&testString=482913
const CODE = /^\d{6}$/;
// A plain email address: matches "a@b.co", rejects "a@b" and "a b@c.d".
// https://regex101.com/?regex=%5E%5B%5E%40%5Cs%5D%2B%40%5B%5E%40%5Cs%5D%2B%5C.%5B%5E%40%5Cs%5D%2B%24&testString=a%40b.co
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// The "Bearer " prefix: matches "Bearer " in "Bearer abc", nothing in "abc".
// https://regex101.com/?regex=%5EBearer%5Cs%2B&flags=i&testString=Bearer%20abc
const BEARER = /^Bearer\s+/i;

const QUEUED_ELSEWHERE = new Set(["invitation", "welcome"]);
const CODE_KINDS: Readonly<Record<string, string>> = { verification_code: "verification_code", signup: "verification_code", password_reset: "password_reset" };

interface Body {
  to?: string;
  type?: string;
  businessId?: string;
  purpose?: string;
  variables?: Record<string, unknown>;
}

const reply = (data: Record<string, unknown>, status: number = HTTP_OK): Response =>
  new Response(JSON.stringify(data), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });

function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function log(admin: SupabaseClient, kind: string, businessId: string | null, to: string, subject: string, ok: boolean, providerId?: string, error?: string): Promise<void> {
  const { error: logError } = await admin.rpc("fn_email_log_direct", {
    p_kind: kind, p_business_id: businessId, p_to: to, p_subject: subject, p_ok: ok,
    p_provider_id: providerId ?? null, p_error: error ?? null,
  });
  if (logError) console.warn("[send-email] log failed:", logError.message);
}

/** The recipient's own first name, when the caller knows it (render.ts prefers it to splitting the name). */
const firstNameOf = (vars: Record<string, unknown>): Record<string, string> =>
  typeof vars.first_name === "string" && vars.first_name.trim() ? { to_first_name: vars.first_name.trim() } : {};

/** Builds, sends and logs one email. */
async function deliver(admin: SupabaseClient, kind: string, to: string, businessId: string | null, payload: Record<string, unknown>, toName: string): Promise<Response> {
  const [{ data: platform }, { data: shop }] = await Promise.all([
    admin.rpc("fn_email_platform"),
    businessId ? admin.rpc("fn_email_shop", { p_business_id: businessId }) : Promise.resolve({ data: null }),
  ]);
  const { data: override } = await admin.from("email_template_overrides").select("subject, preheader, heading, intro, button_label, note")
    .eq("kind", kind).filter("business_id", businessId ? "eq" : "is", businessId ?? null).maybeSingle();
  const email = renderEmail({
    kind,
    identity: businessId ? "business" : "platform",
    payload,
    toName,
    shop: shop as Shop | null,
    platform: platform as Platform | null,
    override,
    links: { downloads: { android: "", windows: "", linux: "", page: "" } },
  });
  const sent = await sendMail({
    to, subject: email.subject, html: email.html, text: email.text, fromName: email.fromName, replyTo: email.replyTo, kind,
    domain: businessId ? (shop as Shop | null)?.sendingDomain : undefined,
  });
  await log(admin, kind, businessId, to, email.subject, sent.ok, sent.id, sent.error);
  if (sent.ok) return reply({ success: true, messageId: sent.id });
  console.error("[send-email] not sent:", sent.error);
  return reply({ success: false, error: "Email could not be sent. Please try again later." }, HTTP_UNAVAILABLE);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return reply({ success: false, error: "Invalid JSON payload" }, HTTP_BAD_REQUEST);
  }
  const type = String(body.type || "");
  const to = String(body.to || "").trim().toLowerCase();
  const vars = body.variables ?? {};
  if (QUEUED_ELSEWHERE.has(type)) return reply({ success: true, queued: true });
  if (!EMAIL.test(to)) return reply({ success: false, error: "Recipient 'to' email is required" }, HTTP_BAD_REQUEST);

  const bearer = (req.headers.get("Authorization") || "").replace(BEARER, "").trim();
  const isBackend = safeEqual(bearer, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const admin = adminClient();

  try {
    if (CODE_KINDS[type]) {
      // Only auth-otp can send codes, so nobody can mail a code they chose.
      if (!isBackend) return reply({ success: false, error: "This email can't be sent from here." }, HTTP_FORBIDDEN);
      const code = String(vars.code ?? "");
      if (!CODE.test(code)) return reply({ success: false, error: "The code is missing." }, HTTP_BAD_REQUEST);
      return await deliver(admin, CODE_KINDS[type], to, null, { code, ...firstNameOf(vars) }, String(vars.name ?? ""));
    }

    if (type === "shopper_code" || type === "shopper_reset") {
      // Shop-auth only (service key): the code goes out in the shop's name.
      if (!isBackend) return reply({ success: false, error: "This email can't be sent from here." }, HTTP_FORBIDDEN);
      const code = String(vars.code ?? "");
      const businessId = String(body.businessId || "");
      if (!CODE.test(code) || !businessId) return reply({ success: false, error: "The code or shop is missing." }, HTTP_BAD_REQUEST);
      return await deliver(admin, type, to, businessId, { code, ...firstNameOf(vars) }, String(vars.name ?? ""));
    }

    if (type === "customer_message") {
      const businessId = String(body.businessId || "");
      if (!businessId) return reply({ success: false, error: "Choose a shop first." }, HTTP_BAD_REQUEST);
      if (!isBackend) {
        const user = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
          global: { headers: { Authorization: `Bearer ${bearer}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: { user: me } } = await user.auth.getUser(bearer);
        if (!me) return reply({ success: false, error: "Your session has expired. Please log in again." }, HTTP_UNAUTHORIZED);
        const forbidden = await requirePermission(req, businessId, "communication.send");
        if (forbidden) return forbidden;
        const limited = await enforceRateLimit(`mail:${me.id}`, MAIL_LIMIT_PER_HOUR, HOUR_S);
        if (limited) return limited;
      }
      if (!(await contactAllowed(businessId, null, to, body.purpose))) return reply({ success: false, optedOut: true });
      return await deliver(admin, "customer_message", to, businessId,
        { body: String(vars.body ?? "").slice(0, MESSAGE_MAX) }, String(vars.name ?? ""));
    }

    return reply({ success: false, error: "This email can't be sent from here." }, HTTP_FORBIDDEN);
  } catch (err) {
    console.error("[send-email] failed:", (err as Error).message);
    return reply({ success: false, error: "Email could not be sent. Please try again later." }, HTTP_FAILED);
  }
});
