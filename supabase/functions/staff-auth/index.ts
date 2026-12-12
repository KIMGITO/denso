// supabase/functions/staff-auth/index.ts
// Sign in and sign up with Google in the staff app (web, Android, desktop). The Google ID token
// is checked here, never by Supabase's Google provider, so users.verified_email stays the only
// proof of an email. Deploy with --no-verify-jwt (callers are signed out).
// Rules: docs/adr/0001-google-sign-in-staff-app.md.
//
// Secrets: GOOGLE_CLIENT_ID (web client, also used by shop-auth; Android tokens carry it too),
// GOOGLE_DESKTOP_CLIENT_ID + GOOGLE_DESKTOP_CLIENT_SECRET (desktop "Desktop app" client).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, corsHeaders, enforceRateLimit, errorResponse, handleCors, jsonResponse } from "../shared/cors.ts";
import { BodyTooLarge, readJson, tooLarge } from "../shared/guard.ts";
import { verifyGoogleIdToken } from "../shared/shopperLogin.ts";
import { outsideCallSignal } from "../shared/timeouts.ts";
import { Deps, run, Session } from "./logic.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, opts);
const anon = () => createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, opts);
const PER_IP = 150;
const PER_EMAIL = 20;
const TEN_MIN_S = 600;
const HOUR_S = 3600;
const KIB = 1024;
const BODY_KIB = 8;
const BODY_LIMIT = BODY_KIB * KIB;
const BAD_REQUEST = 400;
const SERVER_ERROR = 500;
const TOKEN_URL = "https://oauth2.googleapis.com/token";

const audiences = (): string[] =>
  [Deno.env.get("GOOGLE_CLIENT_ID"), Deno.env.get("GOOGLE_DESKTOP_CLIENT_ID")].filter((v): v is string => !!v);

const asSession = (s: { access_token?: string; refresh_token?: string } | null | undefined): Session | null =>
  s?.access_token && s.refresh_token ? { access_token: s.access_token, refresh_token: s.refresh_token } : null;

const deps: Deps = {
  verifyGoogle: (credential, nonce) => verifyGoogleIdToken(credential, { audience: audiences(), nonce, now: Date.now() }),
  async exchangeCode({ code, codeVerifier, redirectUri }) {
    const id = Deno.env.get("GOOGLE_DESKTOP_CLIENT_ID");
    const secret = Deno.env.get("GOOGLE_DESKTOP_CLIENT_SECRET");
    if (!id || !secret) throw new Error("desktop Google client not set");
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      signal: outsideCallSignal(),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, code_verifier: codeVerifier, redirect_uri: redirectUri, client_id: id, client_secret: secret, grant_type: "authorization_code",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.id_token !== "string") throw new Error(`token exchange failed (${res.status})`);
    return data.id_token;
  },
  async emailAllowed(email) {
    return !(await enforceRateLimit(`staff-google:email:${email}`, PER_EMAIL, HOUR_S));
  },
  async find(email) {
    const { data, error } = await admin.rpc("staff_google_find", { p_email: email });
    if (error) throw error;
    return data ? { id: String(data.id), verified: data.verified === true, customer: data.customer === true } : null;
  },
  async createUser({ email, password, meta }) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
    if (error || !data.user) throw error ?? new Error("create failed");
    return data.user.id;
  },
  async setPassword(id, password) {
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    return !error;
  },
  async finish(id, sub, scrub) {
    const { error } = await admin.rpc("staff_google_finish", { p_auth_user_id: id, p_sub: sub, p_scrub: scrub });
    if (error) throw error;
  },
  async sessionFor(id) {
    const { data: u } = await admin.auth.admin.getUserById(id);
    const email = u?.user?.email;
    if (!email) throw new Error("no login");
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const hash = data?.properties?.hashed_token;
    if (error || !hash) throw error ?? new Error("no link");
    const { data: v, error: vErr } = await anon().auth.verifyOtp({ type: "magiclink", token_hash: hash });
    const s = asSession(v?.session);
    if (vErr || !s) throw vErr ?? new Error("no session");
    return s;
  },
};

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  try {
    let body: Record<string, unknown>;
    try {
      const raw: unknown = await readJson(req, BODY_LIMIT);
      body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    } catch (e) {
      if (e instanceof BodyTooLarge) return tooLarge(corsHeaders);
      return errorResponse("Invalid request.", BAD_REQUEST);
    }
    // Per network (high: many phones share one IP). An unknown IP skips it rather than putting
    // every caller in one bucket. The per-email limit runs once Google has named the email.
    const ip = clientIp(req);
    const limited = ip ? await enforceRateLimit(`staff-google:ip:${ip}`, PER_IP, TEN_MIN_S) : null;
    if (limited) return limited;
    return jsonResponse(await run(body, deps));
  } catch (err) {
    console.error("[staff-auth] error:", err);
    return errorResponse("Something went wrong. Please try again.", SERVER_ERROR);
  }
});
