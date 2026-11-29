// Sends the customer emails waiting in email_outbox (migration 20261218003).
// Called every minute by pg_cron (run_email_drain) with the service key; nobody else may call it.
// Deploy: npx supabase functions deploy email-drain --no-verify-jwt
//
// For each claimed row: check the customer still allows it, build the email, send it (Resend,
// then SMTP), and record the result. Failures are retried by the database with a growing wait.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { contactAllowed, jsonResponse } from "../shared/cors.ts";
import { isServiceKey } from "../shared/guard.ts";
import { sendMail } from "../shared/mailer.ts";
import { buildCustomerEmail, type OutboxRow } from "../shared/customerEmails.ts";
import { makeUnsubscribeToken } from "../shared/unsubscribeToken.ts";

const BATCH = 25;
/** Resend's free plan sends 100 a day; adverts stop at this so order emails always fit. */
const DEFAULT_PROMO_CAP = 80;
/** Stop starting new batches after this, so one run ends before the next minute's. */
const RUN_BUDGET_MS = 45_000;
/** Resend allows 2 requests a second. */
const SEND_GAP_MS = 550;

const HTTP_UNAUTHORIZED = 401;
const HTTP_FAILED = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function siteFor(row: OutboxRow): string {
  const host = row.payload?.shop?.host;
  if (host) return `https://${host}`;
  // Trailing slashes: matches the "/" in "https://shop.test/", nothing in "https://shop.test".
  // https://regex101.com/?regex=%5C%2F%2B%24&testString=https%3A%2F%2Fshop.test%2F
  return (Deno.env.get("PUBLIC_WEBSITE_URL") || "").replace(/\/+$/, "");
}

type Status = "sent" | "failed" | "skipped";
type Admin = SupabaseClient;

interface Run {
  admin: Admin;
  url: string;
  promoCap: number;
  started: number;
  counts: Record<Status, number>;
}

async function mark(run: Run, id: string, status: Status, providerId: string | null, error: string | null): Promise<void> {
  const { error: markError } = await run.admin.rpc("fn_email_mark", {
    p_id: id, p_status: status, p_provider_id: providerId, p_error: error,
  });
  if (markError) console.error("[email-drain] couldn't record", id, markError.message);
  run.counts[status] += 1;
}

/** Sends one claimed row and records what happened. */
async function sendOne(run: Run, row: OutboxRow): Promise<void> {
  if (!row.to_email) return mark(run, row.id, "skipped", null, "No email address.");
  // The customer may have turned these off since the email was queued.
  if (row.purpose !== "account" && !(await contactAllowed(row.business_id, null, row.to_email, row.purpose))) {
    return mark(run, row.id, "skipped", null, "The customer turned these emails off.");
  }
  const site = siteFor(row);
  if (!site) return mark(run, row.id, "failed", null, "The shop has no website address (set PUBLIC_WEBSITE_URL).");

  const headers: Record<string, string> = {};
  let unsubscribe: string | undefined;
  if (row.purpose === "promotion" && row.customer_id) {
    unsubscribe = `${run.url}/functions/v1/email-unsubscribe?t=${encodeURIComponent(await makeUnsubscribeToken(row.customer_id))}`;
    headers["List-Unsubscribe"] = `<${unsubscribe}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const email = buildCustomerEmail(row, { site, unsubscribe });
  const result = await sendMail({
    to: row.to_email,
    subject: email.subject,
    html: email.html,
    fromName: row.payload?.shop?.name,
    kind: row.kind,
    replyTo: row.payload?.shop?.email,
    headers: Object.keys(headers).length ? headers : undefined,
    idempotencyKey: `outbox-${row.id}`,
  });
  return mark(run, row.id, result.ok ? "sent" : "failed", result.id ?? null, result.ok ? null : result.error ?? "Not sent.");
}

/** Claims and sends batches, one email at a time, until the queue is empty or time is up. */
async function drain(run: Run): Promise<string | null> {
  if (Date.now() - run.started >= RUN_BUDGET_MS) return null;
  const { data, error } = await run.admin.rpc("fn_email_claim_batch", { p_limit: BATCH, p_promo_cap: run.promoCap });
  if (error) return error.message;
  const rows = (data ?? []) as OutboxRow[];
  await rows.reduce(async (previous, row) => {
    await previous;
    await sendOne(run, row).catch((err) => mark(run, row.id, "failed", null, (err as Error).message));
    await sleep(SEND_GAP_MS);
  }, Promise.resolve());
  return rows.length < BATCH ? null : drain(run);
}

Deno.serve(async (req) => {
  if (!(await isServiceKey(req))) return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const run: Run = {
    admin: createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    url,
    promoCap: Number(Deno.env.get("EMAIL_DAILY_PROMO_CAP")) || DEFAULT_PROMO_CAP,
    started: Date.now(),
    counts: { sent: 0, failed: 0, skipped: 0 },
  };
  const failure = await drain(run);
  if (failure) {
    console.error("[email-drain] claim failed:", failure);
    return jsonResponse({ error: "Could not read the email queue.", ...run.counts }, HTTP_FAILED);
  }
  return jsonResponse({ ok: true, ...run.counts });
});
