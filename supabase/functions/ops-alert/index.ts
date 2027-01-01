// supabase/functions/ops-alert/index.ts
// Tells the developer when something goes wrong, in Telegram (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID).
//
//   GET                      Health check for an uptime monitor: is the database answering?
//   POST {action:"report"}   An owner or admin reports a problem (About this app → Report a problem).
//                            Saved first; the Telegram alert's result is kept on the report.
//   POST {action:"retry"}    Sends a saved report's alert again (anyone who can see the report).
//   POST {action:"crash"}    A new or growing crash, sent by the crash_reports trigger (service role only).
//   POST {action:"watchdog"} Problems found or fixed by run_ops_watchdog in the database (service role only).
//   POST {action:"test"}     Sends a test message (service role only), to check the setup.
//
// verify_jwt is off (supabase/config.toml) so the uptime monitor can call GET without a key.
// Every POST action checks its own caller.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { bearerToken,
  handleCors,
  jsonResponse,
  errorResponse,
  verifyUserMembership,
  enforceRateLimit,
  peekRateLimit,
  bumpRateLimit,
  requirePermission,
  createUserClient,
  corsHeaders,
} from "../shared/cors.ts";
import { sendAlert, sendAlertResult, htmlEscape } from "../shared/telegram.ts";
import { BodyTooLarge, readJson, safeEqual, tooLarge } from "../shared/guard.ts";

const SEVERITY: Record<string, { label: string; icon: string }> = {
  blocking: { label: "Can't work", icon: "🚨" },
  broken: { label: "Something is wrong", icon: "⚠️" },
  minor: { label: "Small issue or idea", icon: "ℹ️" },
};

function adminClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

// Keys already checked in this instance, so a burst of crashes asks Auth only once.
const confirmedServiceKeys = new Set<string>();

/** The key the caller sent, from Authorization: Bearer or the apikey header. */
function callerKey(req: Request): string {
  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  return bearer || (req.headers.get("apikey") || "").trim();
}

/**
 * True when the caller holds a service key for this project. A project can have more than
 * one (the legacy service_role JWT and the newer sb_secret_ keys), and the copy saved in
 * Vault need not be the one this function was given, so a key that isn't an exact match is
 * checked with Auth: only a service key may list users.
 */
async function isServiceRole(req: Request): Promise<boolean> {
  const token = callerKey(req);
  if (token.length < 20) return false;
  if (safeEqual(token, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) || confirmedServiceKeys.has(token)) return true;

  const url = Deno.env.get("SUPABASE_URL");
  if (!url) return false;
  try {
    const headers: Record<string, string> = { apikey: token };
    if (token.startsWith("eyJ")) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    await res.body?.cancel();
    if (!res.ok) return false;
    confirmedServiceKeys.add(token);
    return true;
  } catch (err) {
    console.error("[ops-alert] Couldn't check the caller's key:", err);
    return false;
  }
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function businessName(admin: any, businessId: string | null): Promise<string> {
  if (!businessId) return "Not signed in";
  const { data } = await admin.from("businesses").select("name").eq("id", businessId).maybeSingle();
  return data?.name || businessId;
}

async function health(): Promise<Response> {
  const started = Date.now();
  const { error } = await adminClient().from("businesses").select("id", { head: true, count: "exact" }).limit(1);
  const ms = Date.now() - started;
  if (error) {
    console.error("[ops-alert] Health check failed:", error.message);
    return jsonResponse({ ok: false, database: false, ms }, 503);
  }

  // The database watchdog (run_ops_watchdog, every 10 min) must also be running, so the
  // uptime monitor notices if scheduled jobs stop. Unknown (not set up yet) counts as fine.
  const { data: beat } = await adminClient().rpc("ops_watchdog_heartbeat");
  const lastRun = beat?.last_run_at ? Date.parse(beat.last_run_at) : NaN;
  const watchdog = Number.isNaN(lastRun) ? "unknown" : Date.now() - lastRun < 30 * 60_000 ? "running" : "stopped";
  const openProblems = typeof beat?.open_problems === "number" ? beat.open_problems : null;
  if (watchdog === "stopped") {
    console.error("[ops-alert] Health check: the watchdog last ran at", beat.last_run_at);
    return jsonResponse({ ok: false, database: true, watchdog, ms }, 503);
  }
  return jsonResponse({ ok: true, database: true, watchdog, open_problems: openProblems, ms });
}

/** Problems found (or cleared) by run_ops_watchdog in the database. */
async function watchdog(body: any): Promise<Response> {
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20) : []);
  const problems = list(body.problems);
  const fixed = list(body.fixed);
  const line = (p: any) => `• ${htmlEscape(text(p?.problem, 400))}`;
  const parts: string[] = [];
  if (body.test) parts.push("🧪 <b>Watchdog test</b>: every check, as it stands now.");
  if (problems.length) parts.push(`🚨 <b>${problems.length} problem(s) found</b>\n${problems.map(line).join("\n")}`);
  if (fixed.length) parts.push(`✅ <b>Fixed</b>\n${fixed.map(line).join("\n")}`);
  if (!problems.length && !fixed.length) parts.push("✅ All watchdog checks are fine.");
  const sent = await sendAlert({ text: parts.join("\n\n") });
  return jsonResponse({ success: sent }, sent ? 200 : 502);
}

const HOUR_S = 3600;
/** Problem reports one person can send in an hour (was 10, which owners hit while testing). */
const REPORTS_PER_HOUR = 50;

async function report(req: Request, body: any): Promise<Response> {
  const businessId = text(body.businessId, 64);
  if (!businessId) return errorResponse("businessId is required.", 400);

  const { userId, errorResponse: authError } = await verifyUserMembership(req, businessId);
  if (authError) return authError;
  if (userId === "service_role") return errorResponse("Sign in to report a problem.", 403, "FORBIDDEN");
  const denied = await requirePermission(req, businessId, "support.report");
  if (denied) return denied;

  // Only saved reports count (a refused or failed press does not), and the cap is high enough
  // for an owner sending a long list of problems in one sitting; it only stops a runaway loop.
  const limitKey = `ops-report:${userId}`;
  const limited = await peekRateLimit(limitKey, REPORTS_PER_HOUR, HOUR_S, false, (wait) =>
    `You've sent ${REPORTS_PER_HOUR} reports in the last hour. Please send the next one in ${wait}, or put several problems in one report.`);
  if (limited) return limited;

  const severity = SEVERITY[body.severity] ? body.severity : "broken";
  const summary = text(body.summary, 200);
  if (!summary) return errorResponse("Say what went wrong.", 400);
  const details = text(body.details, 4000);

  const admin = adminClient();
  const { data: employee } = await admin
    .from("employees")
    .select("name")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();

  const { data: saved, error } = await admin
    .from("problem_reports")
    .insert({
      business_id: businessId,
      reported_by: userId,
      reporter: employee?.name ?? null,
      severity,
      summary,
      details: details || null,
      screen: text(body.screen, 64) || null,
      platform: text(body.platform, 32) || null,
      app_version: text(body.appVersion, 32) || null,
      app_commit: text(body.appCommit, 64) || null,
    })
    .select("id, reference")
    .single();
  if (error) {
    console.error("[ops-alert] Saving report failed:", error.message);
    return errorResponse("The report couldn't be saved. Please try again.", 500);
  }
  await bumpRateLimit(limitKey, HOUR_S);

  const notified = await notifyReport(admin, saved.id);
  // Saved either way. An alert that did not go is kept as "failed" and can be sent again
  // (About this app → Report a problem → Your reports, or the platform console).
  return jsonResponse({ success: true, reference: saved.reference, notified });
}

/** Sends (or re-sends) a saved report to the developer's Telegram and records how it went. */
async function notifyReport(admin: ReturnType<typeof adminClient>, reportId: string): Promise<boolean> {
  const { data: r, error } = await admin
    .from("problem_reports")
    .select("id, reference, business_id, reporter, severity, summary, details, screen, platform, app_version, notify_attempts, created_at")
    .eq("id", reportId)
    .maybeSingle();
  if (error || !r) {
    console.error("[ops-alert] Report to notify not found:", error?.message);
    return false;
  }
  const level = SEVERITY[r.severity] ?? SEVERITY.broken;
  const result = await sendAlertResult({
    text: `${level.icon} <b>Problem report ${htmlEscape(r.reference)}</b>   ${level.label}\n<i>${htmlEscape(r.summary)}</i>`,
    fields: [
      ["Business", await businessName(admin, r.business_id)],
      ["Reported by", r.reporter ?? "Unknown"],
      ["App", `${r.app_version || "?"} on ${r.platform || "?"}`],
      ["Screen", r.screen || "—"],
      ["Sent", new Date(r.created_at).toISOString().replace("T", " ").slice(0, 16) + " UTC"],
    ],
    code: r.details || undefined,
  });
  const now = new Date().toISOString();
  const { error: upErr } = await admin
    .from("problem_reports")
    .update({
      alert_sent: result.ok,
      notify_status: result.ok ? "sent" : "failed",
      notify_attempts: (r.notify_attempts ?? 0) + 1,
      notify_error: result.ok ? null : (result.error ?? "Not sent").slice(0, 500),
      notified_at: result.ok ? now : null,
      last_attempt_at: now,
    })
    .eq("id", r.id);
  if (upErr) console.error("[ops-alert] Recording the alert result failed:", upErr.message);
  return result.ok;
}

/** Sends a saved report's alert again. Anyone who can see the report may ask. */
async function retryReport(req: Request, body: any): Promise<Response> {
  const reportId = text(body.reportId, 64);
  if (!reportId) return errorResponse("reportId is required.", 400);
  const userClient = createUserClient(req);
  const { data: auth } = await userClient.auth.getUser(bearerToken(req));
  if (!auth?.user) return errorResponse("Sign in to send a report again.", 401, "AUTH_REQUIRED");
  // Row rules decide: the business's support.report holders, or a platform admin.
  const { data: visible } = await userClient.from("problem_reports").select("id, notify_status").eq("id", reportId).maybeSingle();
  if (!visible) return errorResponse("Report not found.", 404);
  if (visible.notify_status === "sent") return jsonResponse({ success: true, notified: true, already: true });

  const limited = await enforceRateLimit(`ops-report-retry:${auth.user.id}`, 20, 3600);
  if (limited) return limited;
  const notified = await notifyReport(adminClient(), reportId);
  return jsonResponse({ success: true, notified });
}

async function crash(body: any): Promise<Response> {
  const crashId = text(body.crashId, 64);
  if (!crashId) return errorResponse("crashId is required.", 400);

  // Crashes before sign-in can be sent by anyone, so cap how many reach Telegram.
  const limited = await enforceRateLimit("ops-crash-alerts", 30, 3600);
  if (limited) return jsonResponse({ success: true, skipped: "rate_limited" });

  const admin = adminClient();
  const { data: c, error } = await admin
    .from("crash_reports")
    .select("business_id, message, stack, screen, platform, app_version, occurrences, first_seen_at")
    .eq("id", crashId)
    .maybeSingle();
  if (error || !c) return errorResponse("Crash not found.", 404);

  const isNew = c.occurrences <= 1;
  const sent = await sendAlert({
    text: isNew
      ? `💥 <b>New crash</b> in ${htmlEscape(c.app_version || "?")}\n<i>${htmlEscape(c.message)}</i>`
      : `📈 <b>Crash seen ${c.occurrences} times</b>\n<i>${htmlEscape(c.message)}</i>`,
    fields: [
      ["Business", await businessName(admin, c.business_id)],
      ["Platform", c.platform || "?"],
      ["Screen", c.screen || "—"],
      ["First seen", new Date(c.first_seen_at).toISOString().replace("T", " ").slice(0, 16) + " UTC"],
    ],
    code: (c.stack || "").split("\n").slice(0, 12).join("\n") || undefined,
  });
  return jsonResponse({ success: true, notified: sent });
}

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;

  try {
    if (req.method === "GET") return await health();
    if (req.method !== "POST") return errorResponse("Method not allowed.", 405);

    let body: any;
    try {
      body = await readJson(req, 64 * 1024);
    } catch (e) {
      if (e instanceof BodyTooLarge) return tooLarge(corsHeaders);
      return errorResponse("Invalid JSON body.", 400);
    }

    switch (body?.action) {
      case "report":
        return await report(req, body);
      case "retry":
        return await retryReport(req, body);
      case "crash":
        if (!(await isServiceRole(req))) return errorResponse("Not allowed.", 403);
        return await crash(body);
      case "watchdog":
        if (!(await isServiceRole(req))) return errorResponse("Not allowed.", 403);
        return await watchdog(body);
      case "test": {
        if (!(await isServiceRole(req))) return errorResponse("Not allowed.", 403);
        const sent = await sendAlert({ text: "✅ Denso POS alerts are connected to this chat." });
        return jsonResponse({ success: sent }, sent ? 200 : 502);
      }
      default:
        return errorResponse(`Unknown action: "${body?.action}"`, 400);
    }
  } catch (err) {
    console.error("[ops-alert] Unexpected error:", err);
    return errorResponse("Something went wrong.", 500);
  }
});
