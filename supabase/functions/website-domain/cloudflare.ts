// Cloudflare for SaaS custom hostnames: register, read, remove, and what to store for each.
import { type CfHostname, type DnsRecord, FETCH_TIMEOUT_MS } from "./shared.ts";

const CF_API = "https://api.cloudflare.com/client/v4";

export function cfConfig(): { zone: string; token: string } | null {
  const zone = Deno.env.get("CF_SAAS_ZONE_ID");
  const token = Deno.env.get("CF_SAAS_API_TOKEN");
  return zone && token ? { zone, token } : null;
}

interface CfEnvelope {
  success?: boolean;
  errors?: { message?: string }[];
  result?: CfHostname;
}

async function cf(path: string, init: RequestInit = {}): Promise<CfHostname> {
  const cfg = cfConfig();
  if (!cfg) throw new Error("Own web addresses aren't switched on yet. Please contact us.");
  const res = await fetch(`${CF_API}/zones/${cfg.zone}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const body: CfEnvelope = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false || !body.result) {
    throw new Error(body.errors?.[0]?.message ?? `The web address service answered ${res.status}`);
  }
  return body.result;
}

export const getHostname = (id: string) => cf(`/custom_hostnames/${id}`);

export const createHostname = (hostname: string) =>
  cf("/custom_hostnames", {
    method: "POST",
    body: JSON.stringify({ hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } }),
  });

/** Removing never blocks the shop: a failure only leaves a hostname to tidy at Cloudflare. */
export async function deleteHostname(id: string | null | undefined): Promise<void> {
  if (!id || !cfConfig()) return;
  await cf(`/custom_hostnames/${id}`, { method: "DELETE" }).catch((err) =>
    console.error("[website-domain] cloudflare delete", id, (err as Error).message));
}

/** What the shop adds at its domain company: the CNAME, plus any check records Cloudflare asks for. */
function recordsFor(hostname: string, target: string | null, result: CfHostname): DnsRecord[] {
  const own = result.ownership_verification;
  return [
    ...(target ? [{ type: "CNAME" as const, name: hostname, value: target }] : []),
    ...(own?.name && own?.value ? [{ type: "TXT" as const, name: own.name, value: own.value }] : []),
    ...(result.ssl?.validation_records ?? [])
      .filter((v) => v.txt_name && v.txt_value)
      .map((v) => ({ type: "TXT" as const, name: v.txt_name as string, value: v.txt_value as string })),
  ];
}

const isActive = (result: CfHostname) => result.status === "active" && result.ssl?.status === "active";
const FAILED_STATES = new Set(["blocked", "moved"]);

/** What an address is now. A live one that stops working goes back to waiting, so visitors are no longer sent there. */
function statusOf(result: CfHostname): "active" | "failed" | "pending" {
  if (isActive(result)) return "active";
  return FAILED_STATES.has(result.status ?? "") ? "failed" : "pending";
}

function problem(result: CfHostname): string | null {
  const errors = [...(result.verification_errors ?? []), ...(result.ssl?.validation_errors ?? []).map((e) => e.message)];
  return errors.filter(Boolean).join(" ") || null;
}

/** The row to store for one Cloudflare answer. Hostname (DNS) and certificate are kept apart. */
export const domainRow = (hostname: string, target: string | null, result: CfHostname) => ({
  status: statusOf(result),
  hostname_status: result.status ?? null,
  ssl_status: result.ssl?.status ?? null,
  dns_records: recordsFor(hostname, target, result),
  last_error: problem(result),
  checked_at: new Date().toISOString(),
});
