// Amazon SES reports (and inbound mail notices) arrive here through an SNS topic.
// Steps: check the SNS signature (the certificate must come from amazonaws.com), confirm the
// subscription when SNS asks, then turn the SES event into the same events the rest of the app
// already understands (email.delivered, email.bounced, ...), keyed by the SES message id.
import { createVerify } from "node:crypto";

const CERT_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;
const SIGNED_KEYS: Record<string, string[]> = {
  Notification: ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"],
  SubscriptionConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
  UnsubscribeConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
};

export type SnsMessage = Record<string, string> & { Type: string };

/** The text SNS signed: "Key\nValue\n" for each signed field that is present, in a fixed order. */
export function stringToSign(m: SnsMessage): string | null {
  const keys = SIGNED_KEYS[m.Type];
  if (!keys) return null;
  return keys.filter((k) => m[k] !== undefined).map((k) => `${k}\n${m[k]}\n`).join("");
}

/** True when the certificate address is an SNS one (otherwise anyone could sign their own). */
export function trustedCertUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && CERT_HOST.test(u.hostname) && u.pathname.endsWith(".pem");
  } catch {
    return false;
  }
}

export async function snsVerified(m: SnsMessage, fetchCert: (url: string) => Promise<string> = defaultFetch): Promise<boolean> {
  const text = stringToSign(m);
  if (!text || !m.Signature || !trustedCertUrl(m.SigningCertURL)) return false;
  const algo = m.SignatureVersion === "2" ? "RSA-SHA256" : m.SignatureVersion === "1" ? "RSA-SHA1" : "";
  if (!algo) return false;
  try {
    const pem = await fetchCert(m.SigningCertURL);
    const v = createVerify(algo);
    v.update(text, "utf8");
    return v.verify(pem, m.Signature, "base64");
  } catch {
    return false;
  }
}

async function defaultFetch(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("certificate");
  return await res.text();
}

/** Confirms a subscription: SubscribeURL must also be an SNS address. */
export function trustedSubscribeUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && CERT_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

export interface SesEvent {
  eventType?: string;
  notificationType?: string;
  mail?: { messageId?: string; timestamp?: string; destination?: string[] };
  bounce?: { bounceType?: string; bounceSubType?: string; timestamp?: string; bouncedRecipients?: { diagnosticCode?: string; emailAddress?: string }[] };
  complaint?: { timestamp?: string; complaintFeedbackType?: string };
  delivery?: { timestamp?: string };
  deliveryDelay?: { timestamp?: string; delayType?: string };
  reject?: { reason?: string };
  receipt?: unknown;
}

export interface ProviderEvent {
  providerId: string;
  event: string;
  at: string;
  detail: string | null;
}

/**
 * The app event for a SES event, or null for ones that change nothing (Send is already "sent").
 * A permanent bounce is a bounce; a temporary one is a delay, so the address isn't blocked for it.
 */
export function mapSesEvent(e: SesEvent): ProviderEvent | null {
  const id = e.mail?.messageId;
  const type = e.eventType ?? e.notificationType;
  if (!id || !type) return null;
  const now = new Date().toISOString();
  switch (type) {
    case "Delivery":
      return { providerId: id, event: "email.delivered", at: e.delivery?.timestamp ?? now, detail: null };
    case "DeliveryDelay":
      return { providerId: id, event: "email.delivery_delayed", at: e.deliveryDelay?.timestamp ?? now, detail: e.deliveryDelay?.delayType ?? null };
    case "Bounce": {
      const detail = e.bounce?.bouncedRecipients?.[0]?.diagnosticCode ?? e.bounce?.bounceSubType ?? e.bounce?.bounceType ?? null;
      const permanent = e.bounce?.bounceType !== "Transient";
      return { providerId: id, event: permanent ? "email.bounced" : "email.delivery_delayed", at: e.bounce?.timestamp ?? now, detail };
    }
    case "Complaint":
      return { providerId: id, event: "email.complained", at: e.complaint?.timestamp ?? now, detail: e.complaint?.complaintFeedbackType ?? null };
    case "Reject":
      return { providerId: id, event: "email.bounced", at: now, detail: e.reject?.reason ?? "Rejected" };
    default:
      return null;
  }
}
