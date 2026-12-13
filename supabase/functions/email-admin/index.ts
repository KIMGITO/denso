// The Email screens' preview and test email. Both use the real renderer (the same one the sender
// uses), the business's or platform's real branding, and example values for the record.
//   POST { action: "preview", businessId | null, kind, override? } -> { subject, preheader, html, text } or { error }
//   POST { action: "test", businessId | null, kind, override? }     -> sends it to the caller's own email
//   POST { action: "broadcast_preview" | "broadcast_test", businessId | null, subject, blocks, values, name }
//        the same for an email being written in Compose (20261231043), with one person's values;
//        a business needs email.send_workers.
// A business (business.update) previews its own emails; platform emails need a platform admin.
// Tests go only to the signed-in person's own address, so this can't mail anyone else.
// Deploy: npx supabase functions deploy email-admin
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createUserClient, enforceRateLimit, errorResponse, handleCors, jsonResponse, requirePermission } from "../shared/cors.ts";
import { sendMail } from "../shared/mailer.ts";
import { type Override, renderEmail, TEMPLATES } from "../shared/email/render.ts";
import { documentFilename, documentPdf } from "../shared/email/pdf.ts";
import { resolveDownloads } from "../shared/email/downloads.ts";
import { TemplateError } from "../shared/email/variables.ts";
import { composedPayload } from "../shared/email/templates/broadcast.ts";
import type { Doc, Payload, Platform, Shop } from "../shared/email/types.ts";
import SAMPLES from "../shared/email/samples.json" with { type: "json" };

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const TESTS_PER_HOUR = 10;
const HOUR_S = 3600;
const OVERRIDE_FIELDS = ["subject", "preheader", "heading", "intro", "button_label", "note"] as const;
// Trailing slashes: matches the "/" in "https://app.test/", nothing in "https://app.test".
// https://regex101.com/?regex=%5C%2F%2B%24&testString=https%3A%2F%2Fapp.test%2F
const TRAILING_SLASHES = /\/+$/;
const samples = SAMPLES as unknown as Record<string, { toName: string; payload: Payload }>;

interface Body {
  action?: string;
  businessId?: string | null;
  kind?: string;
  override?: Record<string, unknown>;
  /** Compose only. */
  subject?: unknown;
  blocks?: unknown;
  values?: unknown;
  name?: unknown;
}

/** Only the editable fields, as plain text. */
function cleanOverride(raw: Record<string, unknown> | undefined): Override {
  return Object.fromEntries(OVERRIDE_FIELDS.map((f) => [f, typeof raw?.[f] === "string" ? String(raw[f]) : null]));
}

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const body = (await req.json().catch(() => ({}))) as Body;
  const businessId = body.businessId || null;
  const composing = body.action === "broadcast_preview" || body.action === "broadcast_test";
  const testing = body.action === "test" || body.action === "broadcast_test";
  const kind = composing ? (businessId ? "staff_message" : "platform_owner_message") : String(body.kind ?? "");
  if (!TEMPLATES[kind] || !samples[kind]) return errorResponse("Unknown email.", HTTP_BAD_REQUEST);

  const userClient = createUserClient(req);
  // Pass the token itself: with no stored session, getUser() alone can find no user.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const { data: { user } } = token ? await userClient.auth.getUser(token) : { data: { user: null } };
  if (!user?.email) return errorResponse("Sign in again.", HTTP_UNAUTHORIZED);

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: k } = await admin.from("email_kinds").select("identity, attachment").eq("kind", kind).maybeSingle();
  if (!k) return errorResponse("Unknown email.", HTTP_BAD_REQUEST);
  if (businessId) {
    if (k.identity !== "business") return errorResponse("Platform emails are managed in the Console.", HTTP_FORBIDDEN);
    const forbidden = await requirePermission(req, businessId, composing ? "email.send_workers" : "business.update");
    if (forbidden) return forbidden;
  } else {
    const { data: isAdmin } = await userClient.rpc("is_platform_admin");
    if (isAdmin !== true || k.identity !== "platform") return errorResponse("Only platform admins can do this.", HTTP_FORBIDDEN);
  }

  const [{ data: platform }, { data: shop }] = await Promise.all([
    admin.rpc("fn_email_platform"),
    businessId ? admin.rpc("fn_email_shop", { p_business_id: businessId }) : Promise.resolve({ data: null }),
  ]);
  const sample = composing
    ? { toName: typeof body.name === "string" ? body.name : "", payload: composedPayload(body) }
    : samples[kind];
  const app = (String((platform as Platform | null)?.appUrl || Deno.env.get("WEB_APP_URL") || "")).replace(TRAILING_SLASHES, "");
  const site = (shop as Shop | null)?.host ? `https://${(shop as Shop).host}` : undefined;
  let email;
  try {
    email = renderEmail({
      kind,
      identity: k.identity,
      payload: sample.payload,
      toName: sample.toName,
      shop: (shop as Shop | null) ?? undefined,
      platform: platform as Platform | null,
      override: composing ? null : cleanOverride(body.override),
      links: {
        site, app: app || undefined,
        downloads: await resolveDownloads((platform as Platform | null)?.downloads),
        unsubscribe: kind === "promotion" ? "https://example.com/unsubscribe" : undefined,
      },
    });
  } catch (err) {
    if (err instanceof TemplateError) {
      const t = TEMPLATES[kind].text;
      return jsonResponse({
        error: err.message,
        defaults: { subject: t.subject, preheader: t.preheader, heading: t.heading, intro: t.intro, buttonLabel: t.button ?? "", note: t.note ?? "" },
      });
    }
    throw err;
  }

  if (!testing) {
    const t = TEMPLATES[kind].text;
    return jsonResponse({
      subject: email.subject, preheader: email.preheader, html: email.html, text: email.text, attachment: k.attachment,
      // The default words, {{variables}} and all, so the editor can start from them.
      defaults: { subject: t.subject, preheader: t.preheader, heading: t.heading, intro: t.intro, buttonLabel: t.button ?? "", note: t.note ?? "" },
    });
  }

  const limited = await enforceRateLimit(`mailtest:${user.id}`, TESTS_PER_HOUR, HOUR_S);
  if (limited) return limited;
  const doc = sample.payload.doc as Doc | undefined;
  const attachments = k.attachment === "pdf" && doc
    ? [{ filename: documentFilename(doc), content: documentPdf(doc, k.identity === "business" ? ((shop as Shop) ?? {}) : { name: (platform as Platform)?.name }, k.identity) }]
    : [];
  const subject = `[Test] ${email.subject}`;
  const sent = await sendMail({
    to: user.email, subject, html: email.html, text: email.text, attachments, fromName: email.fromName, replyTo: email.replyTo, kind,
    domain: businessId ? (shop as Shop | null)?.sendingDomain : undefined,
  });
  await admin.rpc("fn_email_log_direct", {
    p_kind: kind, p_business_id: businessId, p_to: user.email, p_subject: subject, p_ok: sent.ok,
    p_provider_id: sent.id ?? null, p_error: sent.error ?? null,
  });
  return sent.ok
    ? jsonResponse({ ok: true, to: user.email })
    : jsonResponse({ error: sent.notConfigured ? "No email provider is set up yet (RESEND_API_KEY)." : "The test email could not be sent. Try again." });
});
