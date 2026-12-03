// Resend sending domains: a business's own domain for its emails (20261226001). Mail comes from
// it only once Resend says it is verified (fn_email_shop); until then the platform's address.
import { type Db, FETCH_TIMEOUT_MS, type ResendDomain, type ResendRecord } from "./shared.ts";

const RESEND_API = "https://api.resend.com";
/** Resend region for new sending domains (eu-west-1 is the nearest to Kenya they offer). */
const RESEND_REGION = Deno.env.get("RESEND_DOMAIN_REGION") || "eu-west-1";

export const resendConfigured = () => !!Deno.env.get("RESEND_API_KEY");

interface ResendError {
  message?: string;
  name?: string;
}

async function resend<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${RESEND_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY") ?? ""}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = body as ResendError;
    throw new Error(err.message || err.name || `The email service answered ${res.status}`);
  }
  return body as T;
}

export const getDomain = (id: string) => resend<ResendDomain>(`/domains/${id}`);
export const createDomain = (name: string) =>
  resend<ResendDomain>("/domains", { method: "POST", body: JSON.stringify({ name, region: RESEND_REGION }) });

/** Asks Resend to look for the records now (it also checks by itself for a while). */
export async function verifyDomain(id: string): Promise<void> {
  await resend<unknown>(`/domains/${id}/verify`, { method: "POST" }).catch((err) =>
    console.warn("[website-domain] resend verify", id, (err as Error).message));
}

/** Every domain left at Resend uses up one of the plan's domains, so a failure is logged. */
export async function deleteDomain(id: string | null | undefined): Promise<void> {
  if (!id || !resendConfigured()) return;
  await resend<unknown>(`/domains/${id}`, { method: "DELETE" }).catch((err) =>
    console.error("[website-domain] resend delete (remove it in the Resend dashboard)", id, (err as Error).message));
}

/** Resend's records as the app shows them. */
export const emailRecords = (records: ResendRecord[] | undefined) =>
  (records ?? []).map((r) => ({
    record: r.record, type: r.type, name: r.name, value: r.value, status: r.status,
    ...(r.priority != null ? { priority: r.priority } : {}),
  }));

/** Stores what Resend says about a domain (the same path the webhook uses). */
export async function storeDomain(admin: Db, domain: ResendDomain): Promise<void> {
  const { error } = await admin.rpc("fn_email_domain_event", {
    p_resend_id: domain.id, p_status: domain.status, p_records: emailRecords(domain.records),
  });
  if (error) throw new Error(error.message);
}
