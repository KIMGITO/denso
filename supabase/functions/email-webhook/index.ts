// Resend's delivery reports: delivered, delayed, bounced, marked as spam, opened, clicked; mail
// received for the inbox (email.received, inbound.ts); and sending-domain changes (domain.updated,
// domain.deleted: a business's own domain verified or stopped working, 20261226001).
// Only these move an email past "sent" (accepted by the provider); nothing is called delivered
// or opened unless Resend says so. A bounce or spam report blocks the address from then on.
// Deploy: npx supabase functions deploy email-webhook --no-verify-jwt
// Resend dashboard -> Webhooks -> add https://<project>.supabase.co/functions/v1/email-webhook
// with the email.* events (email.received too, for the inbox) and domain.updated + domain.deleted;
// put its signing secret in
// RESEND_WEBHOOK_SECRET (whsec_...). Reading received mail uses RESEND_API_KEY, which then needs
// full access (a sending-only key can't read it).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsonResponse } from "../shared/cors.ts";
import { BodyTooLarge, MAX_CALLBACK_BYTES, readText, safeEqual, tooLarge } from "../shared/guard.ts";
import { receive, type ReceivedEvent } from "./inbound.ts";
import { mapSesEvent, snsVerified, trustedSubscribeUrl, type SesEvent, type SnsMessage } from "./sns.ts";

const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_ALLOWED = 405;
const HTTP_FAILED = 500;
/** Reports older than this are refused (replays). */
const TOLERANCE_S = 300;
const MS_PER_S = 1000;
const SECRET_PREFIX = "whsec_";

interface ResendEvent {
  type?: string;
  created_at?: string;
  data?: ReceivedEvent & {
    bounce?: { message?: string; type?: string };
    click?: { link?: string };
    /** domain.* events: the Resend domain. */
    id?: string;
    status?: string;
    records?: unknown[];
  };
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

/** Svix signature: base64 HMAC-SHA256 of "id.timestamp.body" with the decoded secret. */
async function verified(req: Request, body: string): Promise<boolean> {
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";
  const id = req.headers.get("svix-id") ?? "";
  const timestamp = req.headers.get("svix-timestamp") ?? "";
  const signatures = req.headers.get("svix-signature") ?? "";
  if (!secret.startsWith(SECRET_PREFIX) || !id || !timestamp || !signatures) return false;
  if (Math.abs(Date.now() / MS_PER_S - Number(timestamp)) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey("raw", fromBase64(secret.slice(SECRET_PREFIX.length)),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  const expected = btoa(String.fromCharCode(...mac));
  // "v1,<sig> v1,<sig2>": any one matching is enough (secrets can be rotated).
  return signatures.split(" ").map((s) => s.split(",")[1] ?? "").some((sig) => safeEqual(sig, expected));
}

/** Amazon SES reports, sent by SNS (sns.ts): confirm the subscription, then record each event. */
async function handleSns(body: string): Promise<Response> {
  let m: SnsMessage;
  try {
    m = JSON.parse(body) as SnsMessage;
  } catch {
    return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);
  }
  if (!(await snsVerified(m))) return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);
  const allowedTopic = Deno.env.get("SES_SNS_TOPIC_ARN") ?? "";
  if (!allowedTopic || m.TopicArn !== allowedTopic) return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);
  if (m.Type === "SubscriptionConfirmation") {
    if (!trustedSubscribeUrl(m.SubscribeURL)) return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);
    const res = await fetch(m.SubscribeURL, { signal: AbortSignal.timeout(10000) });
    return jsonResponse({ ok: res.ok, confirmed: res.ok });
  }
  if (m.Type !== "Notification") return jsonResponse({ ok: true, ignored: true });
  let event: SesEvent;
  try {
    event = JSON.parse(m.Message) as SesEvent;
  } catch {
    return jsonResponse({ ok: true, ignored: true });
  }
  const mapped = mapSesEvent(event);
  if (!mapped) return jsonResponse({ ok: true, ignored: true });
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("fn_email_provider_event", {
    p_provider_id: mapped.providerId, p_event: mapped.event, p_event_id: m.MessageId,
    p_at: mapped.at, p_detail: mapped.detail,
  });
  if (error) {
    console.error("[email-webhook] ses", error.message);
    return jsonResponse({ error: "Not recorded." }, HTTP_FAILED);
  }
  return jsonResponse({ ok: true, result: data });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return jsonResponse({ error: "Not allowed." }, HTTP_NOT_ALLOWED);
  let body: string;
  try {
    body = await readText(req, MAX_CALLBACK_BYTES);
  } catch (err) {
    if (err instanceof BodyTooLarge) return tooLarge();
    throw err;
  }
  if (req.headers.get("x-amz-sns-message-type")) return await handleSns(body);
  if (!(await verified(req, body))) return jsonResponse({ error: "Not allowed." }, HTTP_UNAUTHORIZED);

  const event = JSON.parse(body) as ResendEvent;
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (event.type === "domain.updated" || event.type === "domain.deleted") {
    if (!event.data?.id) return jsonResponse({ ok: true, ignored: true });
    const { data, error } = await admin.rpc("fn_email_domain_event", {
      p_resend_id: event.data.id,
      p_status: event.type === "domain.deleted" ? "deleted" : event.data.status ?? "",
      p_records: Array.isArray(event.data.records) ? event.data.records : null,
    });
    if (error) {
      console.error("[email-webhook] domain", error.message);
      return jsonResponse({ error: "Not recorded." }, HTTP_FAILED);
    }
    return jsonResponse({ ok: true, known: data });
  }

  const providerId = event.data?.email_id;
  if (!providerId || !event.type) return jsonResponse({ ok: true, ignored: true });
  const detail = event.data?.bounce?.message ?? event.data?.bounce?.type ?? event.data?.click?.link ?? null;
  if (event.type === "email.received") {
    try {
      return jsonResponse({ ok: true, result: await receive(admin, event.data ?? {}) });
    } catch (err) {
      console.error("[email-webhook] inbound", (err as Error).message);
      // Resend sends the event again later; a stored email isn't stored twice.
      return jsonResponse({ error: "Not received." }, HTTP_FAILED);
    }
  }
  const { data, error } = await admin.rpc("fn_email_provider_event", {
    p_provider_id: providerId, p_event: event.type, p_event_id: req.headers.get("svix-id"),
    p_at: event.created_at ?? new Date().toISOString(), p_detail: detail,
  });
  if (error) {
    console.error("[email-webhook]", error.message);
    // Resend retries on a failure, so a database hiccup isn't lost.
    return jsonResponse({ error: "Not recorded." }, HTTP_FAILED);
  }
  return jsonResponse({ ok: true, result: data });
});
