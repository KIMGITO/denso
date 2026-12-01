// Mail people send to a business or the platform (Resend "email.received", 20261223002).
// The event names the email; its words, headers and attachments are fetched from Resend's
// receiving API, then fn_email_inbox_receive files it in the right business, mailbox and
// conversation (it also refuses unknown addresses, blocked senders and floods). Attachments are
// copied to the private "email-inbox" bucket, so they outlive Resend's copy.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API = "https://api.resend.com";
const FETCH_TIMEOUT_MS = 15000;
/** The bucket's own limit; bigger files are listed but not kept. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** All files of one email together. */
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 20;

export interface ReceivedEvent {
  email_id?: string;
  from?: string;
  to?: string[] | string;
  cc?: string[] | string;
  subject?: string;
  message_id?: string;
}

interface ReceivedEmail {
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string> | Array<{ name?: string; value?: string }> | null;
  message_id?: string | null;
}

interface ResendAttachment {
  id?: string;
  filename?: string;
  content_type?: string;
  size?: number;
  download_url?: string;
}

interface StoredTarget {
  messageId: string;
  files: Array<{ id: string; position: number; path: string }>;
}

/** "Mary <Mary@Shop.test>" -> { address: "mary@shop.test", name: "Mary" }. */
export function parseAddress(raw: string): { address: string; name: string } {
  // The address in angle brackets: matches "<Mary@Shop.test>" in "Mary <Mary@Shop.test>".
  // https://regex101.com/?regex=%3C(%5B%5E%3E%5D%2B)%3E&testString=Mary%20%3CMary%40Shop.test%3E
  const m = raw.match(/<([^>]+)>/);
  const address = (m ? m[1] : raw).trim().toLowerCase();
  // Quotes around a display name: matches both '"' in '"Mary W"'.
  // https://regex101.com/?regex=%5E%22%7C%22%24&flags=g&testString=%22Mary%20W%22
  const name = m ? raw.slice(0, m.index).trim().replace(/^"|"$/g, "").trim() : "";
  return { address, name };
}

const list = (v: string[] | string | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []);

/** One header, whatever shape Resend gives them in (object or list), case-insensitive. */
export function header(headers: ReceivedEmail["headers"], name: string): string | undefined {
  if (!headers) return undefined;
  const want = name.toLowerCase();
  if (Array.isArray(headers)) return headers.find((h) => (h.name ?? "").toLowerCase() === want)?.value ?? undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === want);
  return key ? String(headers[key]) : undefined;
}

/** Message ids in a References header: "<a@x> <b@y>" -> ["<a@x>", "<b@y>"]. */
export function messageIds(value: string | undefined): string[] {
  // One "<...>" id: matches "<a@x>" and "<b@y>" in "<a@x> <b@y>".
  // https://regex101.com/?regex=%3C%5B%5E%3E%5D%2B%3E&flags=g&testString=%3Ca%40x%3E%20%3Cb%40y%3E
  return value?.match(/<[^>]+>/g) ?? [];
}

async function resend<T>(path: string): Promise<T> {
  const key = Deno.env.get("RESEND_API_KEY") ?? "";
  const res = await fetch(`${RESEND_API}${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Resend ${res.status} on ${path}`);
  return await res.json() as T;
}

/** Files the email; throws when Resend or the database can't be read, so Resend sends the event again. */
export async function receive(admin: SupabaseClient, event: ReceivedEvent): Promise<unknown> {
  const id = event.email_id ?? "";
  // cid: inline pictures stay references instead of inflating the HTML with data URIs.
  const email = await resend<ReceivedEmail>(`/emails/receiving/${encodeURIComponent(id)}?html_format=cid`);
  const attachments = (await resend<{ data?: ResendAttachment[] }>(`/emails/receiving/${encodeURIComponent(id)}/attachments`)
    .catch(() => ({ data: [] as ResendAttachment[] }))).data?.slice(0, MAX_FILES) ?? [];

  const sender = parseAddress(event.from ?? "");
  const autoSubmitted = (header(email.headers, "auto-submitted") ?? "no").toLowerCase();
  const precedence = (header(email.headers, "precedence") ?? "").toLowerCase();
  const { data, error } = await admin.rpc("fn_email_inbox_receive", {
    p: {
      providerId: id,
      from: sender.address,
      fromName: sender.name,
      to: [...list(event.to), ...list(event.cc)].map((a) => parseAddress(a).address),
      subject: event.subject ?? "",
      text: email.text ?? null,
      html: email.html ?? null,
      messageId: email.message_id ?? event.message_id ?? header(email.headers, "message-id") ?? null,
      inReplyTo: header(email.headers, "in-reply-to") ?? null,
      references: messageIds(header(email.headers, "references")),
      autoReply: autoSubmitted !== "no" || ["bulk", "auto_reply", "list", "junk"].includes(precedence),
      attachments: attachments.map((a) => ({ filename: a.filename, contentType: a.content_type, bytes: a.size })),
    },
  });
  if (error) throw new Error(error.message);

  const stored = ((data as { stored?: StoredTarget[] })?.stored ?? []);
  if (stored.length && attachments.length) await keepFiles(admin, attachments, stored);
  return data;
}

/** Copies each attachment once and saves it under every conversation it went to. */
async function keepFiles(admin: SupabaseClient, attachments: ResendAttachment[], stored: StoredTarget[]): Promise<void> {
  let total = 0;
  for (const [index, a] of attachments.entries()) {
    const targets = stored.flatMap((s) => s.files.filter((f) => f.position === index + 1));
    if (!targets.length) continue;
    const done = (ok: boolean, reason?: string) =>
      Promise.all(targets.map((f) => admin.rpc("fn_email_inbox_file_done", { p_id: f.id, p_stored: ok, p_reason: reason ?? null })));
    if (!a.download_url) { await done(false, "No download link."); continue; }
    if ((a.size ?? 0) > MAX_FILE_BYTES) { await done(false, "Larger than 10 MB."); continue; }
    try {
      const res = await fetch(a.download_url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`download ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      total += bytes.length;
      if (bytes.length > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) { await done(false, "Too large to keep."); continue; }
      const results = await Promise.all(targets.map((f) => admin.storage.from("email-inbox")
        .upload(f.path, bytes, { contentType: a.content_type || "application/octet-stream", upsert: true })));
      const failed = results.find((r) => r.error);
      await done(!failed, failed?.error?.message);
    } catch (err) {
      await done(false, (err as Error).message);
    }
  }
}
