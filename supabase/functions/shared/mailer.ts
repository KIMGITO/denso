// Sends one email: Resend first (RESEND_API_KEY), then SMTP (SMTP_HOST/PORT/USER/PASS) if Resend
// isn't set or fails. SENDER_EMAIL is the address mail comes from, e.g. "orders@example.co.ke" or
// "Shop <orders@example.co.ke>"; a fromName replaces its display name. Its domain is the sending
// domain (verified in Resend): each email comes from the mailbox for what it is about
// (MAILBOX_FOR_KIND, e.g. orders@, payments@, welcome@), with the business's name as the sender.
// A business with its own verified sending domain (fn_email_shop.sendingDomain, 20261226001)
// sends from that domain instead (orders@kitchen.co.ke); such mail is never retried over SMTP,
// which would send it from the platform's account under the business's name.
import nodemailer from "npm:nodemailer@6.9.13";
import { sendViaSes, sesConfigured } from "./sesMail.ts";

const DEFAULT_SMTP_PORT = 587;
/** SMTP over TLS from the first byte; other ports upgrade with STARTTLS. */
const SMTP_TLS_PORT = 465;
const FROM_NAME_MAX = 70;
const IDEMPOTENCY_KEY_MAX = 256;
const PROVIDER_TIMEOUT_MS = 15000;
const FALLBACK_SENDER = "noreply@interlockingblockbuilders.co.ke";

/** The mailbox (part before the @) each kind of email comes from. Any name works on a verified domain. */
const MAILBOX_GROUPS: Readonly<Record<string, ReadonlyArray<string>>> = {
  orders: ["order_placed", "order_preparing", "out_for_delivery", "ready_for_pickup", "order_completed", "order_cancelled", "sales_order_sent"],
  payments: ["payment_received", "payment_failed", "sale_receipt", "debt_payment_received", "debt_reminder", "supplier_payment_sent"],
  billing: ["quote_sent", "sales_invoice_sent", "debt_invoice_sent", "credit_note_sent", "customer_statement", "subscription_payment_received", "subscription_payment_waiting", "platform_payment_admin", "platform_payment_reminder", "platform_payment_auto", "platform_payment_problem", "payment_problem_received",
            "subscription_plan_changed", "subscription_renewal_reminder", "subscription_expired", "trial_ending", "subscription_suspended",
            "subscription_reactivated", "company_deletion_scheduled", "company_deletion_reminder", "company_restored", "company_deleted",
            "unpaid_company_reminder", "unpaid_company_last_day", "unpaid_company_deleted"],
  purchasing: ["purchase_order", "purchase_approval_requested", "purchase_approved", "purchase_rejected"],
  alerts: ["low_stock_digest", "unclaimed_payments_digest"],
  feedback: ["review_request"],
  welcome: ["welcome", "business_created"],
  offers: ["promotion"],
  accounts: ["verification_code", "signup", "password_reset", "shopper_code", "shopper_reset", "account_created"],
  security: ["password_changed", "email_changed", "new_device_login", "role_changed", "member_removed"],
  team: ["invitation", "invitation_accepted", "invitation_revoked", "member_joined", "platform_admin_invite"],
  messages: ["customer_message"],
};
export const MAILBOX_FOR_KIND: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(MAILBOX_GROUPS).flatMap(([mailbox, kinds]) => kinds.map((kind) => [kind, mailbox])),
);

/** Mailboxes that receive mail (email_mailboxes in 20261223002; npm test checks they match). */
export const INBOX_MAILBOXES: Readonly<Record<"business" | "platform", ReadonlyArray<string>>> = {
  business: ["support", "info", "orders", "payments", "billing", "purchasing", "welcome", "feedback", "offers", "messages", "team"],
  platform: ["support", "info", "welcome", "billing", "accounts", "security", "team"],
};

/** The mailbox a reply to this kind of email lands in: the one it came from, else Support. */
export function inboxMailboxFor(kind: string | undefined, scope: "business" | "platform"): string {
  const mailbox = kind ? MAILBOX_FOR_KIND[kind] : undefined;
  return mailbox && INBOX_MAILBOXES[scope].includes(mailbox) ? mailbox : "support";
}

/** A business's own address (20261231030): its handle on the platform domain, or a domain it receives on. */
export interface BusinessAddress {
  handle?: string;
  receivingDomain?: string;
}

/**
 * Where replies go so they arrive in the app: "orders+<business key>@<inbound domain>" for a
 * business, "orders@<inbound domain>" for the platform. Undefined when receiving is off. A business
 * with the email add-ons gets its own address instead, with no random key in it:
 * "orders@<its domain>" (own domain, receiving) or "orders.<handle>@<inbound domain>" (Support is
 * the bare "<handle>@<inbound domain>").
 */
export function inboxReplyAddress(kind: string | undefined, inboundDomain: string | undefined, businessKey: string | undefined,
  scope: "business" | "platform", own?: BusinessAddress): string | undefined {
  if (!inboundDomain) return undefined;
  if (scope === "business" && !businessKey) return undefined;
  const mailbox = inboxMailboxFor(kind, scope);
  if (scope === "business" && own?.receivingDomain) return `${mailbox}@${own.receivingDomain}`;
  if (scope === "business" && own?.handle) return `${mailbox === "support" ? "" : `${mailbox}.`}${own.handle}@${inboundDomain}`;
  return `${mailbox}${businessKey ? `+${businessKey}` : ""}@${inboundDomain}`;
}

export interface MailAttachment {
  filename: string;
  content: Uint8Array;
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  /** The plain-text part (mail apps that don't show HTML, and spam filters, read it). */
  text?: string;
  attachments?: ReadonlyArray<MailAttachment>;
  /** Shown as the sender's name, e.g. the shop's name. */
  fromName?: string;
  /** What the email is about (an outbox kind or a send-email type); picks the mailbox. */
  kind?: string;
  /** Send from this mailbox instead of the kind's (inbox replies answer from the mailbox written to). */
  mailbox?: string;
  replyTo?: string;
  /**
   * The business's own sending domain, verified in Resend. Only ever fn_email_shop's
   * sendingDomain for the business the email is from (never typed by anyone).
   */
  domain?: string;
  headers?: Record<string, string>;
  /** Resend drops a second send with the same key (24 h), so a retry can't send twice. */
  idempotencyKey?: string;
  /** SES only: the business's own configuration set (reports + pause for that business alone). */
  configurationSet?: string;
}

export interface MailResult {
  ok: boolean;
  /** The provider's message id. */
  id?: string;
  error?: string;
  /** No provider is configured at all. */
  notConfigured?: boolean;
}

/** The bare address in SENDER_EMAIL ("Name <a@b>" or "a@b"). */
export function senderAddress(): string {
  const raw = Deno.env.get("SENDER_EMAIL") || Deno.env.get("SMTP_USER") || FALLBACK_SENDER;
  // The address inside angle brackets: matches "Shop <a@b.com>" (gives "a@b.com"), not "a@b.com".
  // https://regex101.com/?regex=%3C(%5B%5E%3E%5D%2B)%3E&testString=Shop%20%3Ca%40b.com%3E
  const m = raw.match(/<([^>]+)>/);
  return (m ? m[1] : raw).trim();
}

/**
 * The address for this kind of email: its mailbox on the business's verified domain, else on the
 * platform's sending domain, else SENDER_EMAIL.
 */
export function addressFor(kind: string | undefined, own?: string, domain?: string): string {
  const base = senderAddress();
  const mailbox = own || (kind ? MAILBOX_FOR_KIND[kind] : undefined);
  if (domain) return `${mailbox || "notifications"}@${domain}`;
  const at = base.lastIndexOf("@");
  if (!mailbox || at < 0) return base;
  return `${mailbox}@${base.slice(at + 1)}`;
}

/** The From header: the business's name (made header-safe) and the address for this kind. */
/** SMTP accounts can only send as themselves, so only Resend gets the per-kind mailbox. */
function fromHeader(name: string | undefined, kind: string | undefined, mailbox?: string, domain?: string): string {
  const raw = Deno.env.get("SENDER_EMAIL") || Deno.env.get("SMTP_USER") || FALLBACK_SENDER;
  const address = addressFor(kind, mailbox, domain);
  // Characters that could break or inject a header: matches the "\n" and "<" in "Shop\n<x>",
  // nothing in "Mama Mboga".
  // https://regex101.com/?regex=%5B%5Cr%5Cn%22%3C%3E%5C%5C%5D&testString=Shop%0A%3Cx%3E
  const clean = (name || "").replace(/[\r\n"<>\\]/g, "").trim().slice(0, FROM_NAME_MAX);
  if (!clean) return address === senderAddress() ? raw : address;
  return `"${clean}" <${address}>`;
}

/** Bytes as base64, in chunks so large files don't overflow the call stack. */
const B64_CHUNK = 0x8000;
function toBase64(bytes: Uint8Array): string {
  const parts = Array.from({ length: Math.ceil(bytes.length / B64_CHUNK) }, (_, i) =>
    String.fromCharCode(...bytes.subarray(i * B64_CHUNK, (i + 1) * B64_CHUNK)));
  return btoa(parts.join(""));
}

export async function sendMail(msg: MailMessage): Promise<MailResult> {
  // EMAIL_PROVIDER=ses sends through Amazon SES only (no Resend); anything else keeps Resend.
  if ((Deno.env.get("EMAIL_PROVIDER") || "").toLowerCase() === "ses") {
    if (!sesConfigured()) return { ok: false, notConfigured: true, error: "No email provider is set up." };
    const r = await sendViaSes({
      from: fromHeader(msg.fromName, msg.kind, msg.mailbox, msg.domain),
      to: msg.to, subject: msg.subject, html: msg.html, text: msg.text,
      attachments: msg.attachments, replyTo: msg.replyTo, headers: msg.headers,
      configurationSet: msg.configurationSet,
    });
    if (!r.ok) console.warn("[mailer] SES refused:", r.error);
    return r;
  }
  const resendKey = Deno.env.get("RESEND_API_KEY") || "";
  const smtpHost = Deno.env.get("SMTP_HOST") || "";
  const smtpUser = Deno.env.get("SMTP_USER") || "";
  const smtpPass = Deno.env.get("SMTP_PASS") || "";
  const smtpPort = Number(Deno.env.get("SMTP_PORT")) || DEFAULT_SMTP_PORT;
  // The business's own domain only goes through Resend (where it is verified).
  const hasSmtp = !!(smtpHost && smtpUser && smtpPass) && !msg.domain;
  if (!resendKey && !hasSmtp) return { ok: false, notConfigured: true, error: "No email provider is set up." };

  const from = fromHeader(msg.fromName, msg.kind, msg.mailbox, msg.domain);
  const smtpFrom = fromHeader(msg.fromName, undefined);
  let lastError = "";

  if (resendKey) {
    try {
      const headers: Record<string, string> = {
        "Authorization": `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      };
      if (msg.idempotencyKey) headers["Idempotency-Key"] = msg.idempotencyKey.slice(0, IDEMPOTENCY_KEY_MAX);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers,
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
          ...(msg.text ? { text: msg.text } : {}),
          ...(msg.attachments?.length
            ? { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: toBase64(a.content) })) }
            : {}),
          ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
          ...(msg.headers ? { headers: msg.headers } : {}),
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, id: json.id };
      lastError = `Email service ${res.status}: ${json.message || json.name || "error"}`;
      console.warn("[mailer] Resend refused:", lastError);
    } catch (err) {
      lastError = `Email service: ${(err as Error).message}`;
      console.warn("[mailer] Resend transport error:", lastError);
    }
  }

  if (hasSmtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === SMTP_TLS_PORT,
        auth: { user: smtpUser, pass: smtpPass },
      });
      const info = await transporter.sendMail({
        from: smtpFrom,
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content })),
        replyTo: msg.replyTo,
        headers: msg.headers,
      });
      return { ok: true, id: info.messageId };
    } catch (err) {
      lastError = `SMTP: ${(err as Error).message}`;
      console.warn("[mailer] SMTP error:", lastError);
    }
  }

  return { ok: false, error: lastError || "The email could not be sent." };
}
