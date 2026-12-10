// supabase/functions/website-domain/receiving.ts
// Does mail to a business's own domain reach us (own-domain email add-on, 20261231030)? Looks the
// domain's MX records up over DNS-over-HTTPS and compares them with the receiving host
// (RESEND_INBOUND_MX: the MX value Resend shows for receiving). Nothing is "receiving" on anyone's word.

const DOH = "https://cloudflare-dns.com/dns-query";
const DOH_TIMEOUT_MS = 8000;
const DNS_TYPE_MX = 15;

interface DohAnswer {
  Answer?: Array<{ type: number; data: string }>;
}

const clean = (host: string) => host.trim().toLowerCase().replace(/\.$/, "");

/** MX hosts from a DNS JSON answer, best (lowest number) first. */
export function mxHosts(answer: DohAnswer): string[] {
  return (answer.Answer ?? [])
    .filter((a) => a.type === DNS_TYPE_MX)
    .map((a) => {
      const [priority, host] = a.data.trim().split(/\s+/);
      return { priority: Number(priority), host: clean(host ?? "") };
    })
    .filter((m) => m.host)
    .sort((a, b) => a.priority - b.priority)
    .map((m) => m.host);
}

/** receiving when the receiving host is one of the MX hosts; else waiting, naming any other mail host found. */
export function receivingState(hosts: string[], expected: string): { status: "receiving" | "waiting"; existing: string[] } {
  const want = clean(expected);
  return hosts.includes(want) ? { status: "receiving", existing: [] } : { status: "waiting", existing: hosts };
}

export async function lookupMx(domain: string): Promise<string[]> {
  const res = await fetch(`${DOH}?name=${encodeURIComponent(domain)}&type=MX`, {
    headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(DOH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`DNS lookup failed (${res.status})`);
  return mxHosts(await res.json() as DohAnswer);
}

export const receivingHost = (): string | null => {
  const raw = Deno.env.get("RESEND_INBOUND_MX");
  return raw && raw.trim() ? clean(raw) : null;
};
