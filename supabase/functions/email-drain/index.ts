// Sends the emails waiting in email_outbox (20261218003, 20261223001).
// Called every minute by pg_cron (run_email_drain), and at once when an invitation or security
// email is queued, with the service key; nobody else may call it.
// Deploy: npx supabase functions deploy email-drain --no-verify-jwt
//
// For each claimed row: check the recipient still allows it, build the email (the business's or
// platform's text, variables from the record), make the PDF when the kind has one, send it
// (Resend, then SMTP) and record the result. "sent" means the provider ACCEPTED it; delivery,
// bounces and opens come later from email-webhook. A failure the next try could fix is retried
// by the database with a growing wait; one it can't (a bad template, a PDF that can't be drawn)
// fails at once. An email never claims an attachment it doesn't carry.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { contactAllowed, jsonResponse } from "../shared/cors.ts";
import { isServiceKey } from "../shared/guard.ts";
import { inboxReplyAddress, type MailAttachment, sendMail } from "../shared/mailer.ts";
import { makeUnsubscribeToken } from "../shared/unsubscribeToken.ts";
import { type Override, renderEmail } from "../shared/email/render.ts";
import { documentFilename, documentPdf } from "../shared/email/pdf.ts";
import { receiptPaperPdf } from "./receiptPaper.ts";
import { resolveDownloads } from "../shared/email/downloads.ts";
import { TemplateError } from "../shared/email/variables.ts";
import type { Doc, Downloads, Links, Payload, Platform, Shop } from "../shared/email/types.ts";

const BATCH = 25;
/** Resend's free plan sends 100 a day; adverts stop at this so other emails always fit. */
const DEFAULT_PROMO_CAP = 80;
/** Stop starting new batches after this, so one run ends before the next minute's. */
const RUN_BUDGET_MS = 45_000;
/** Resend allows 2 requests a second. */
const SEND_GAP_MS = 550;
/** Resend accepts up to 40 MB per email; documents are far smaller, so anything near this is a fault. */
const MAX_ATTACHMENT_BYTES = 10_000_000;
/** Kinds that show the app download links (the only ones that fetch latest.json). */
const NEEDS_DOWNLOADS = new Set(["invitation", "business_created"]);

const HTTP_UNAUTHORIZED = 401;
const HTTP_FAILED = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Trailing slashes: matches the "/" in "https://shop.test/", nothing in "https://shop.test".
// https://regex101.com/?regex=%5C%2F%2B%24&testString=https%3A%2F%2Fshop.test%2F
const trimSlash = (url: string): string => url.replace(/\/+$/, "");

interface OutboxRow {
  id: string;
  business_id: string | null;
  kind: string;
  purpose: string;
  to_email: string | null;
  to_name: string | null;
  customer_id: string | null;
  ref_type: string | null;
  ref_id: string | null;
  payload: Payload;
}

interface RenderContext {
  override: Override | null;
  identity: "platform" | "business";
  attachment: "none" | "pdf";
  platform: Platform | null;
  shop: Shop | null;
}

type Status = "sent" | "failed" | "skipped";

/** How many of each outcome this run had (returned to pg_cron for the logs). */
class Tally {
  readonly counts: Record<Status, number> = { sent: 0, failed: 0, skipped: 0 };
  add(status: Status): void {
    this.counts[status] += 1;
  }
}

interface Run {
  admin: SupabaseClient;
  url: string;
  promoCap: number;
  started: number;
  tally: Tally;
}

interface Finish {
  status: Status;
  providerId?: string | null;
  error?: string | null;
  subject?: string;
  attachment?: { filename: string; bytes: number } | null;
  retry?: boolean;
}

async function finish(run: Run, id: string, f: Finish): Promise<void> {
  const { error } = await run.admin.rpc("fn_email_finish", {
    p_id: id, p_status: f.status, p_provider_id: f.providerId ?? null, p_error: f.error ?? null,
    p_subject: f.subject ?? null, p_attachment: f.attachment ?? null, p_retry: f.retry ?? true,
  });
  if (error) console.error("[email-drain] couldn't record", id, error.message);
  run.tally.add(f.status);
}

const NO_DOWNLOADS: Downloads = { android: "", windows: "", linux: "", page: "" };

async function linksFor(run: Run, row: OutboxRow, ctx: RenderContext): Promise<Links> {
  const shop = ctx.shop ?? row.payload.shop;
  const site = shop?.host ? `https://${shop.host}` : trimSlash(Deno.env.get("PUBLIC_WEBSITE_URL") || "");
  const app = trimSlash(ctx.platform?.appUrl || Deno.env.get("WEB_APP_URL") || "");
  const downloads = NEEDS_DOWNLOADS.has(row.kind) ? await resolveDownloads(ctx.platform?.downloads) : NO_DOWNLOADS;
  const unsubscribe = row.purpose === "promotion" && row.customer_id
    ? `${run.url}/functions/v1/email-unsubscribe?t=${encodeURIComponent(await makeUnsubscribeToken(row.customer_id))}`
    : undefined;
  return { site: ctx.identity === "business" ? site || undefined : undefined, app: app || undefined, downloads, unsubscribe };
}

/** Sends one claimed row and records what happened. */
async function sendOne(run: Run, row: OutboxRow): Promise<void> {
  if (!row.to_email) return finish(run, row.id, { status: "skipped", error: "No email address." });
  // The customer may have turned these off since the email was queued.
  if (row.business_id && (row.purpose === "service" || row.purpose === "promotion") &&
      !(await contactAllowed(row.business_id, null, row.to_email, row.purpose))) {
    return finish(run, row.id, { status: "skipped", error: "The customer turned these emails off." });
  }
  // Emails people wrote may have waited days for room: look at the person again, with today's values.
  if (row.ref_type === "broadcast") {
    const { data: now, error: problem } = await run.admin.rpc("fn_email_broadcast_recheck", { p_outbox: row.id });
    if (problem || !now) return finish(run, row.id, { status: "failed", error: `Couldn't check who gets it: ${problem?.message ?? "missing"}` });
    if (now.skip) return finish(run, row.id, { status: "skipped", error: now.skip });
    row.payload = { ...row.payload, values: now.values, to_first_name: now.values.first_name };
  }
  const { data, error } = await run.admin.rpc("fn_email_render_context", { p_id: row.id });
  if (error || !data) return finish(run, row.id, { status: "failed", error: `Couldn't read the email's settings: ${error?.message ?? "missing"}` });
  const ctx = data as RenderContext;
  const links = await linksFor(run, row, ctx);

  let email;
  try {
    email = renderEmail({
      kind: row.kind, identity: ctx.identity, payload: row.payload, toName: row.to_name,
      shop: ctx.shop, platform: ctx.platform, override: ctx.override, links,
    });
  } catch (err) {
    // A template problem won't fix itself: fail now, with the reason, for the Logs screen.
    const reason = err instanceof TemplateError ? err.message : `Couldn't build the email: ${(err as Error).message}`;
    return finish(run, row.id, { status: "failed", error: reason, retry: false });
  }

  const attachments: MailAttachment[] = [];
  if (ctx.attachment === "pdf") {
    const doc = row.payload.doc as Doc | undefined;
    try {
      if (!doc) throw new Error("the document is missing");
      // A sale's receipt goes as the paper receipt (the shop's layout and roll width); any other
      // document, or a sale that can't be read, as the A4 page.
      const paper = row.ref_type === "receipt" && row.ref_id ? await receiptPaperPdf(run.admin, row.ref_id) : null;
      const content = paper?.content ?? documentPdf(doc, ctx.identity === "business" ? (ctx.shop ?? row.payload.shop ?? {}) : { name: ctx.platform?.name }, ctx.identity);
      if (content.length > MAX_ATTACHMENT_BYTES) throw new Error("the PDF is too large to attach");
      attachments.push({ filename: paper?.filename ?? documentFilename(doc), content });
    } catch (err) {
      // Never send an email that says "attached" without the file.
      return finish(run, row.id, { status: "failed", subject: email.subject, error: `The PDF couldn't be made: ${(err as Error).message}`, retry: false });
    }
  }

  const headers: Record<string, string> = {};
  if (links.unsubscribe) {
    headers["List-Unsubscribe"] = `<${links.unsubscribe}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  // Replies come back to the app's inbox (20261223002): an inbox reply carries its own address
  // (the conversation's token); other emails get the mailbox they came from, when receiving is on.
  const inbox = row.payload.inbox;
  if (inbox?.inReplyTo) headers["In-Reply-To"] = inbox.inReplyTo;
  if (inbox?.references) headers["References"] = inbox.references;
  // A business turns this off in Email > Mailboxes (no inboxKey); a reply-to the platform admins
  // typed themselves wins over the platform's inbox.
  const inboxAddress = inboxReplyAddress(row.kind, ctx.platform?.inboundDomain, ctx.shop?.inboxKey, ctx.identity,
    { handle: ctx.shop?.emailHandle, receivingDomain: ctx.shop?.receivingDomain });
  const replyTo = inbox?.replyTo ??
    (ctx.identity === "platform" ? email.replyTo ?? inboxAddress : inboxAddress ?? email.replyTo);
  const result = await sendMail({
    to: row.to_email,
    subject: email.subject,
    html: email.html,
    text: email.text,
    attachments,
    fromName: email.fromName,
    kind: row.kind,
    mailbox: inbox?.mailbox,
    replyTo,
    // The business's own verified domain (fn_email_shop); platform emails never use one.
    domain: ctx.identity === "business" ? ctx.shop?.sendingDomain : undefined,
    headers: Object.keys(headers).length ? headers : undefined,
    idempotencyKey: `outbox-${row.id}`,
  });
  const attachment = attachments[0] ? { filename: attachments[0].filename, bytes: attachments[0].content.length } : null;
  return finish(run, row.id, result.ok
    ? { status: "sent", providerId: result.id ?? null, subject: email.subject, attachment }
    : { status: "failed", error: result.error ?? "Not sent.", subject: email.subject, retry: !result.notConfigured });
}

/** Claims and sends batches, one email at a time, until the queue is empty or time is up. */
async function drain(run: Run): Promise<string | null> {
  if (Date.now() - run.started >= RUN_BUDGET_MS) return null;
  const { data, error } = await run.admin.rpc("fn_email_claim_batch", { p_limit: BATCH, p_promo_cap: run.promoCap });
  if (error) return error.message;
  const rows = (data ?? []) as OutboxRow[];
  await rows.reduce(async (previous, row) => {
    await previous;
    await sendOne(run, row).catch((err) => finish(run, row.id, { status: "failed", error: (err as Error).message }));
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
    tally: new Tally(),
  };
  const failure = await drain(run);
  if (failure) {
    console.error("[email-drain] claim failed:", failure);
    return jsonResponse({ error: "Could not read the email queue.", ...run.tally.counts }, HTTP_FAILED);
  }
  return jsonResponse({ ok: true, ...run.tally.counts });
});
