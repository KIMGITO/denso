// Sends one email through Amazon SES (v2, raw MIME). The MIME is built by nodemailer so
// attachments, reply-to and custom headers behave the same as over SMTP. Keys: AWS_ACCESS_KEY_ID,
// AWS_SECRET_ACCESS_KEY, AWS_REGION (default eu-west-1). SES_CONFIGURATION_SET is the default set
// that reports deliveries, bounces and complaints; a business can use its own (msg.configurationSet)
// so one business with a bad bounce rate can be paused alone. SES has no idempotency key: the
// outbox claim (email-drain) prevents double sends; a crash between send and record can repeat one.
import nodemailer from "npm:nodemailer@6.9.13";
import { SESv2Client, SendEmailCommand } from "npm:@aws-sdk/client-sesv2@3";

export const SES_DEFAULT_REGION = "eu-west-1";
const SES_TIMEOUT_MS = 15000;

export interface SesMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: ReadonlyArray<{ filename: string; content: Uint8Array }>;
  replyTo?: string;
  headers?: Record<string, string>;
  configurationSet?: string;
}

export function sesConfigured(): boolean {
  return !!(Deno.env.get("AWS_ACCESS_KEY_ID") && Deno.env.get("AWS_SECRET_ACCESS_KEY"));
}

let client: SESv2Client | null = null;
function sesClient(): SESv2Client {
  client ??= new SESv2Client({
    region: Deno.env.get("AWS_REGION") || SES_DEFAULT_REGION,
    credentials: {
      accessKeyId: Deno.env.get("AWS_ACCESS_KEY_ID") || "",
      secretAccessKey: Deno.env.get("AWS_SECRET_ACCESS_KEY") || "",
    },
  });
  return client;
}

/** The whole email as MIME bytes (what SES sends as-is). */
export async function buildMime(msg: SesMessage): Promise<Uint8Array> {
  const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  const info = await t.sendMail({
    from: msg.from,
    to: msg.to,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content })),
    replyTo: msg.replyTo,
    headers: msg.headers,
  });
  return new Uint8Array(info.message as Uint8Array);
}

export async function sendViaSes(msg: SesMessage): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const data = await buildMime(msg);
    const set = msg.configurationSet || Deno.env.get("SES_CONFIGURATION_SET") || undefined;
    const out = await sesClient().send(
      new SendEmailCommand({ Content: { Raw: { Data: data } }, ConfigurationSetName: set }),
      { abortSignal: AbortSignal.timeout(SES_TIMEOUT_MS) },
    );
    return { ok: true, id: out.MessageId };
  } catch (err) {
    const e = err as Error;
    return { ok: false, error: `Email service: ${e.name}: ${e.message}` };
  }
}
