// supabase/functions/shared/cors.ts
// Shared CORS utilities for all Denso POS edge functions

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { safeEqual } from "./guard.ts";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, DELETE",
};

/** Returns a preflight response if this is an OPTIONS request, otherwise null. */
export function handleCors(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

/** Returns a JSON response with CORS headers attached. */
export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Returns a structured error response with CORS headers. */
export function errorResponse(message: string, status = 500, code?: string): Response {
  return new Response(
    JSON.stringify({ success: false, error: message, ...(code ? { code } : {}) }),
    {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }
  );
}


export async function verifyUserMembership(
  req: Request,
  businessId: string
): Promise<{ userId?: string; role?: string; errorResponse?: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      errorResponse: errorResponse(
        "Authorization header is required.",
        401,
        "AUTH_REQUIRED"
      ),
    };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("[cors] Missing SUPABASE_URL or SUPABASE_ANON_KEY env vars");
    return {
      errorResponse: errorResponse(
        "Server configuration error.",
        500,
        "SERVER_CONFIG_ERROR"
      ),
    };
  }

  const rawToken = authHeader.replace(/^Bearer\s+/i, "").trim();

  // 1. Backend callers (cron jobs, other edge functions) use the service role key.
  //    The anon key is public and never proves identity, so it falls through to the JWT check.
  if (safeEqual(rawToken, serviceRoleKey)) {
    return { userId: "service_role", role: "Owner" };
  }

  // 2. User JWT validation
  try {
    const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user },
      error: authError,
    } = await supabaseUserClient.auth.getUser(rawToken);

    if (authError || !user) {
      return {
        errorResponse: errorResponse(
          "Your session has expired. Please log in again to continue.",
          401,
          "SESSION_EXPIRED"
        ),
      };
    }

    // Verify business membership using the user's authenticated client.
    // RLS on business_memberships allows users to read only their own records.
    const { data: membership, error: memError } = await supabaseUserClient
      .from("business_memberships")
      .select("id, role")
      .eq("business_id", businessId)
      .eq("user_id", user.id)
      .eq("status", "Active")
      .maybeSingle();

    if (memError) {
      return {
        errorResponse: membershipFailure(memError),
      };
    }

    if (!membership) {
      return {
        errorResponse: errorResponse(
          "Permission Denied: You are not an active member of this business.",
          403,
          "NOT_A_MEMBER"
        ),
      };
    }

    return { userId: user.id, role: membership.role };
  } catch (err: any) {
    console.error("[cors] verifyUserMembership exception:", err);
    return {
      errorResponse: errorResponse(
        "Could not verify your access. Please try again.",
        500,
        "AUTH_EXCEPTION"
      ),
    };
  }
}

/**
 * Creates an authenticated Supabase client using the user's JWT from the
 * Authorization header and the anon key. All queries go through RLS.
 * Use this instead of a service-role client whenever possible.
 */
/** The caller's token from "Authorization: Bearer ...". Pass it to auth.getUser(token): with no
 *  argument getUser() reads this client's own (empty) session and always says "not signed in". */
export function bearerToken(req: Request): string {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

export function createUserClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const signedOut = () => errorResponse("You are signed out. Please sign in again.", 401, "session_revoked");

/** The answer for a permission check that errored: a refused session is "signed out", not a fault. */
export function permissionFailure(error: { code?: string }): Response {
  if (error.code === "session_revoked") return signedOut();
  console.error("[cors] Permission check failed:", error.code);
  return errorResponse("We couldn't check your access. Please try again.", 500, "PERMISSION_CHECK_ERROR");
}

export function sessionRefusal(r: { data: unknown; error: { code?: string } | null }): Response | null {
  return r.data === false || r.error?.code === "session_revoked" ? signedOut() : null;
}

/** A membership read that errored: a refused session (idle, signed out) is "signed out", not a fault. */
export function membershipFailure(error: { code?: string }): Response {
  if (error.code === "session_revoked") return signedOut();
  console.error("[cors] Membership check error:", error.code);
  return errorResponse("Permission check failed. Please try again.", 500, "MEMBERSHIP_CHECK_ERROR");
}

/** For staff functions that act with the service key after auth.getUser: refuse an idle session. */
export async function requireLiveSession(req: Request): Promise<Response | null> {
  return sessionRefusal(await createUserClient(req).rpc("session_is_live"));
}

/** Returns a 403 response unless the caller's role holds one of these permissions, or null to continue. */
export async function requirePermission(
  req: Request,
  businessId: string,
  ...permissions: string[]
): Promise<Response | null> {
  const { data, error } = await createUserClient(req).rpc("has_permission", {
    p_business_id: businessId,
    p_permissions: permissions,
  });
  if (error) return permissionFailure(error);
  return data === true ? null : errorResponse("Your role does not allow this.", 403, "FORBIDDEN");
}

/**
 * Returns a 429 response once a key exceeds its limit for the window, or null to continue.
 * A limiter outage must not take the app down, so errors are logged and the request proceeds.
 */
/**
 * Whether a bulk message may go to this number or address, given the customer's choices.
 * Messages with no purpose, such as a receipt a customer asked for, aren't affected.
 */
export async function contactAllowed(
  businessId: string,
  phone: string | null,
  email: string | null,
  purpose: unknown,
): Promise<boolean> {
  if (purpose !== "service" && purpose !== "promotion") return true;
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await admin.rpc("fn_contact_allowed", {
    p_business_id: businessId,
    p_phone: phone,
    p_email: email,
    p_purpose: purpose,
  });
  if (error) {
    // Not being able to check must not message someone who opted out.
    console.error("[contact-allowed] Check failed:", error.message);
    return false;
  }
  return data === true;
}

// A dotted IPv4 address. Matches "41.90.12.7"; rejects "41.90.12" and "2c0f:fe38::1".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C3%7D%28%5C.%5Cd%7B1%2C3%7D%29%7B3%7D%24&testString=41.90.12.7
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
// IPv4 ranges that belong to a proxy or a private network, never to the person.
// Matches "10.0.0.1", "172.20.1.1", "100.64.0.9"; rejects "41.90.12.7".
// https://regex101.com/?regex=%5E%28127%5C.%7C10%5C.%7C192%5C.168%5C.%7C172%5C.%281%5B6-9%5D%7C2%5Cd%7C3%5B01%5D%29%5C.%7C169%5C.254%5C.%7C100%5C.%286%5B4-9%5D%7C%5B7-9%5D%5Cd%7C1%5B01%5D%5Cd%7C12%5B0-7%5D%29%5C.%7C0%5C.%29&testString=10.0.0.1
const PRIVATE_V4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.)/;
const IPV6_GROUPS = 8;
const IPV6_GROUPS_KEPT = 4;
const IPV4_MAPPED = "::ffff:";

/** One key per network: IPv4 as is, IPv6 by its /64 (one home or phone gets a whole /64). */
function ipBucket(raw: string): string {
  let ip = raw.trim().toLowerCase();
  if (ip.startsWith(IPV4_MAPPED) && ip.includes(".")) ip = ip.slice(IPV4_MAPPED.length);
  if (IPV4.test(ip)) return PRIVATE_V4.test(ip) ? "" : ip;
  if (!ip.includes(":")) return "";
  if (ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return "";
  const [head, tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = [...left, ...Array(Math.max(0, IPV6_GROUPS - left.length - right.length)).fill("0"), ...right];
  return full.slice(0, IPV6_GROUPS_KEPT).map((g) => g || "0").join(":") + "::/64";
}

/**
 * The caller's network, for per-IP limits, or "" when it can't be known. On hosted Supabase,
 * Cloudflare sets cf-connecting-ip from the connection (a caller can't forge it). Without it,
 * the first X-Forwarded-For entry is used (a caller can write it, so per-email limits back it up).
 * x-real-ip is not used: on hosted Supabase it can be a proxy, which would put every user in
 * one bucket. "" means "skip the per-IP limit": an unknown IP must never become a shared bucket.
 */
export function clientIp(req: Request): string {
  const cf = ipBucket(req.headers.get("cf-connecting-ip") || "");
  if (cf) return cf;
  return ipBucket((req.headers.get("x-forwarded-for") || "").split(",")[0]);
}

const MINUTE_S = 60;
const HOUR_S = 3600;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;
const LIMITER_DOWN = "Please try again in a moment.";

/** "45 seconds", "1 minute", "12 minutes", "about 2 hours". */
export function waitText(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < MINUTE_S) return `${s} second${s === 1 ? "" : "s"}`;
  if (s < HOUR_S) {
    const m = Math.ceil(s / MINUTE_S);
    return `${m} minute${m === 1 ? "" : "s"}`;
  }
  const h = Math.round(s / HOUR_S);
  return `about ${h} hour${h === 1 ? "" : "s"}`;
}

/** A 429 that says why and for how long. `retryIn` lets the app count down. */
export function tooManyResponse(message: string, retryIn: number): Response {
  const wait = Math.max(1, Math.ceil(retryIn));
  return new Response(
    JSON.stringify({ success: false, error: message, code: "RATE_LIMITED", retryIn: wait }),
    { status: HTTP_TOO_MANY, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": String(wait) } },
  );
}

/** Seconds until this limit has room (0 = room now), or null when the limiter can't be asked. */
export async function limitWait(key: string, limit: number, windowSeconds: number): Promise<number | null> {
  try {
    const { data, error } = await limiterClient().rpc("rate_limit_wait", {
      p_key: key, p_limit: limit, p_window_seconds: windowSeconds,
    });
    if (error) throw error;
    return typeof data === "number" ? data : 0;
  } catch (err) {
    console.error("[rate-limit] Wait check failed:", err);
    return null;
  }
}

const DEFAULT_LIMIT_MESSAGE = (wait: string) => `Too many tries in a short time. Please try again in ${wait}.`;

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  failClosed = false,
  message: (wait: string) => string = DEFAULT_LIMIT_MESSAGE,
): Promise<Response | null> {
  try {
    const { data, error } = await limiterClient().rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) throw error;
    if (data === false) {
      const wait = (await limitWait(key, limit, windowSeconds)) || windowSeconds;
      return tooManyResponse(message(waitText(wait)), wait);
    }
  } catch (err) {
    console.error("[rate-limit] Check failed:", err);
    // Anything that sends email or text must not run unchecked when the limiter is down.
    if (failClosed) return errorResponse(LIMITER_DOWN, HTTP_UNAVAILABLE, "RATE_LIMIT_UNAVAILABLE");
  }
  return null;
}

function limiterClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

/** Is there room under this limit? Does not count the request (use bumpRateLimit when it succeeds). */
export async function peekRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  failClosed = false,
  message: (wait: string) => string = DEFAULT_LIMIT_MESSAGE,
): Promise<Response | null> {
  const wait = await limitWait(key, limit, windowSeconds);
  if (wait === null) {
    return failClosed ? errorResponse(LIMITER_DOWN, HTTP_UNAVAILABLE, "RATE_LIMIT_UNAVAILABLE") : null;
  }
  return wait > 0 ? tooManyResponse(message(waitText(wait)), wait) : null;
}

/** Counts one event. Never throws: a counting problem must not undo a sent email. */
export async function bumpRateLimit(key: string, windowSeconds: number): Promise<void> {
  try {
    await limiterClient().rpc("rate_limit_bump", { p_key: key, p_window_seconds: windowSeconds });
  } catch (err) {
    console.error("[rate-limit] Bump failed:", err);
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  try {
    await limiterClient().rpc("rate_limit_clear", { p_key: key });
  } catch (err) {
    console.error("[rate-limit] Clear failed:", err);
  }
}
