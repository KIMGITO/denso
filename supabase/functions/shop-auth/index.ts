// supabase/functions/shop-auth/index.ts
// Per-company shopper logins (Part C). Each (company, real email) is its own login behind an
// internal alias email, so one email can have a different password at each company and no shop
// learns about the others. Deploy with --no-verify-jwt (callers are signed-out shoppers).
// deno-lint-ignore-file no-explicit-any
import { outsideCallSignal } from "../shared/timeouts.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, jsonResponse, errorResponse, enforceRateLimit, clientIp, corsHeaders } from "../shared/cors.ts";
import { BodyTooLarge, readJson, tooLarge } from "../shared/guard.ts";
import { aliasEmail, normaliseEmail, verifyGoogleIdToken } from "../shared/shopperLogin.ts";
import { Deps, run, Session } from "./logic.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, opts);
const anon = () => createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, opts);
const SHOP_PER_IP = 150;
const SHOP_PER_EMAIL = 15;
const SHOP_GUESTS_PER_IP = 10;
const SHOP_GUESTS_PER_SHOP = 300;
const TEN_MIN_S = 600;
const HOUR_S = 3600;

function sixDigits(): string {
  const limit = Math.floor(0xffffffff / 900000) * 900000;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return String(100000 + (buf[0] % 900000));
}

async function loginEmail(id: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(id);
  return data?.user?.email ?? null;
}

const asSession = (s: any): Session | null => (s?.access_token ? { access_token: s.access_token, refresh_token: s.refresh_token } : null);

const deps: Deps = {
  async tenantKnown(shop) {
    const { data } = await admin.rpc("fn_shop_tenant", { p_slug: shop });
    return !!data;
  },
  async find(shop, email) {
    const { data } = await admin.rpc("shopper_login_find", { p_slug: shop, p_email: email });
    return (data as string | null) ?? null;
  },
  async findGoogle(shop, sub) {
    const { data } = await admin.rpc("shopper_login_find_google", { p_slug: shop, p_sub: sub });
    return (data as string | null) ?? null;
  },
  async createUser(a) {
    const { data, error } = await admin.auth.admin.createUser({
      email: aliasEmail(crypto.randomUUID()), password: a.password, email_confirm: a.confirmed, user_metadata: a.meta,
      // app_metadata: only the server writes it, so an account holder can't call themselves a guest.
      ...(a.guest ? { app_metadata: { guest: true } } : {}),
    });
    if (error || !data.user) throw error ?? new Error("create failed");
    return data.user.id;
  },
  async isConfirmed(id) {
    const { data } = await admin.auth.admin.getUserById(id);
    return !!data?.user?.email_confirmed_at;
  },
  async confirm(id) {
    await admin.auth.admin.updateUserById(id, { email_confirm: true });
  },
  async setPassword(id, password) {
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    return !error;
  },
  async issueCode(id, kind) {
    const email = await loginEmail(id);
    if (!email) return null;
    const code = sixDigits();
    const { data, error } = await admin.rpc("otp_issue", { p_email: normaliseEmail(email), p_type: kind, p_code: code });
    if (error) throw error;
    return data ? code : null;
  },
  async checkCode(id, kind, code, consume) {
    const email = await loginEmail(id);
    if (!email) return false;
    const { data, error } = await admin.rpc("otp_check", { p_email: normaliseEmail(email), p_type: kind, p_code: code, p_consume: consume });
    if (error) throw error;
    return data === true;
  },
  async mail(kind, shop, to, code, name, firstName) {
    const { data: b } = await admin.from("businesses").select("id").eq("website_slug", shop).is("deleted_at", null).maybeSingle();
    if (!b) return;
    const { data: main } = await admin.rpc("fn_company_main", { p_business_id: b.id });
    const res = await fetch(`${URL_}/functions/v1/send-email`, { signal: outsideCallSignal(),
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
      body: JSON.stringify({ to, type: kind, businessId: main ?? b.id, variables: { code, name, ...(firstName ? { first_name: firstName } : {}) } }),
    });
    if (!res.ok) throw new Error(`send-email responded with ${res.status}`);
  },
  async signIn(id, password) {
    const email = await loginEmail(id);
    if (!email) return null;
    const { data, error } = await anon().auth.signInWithPassword({ email, password });
    return error ? null : asSession(data.session);
  },
  async sessionFor(id) {
    const email = await loginEmail(id);
    if (!email) throw new Error("no login");
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const hash = data?.properties?.hashed_token;
    if (error || !hash) throw error ?? new Error("no link");
    const { data: v, error: vErr } = await anon().auth.verifyOtp({ type: "magiclink", token_hash: hash });
    const s = asSession(v?.session);
    if (vErr || !s) throw vErr ?? new Error("no session");
    return s;
  },
  verifyGoogle: (credential, nonce) =>
    verifyGoogleIdToken(credential, { audience: Deno.env.get("GOOGLE_CLIENT_ID") ?? "", nonce, now: Date.now() }),
};

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  try {
    let body: any;
    try {
      body = await readJson(req, 8 * 1024);
    } catch (e) {
      if (e instanceof BodyTooLarge) return tooLarge(corsHeaders);
      return errorResponse("Invalid request.", 400);
    }
    const shop = String(body.shop ?? "").trim().toLowerCase();
    const email = normaliseEmail(String(body.email ?? ""));
    // Per network (many phones share one IP, so it is high) and per shop + email. An unknown IP
    // skips the network limit instead of putting every caller in one bucket.
    const ip = clientIp(req);
    const limited =
      (ip ? await enforceRateLimit(`shop:ip:${ip}`, SHOP_PER_IP, TEN_MIN_S) : null) ||
      // Guests often give no email, so they are limited by network, not all together under "".
      (body.action === "guest"
        ? (ip ? await enforceRateLimit(`shop:guest:${ip}`, SHOP_GUESTS_PER_IP, HOUR_S) : await enforceRateLimit(`shop:guest:${shop}`, SHOP_GUESTS_PER_SHOP, HOUR_S))
        : await enforceRateLimit(`shop:who:${shop}:${email}`, SHOP_PER_EMAIL, HOUR_S));
    if (limited) return limited;
    return jsonResponse(await run(body, deps));
  } catch (err) {
    console.error("[shop-auth] error:", err);
    return errorResponse("Something went wrong. Please try again.", 500);
  }
});
