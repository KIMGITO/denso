// supabase/functions/payment-sweep/payouts.ts
// Paystack's payouts to a business: once a day its paid settlements of the last two weeks are read,
// and the payments inside each are matched to ours by reference. record_paystack_payout (20261231038)
// moves this branch's own money out of the Paystack balance, once per payment, so reading the same
// settlement again changes nothing.

// deno-lint-ignore-file no-explicit-any
import { paystack } from "../card-payments/paystack.ts";

const LOOK_BACK_DAYS = 14;
const PAGE = 100;
/** Stops a page loop that never ends: 20,000 payments in one settlement. */
const MAX_PAGES = 200;

/** All rows of a Paystack list, or null when any page can't be read. */
async function readAll(secret: string, path: string): Promise<any[] | null> {
  const rows: any[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await paystack(secret, "GET", `${path}${path.includes("?") ? "&" : "?"}perPage=${PAGE}&page=${page}`);
    if (!res.ok || !Array.isArray(res.data)) return null;
    rows.push(...res.data);
    if (res.data.length < PAGE) return rows;
  }
  return null;
}

/** Returns how much was moved out of this branch's Paystack balance. */
export async function recordPayouts(admin: any, businessId: string, secret: string): Promise<number> {
  const from = new Date(Date.now() - LOOK_BACK_DAYS * 86400_000).toISOString();
  const settlements = await readAll(secret, `/settlement?status=success&from=${encodeURIComponent(from)}`);
  if (!settlements) throw new Error("Paystack's payouts couldn't be read.");
  let moved = 0;
  for (const s of settlements) {
    const payments = await readAll(secret, `/settlement/${s.id}/transactions`);
    if (!payments) {
      console.error("[payouts] settlement not read, tried again tomorrow:", businessId, s.id);
      continue;
    }
    const references = payments.map((p) => p.reference).filter((r) => typeof r === "string" && r.length > 0);
    if (references.length === 0) continue;
    const { data, error } = await admin.rpc("record_paystack_payout", {
      p_business_id: businessId,
      p_settlement_id: String(s.id),
      p_settled_on: String(s.settlement_date ?? s.updatedAt ?? new Date().toISOString()).slice(0, 10),
      p_references: references,
    });
    if (error) throw error;
    moved += Number(data ?? 0);
  }
  return moved;
}
