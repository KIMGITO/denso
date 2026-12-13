// deno test -A supabase/tests/functions/paystack_prompt_test.ts
// M-Pesa and Airtel prompts through Paystack (20261231038): what is sent, and that a prompt is
// settled only from Paystack's own record of it.
import { assertEquals } from "jsr:@std/assert@1";
import { findPayment } from "../../functions/card-webhook/findPayment.ts";
import { realEmail } from "../../functions/mpesa-payments/paystackPrompt.ts";
import { paidMethod } from "../../functions/card-payments/paystack.ts";
import { settleOverduePrompt } from "../../functions/mpesa-payments/settle.ts";
import { recordPayouts } from "../../functions/payment-sweep/payouts.ts";
import { refreshCardPayment } from "../../functions/card-payments/settle.ts";
import { linkChannels, promptBlocksLink, sendPaystackPrompt, settlePaystackPrompt } from "../../functions/mpesa-payments/paystackPrompt.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const PHONE = "254712345678";
const SEND = { reference: "KKREF1", phone: PHONE, amount: 1000, email: "c@t.test", network: "mpesa" as const, purpose: "till" as const };

/** An admin client that only records rpc calls. */
export function fakeAdmin(result: unknown = "recorded") {
  const rpcs: { name: string; args: Any }[] = [];
  return { rpcs, admin: { rpc: (name: string, args: Any) => { rpcs.push({ name, args }); return Promise.resolve({ data: result, error: null }); } } as Any };
}
/** Runs fn with Paystack answering `status`/`body`, or never answering. Returns what was asked. */
export async function withPaystack(reply: { http?: number; body?: Any } | "silent", fn: () => Promise<unknown>) {
  const real = globalThis.fetch;
  const asked: { url: string; body: Any }[] = [];
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    asked.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    if (reply === "silent") return Promise.reject(new DOMException("timed out", "TimeoutError"));
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.http ?? 200 }));
  }) as Any;
  try { return { asked, out: await fn() as Any }; } finally { globalThis.fetch = real; }
}
const verified = (data: Any) => ({ body: { status: true, data } });

Deno.test("an M-Pesa prompt asks Paystack for the exact amount on that phone", async () => {
  const { admin, rpcs } = fakeAdmin();
  const { asked, out } = await withPaystack(verified({ status: "pay_offline" }), () => sendPaystackPrompt(admin, "sk_test_x", SEND));
  assertEquals(out, { sent: true });
  assertEquals(asked[0].url, "https://api.paystack.co/charge");
  assertEquals(asked[0].body.amount, 100000);
  assertEquals(asked[0].body.currency, "KES");
  assertEquals(asked[0].body.reference, "KKREF1");
  assertEquals(asked[0].body.mobile_money, { phone: "+254712345678", provider: "mpesa" });
  assertEquals(rpcs, []);
});

Deno.test("an Airtel prompt goes to Paystack's Airtel", async () => {
  const { admin } = fakeAdmin();
  const { asked } = await withPaystack(verified({ status: "pay_offline" }), () => sendPaystackPrompt(admin, "sk_test_x", { ...SEND, network: "atl" }));
  assertEquals(asked[0].body.mobile_money.provider, "atl");
});

for (const [name, reply] of [
  ["refused", { http: 400, body: { status: false, message: "Channel not enabled" } }],
  ["failed at once", { body: { status: true, data: { status: "failed", message: "Channel not enabled" } } }],
] as const) {
  Deno.test(`${name}: says why and closes the prompt`, async () => {
    const { admin, rpcs } = fakeAdmin("failed");
    const { out } = await withPaystack(reply, () => sendPaystackPrompt(admin, "sk_test_x", SEND));
    assertEquals(out, { sent: false, uncertain: false, detail: "Channel not enabled" });
    assertEquals(rpcs.length, 1);
    assertEquals(rpcs[0].name, "settle_paystack_prompt");
    assertEquals([rpcs[0].args.p_success, rpcs[0].args.p_raw.reason], [false, "Not sent: Channel not enabled"]);
  });
}

Deno.test("no answer: the prompt may still arrive, so it keeps waiting", async () => {
  const { admin, rpcs } = fakeAdmin();
  const { out } = await withPaystack("silent", () => sendPaystackPrompt(admin, "sk_test_x", SEND));
  assertEquals([out.sent, out.uncertain], [false, true]);
  assertEquals(rpcs, []);
});

Deno.test("paid: the amount and the fee are Paystack's", async () => {
  const { admin, rpcs } = fakeAdmin();
  const { asked, out } = await withPaystack(verified({ status: "success", amount: 100000, fees: 1500, currency: "KES", id: 9, channel: "mobile_money" }),
    () => settlePaystackPrompt(admin, "sk_test_x", { reference: "KKREF1", amount: 1000 }));
  assertEquals(asked[0].url, "https://api.paystack.co/transaction/verify/KKREF1");
  assertEquals(out, { status: "Completed" });
  assertEquals(rpcs[0].name, "settle_paystack_prompt");
  assertEquals([rpcs[0].args.p_reference, rpcs[0].args.p_success, rpcs[0].args.p_amount, rpcs[0].args.p_fee], ["KKREF1", true, 1000, 15]);
});

Deno.test("not paid: Paystack's reason is kept", async () => {
  const { admin, rpcs } = fakeAdmin("failed");
  const { out } = await withPaystack(verified({ status: "failed", amount: 100000, currency: "KES", gateway_response: "Request cancelled by user" }),
    () => settlePaystackPrompt(admin, "sk_test_x", { reference: "KKREF1", amount: 1000 }));
  assertEquals(out, { status: "Failed" });
  assertEquals([rpcs[0].args.p_success, rpcs[0].args.p_raw.reason], [false, "Request cancelled by user"]);
});

for (const [name, reply] of [
  ["still waiting", verified({ status: "ongoing", currency: "KES" })],
  ["pending", verified({ status: "pending", currency: "KES" })],
  ["Paystack has a problem", { http: 500, body: {} }],
  ["paid in another currency", verified({ status: "success", amount: 100000, currency: "USD" })],
] as const) {
  Deno.test(`${name}: nothing is recorded`, async () => {
    const { admin, rpcs } = fakeAdmin();
    const { out } = await withPaystack(reply, () => settlePaystackPrompt(admin, "sk_test_x", { reference: "KKREF1", amount: 1000 }));
    assertEquals(out, { status: "Pending" });
    assertEquals(rpcs, []);
  });
}

/** Tables with rows; supports select().eq()...maybeSingle(). */
function fakeTables(tables: Record<string, Any[]>) {
  const from = (table: string) => {
    let rows = tables[table] ?? [];
    const q: Any = {
      select: () => q,
      eq: (col: string, v: unknown) => { rows = rows.filter((r) => r[col] === v); return q; },
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
    };
    return q;
  };
  const rpcs: string[] = [];
  return { rpcs, admin: { from, rpc: (name: string) => { rpcs.push(name); return Promise.resolve({ data: "recorded", error: null }); } } as Any };
}

Deno.test("findPayment: cards, then Paystack prompts, never a Daraja or Airtel one", async () => {
  const { admin } = fakeTables({
    card_payments: [{ id: 1, reference: "C1", provider_reference: "PRQ1" }],
    mpesa_transactions: [{ id: 2, checkout_request_id: "M1", provider: "paystack" }, { id: 3, checkout_request_id: "M2", provider: "daraja" }],
    airtel_transactions: [{ id: 4, reference: "A1", provider: "paystack" }, { id: 5, reference: "A2", provider: "airtel" }],
  });
  const kind = async (...refs: string[]) => { const f = await findPayment(admin, refs); return f && `${f.kind}:${f.row.id}`; };
  assertEquals(await kind("C1"), "card:1");
  assertEquals(await kind("PRQ1"), "card:1");
  assertEquals(await kind("M1"), "mpesa:2");
  assertEquals(await kind("A1"), "airtel:4");
  assertEquals(await kind("M2"), null);
  assertEquals(await kind("A2"), null);
  assertEquals(await kind(), null);
});

const OVERDUE = { business_id: "b1", checkout_request_id: "M1", created_at: new Date(Date.now() - 400_000).toISOString(), amount: 1000 };
const DARAJA: Any = { businessId: "b1", environment: "sandbox", consumerKey: "k", consumerSecret: "s", passkey: "p", shortcode: "174379" };

Deno.test("sweep: a Paystack prompt asks Paystack, even when the shop has Daraja now", async () => {
  Deno.env.set("SYSTEM_ENV", "test");
  const { admin, rpcs } = fakeTables({ card_payment_secrets: [{ business_id: "b1", secret_key: "sk_live_x" }] });
  const { asked, out } = await withPaystack(verified({ status: "success", amount: 100000, fees: 1500, currency: "KES" }),
    () => settleOverduePrompt(admin, { ...OVERDUE, provider: "paystack" }, () => Promise.resolve(DARAJA)));
  assertEquals(asked.map((a) => a.url), ["https://api.paystack.co/transaction/verify/M1"]);
  assertEquals([out.status, rpcs], ["Completed", ["settle_paystack_prompt"]]);
});

Deno.test("sweep: Paystack disconnected, the prompt stays waiting", async () => {
  const { admin, rpcs } = fakeTables({});
  const { asked, out } = await withPaystack("silent", () => settleOverduePrompt(admin, { ...OVERDUE, provider: "paystack" }, () => Promise.resolve(DARAJA)));
  assertEquals([asked.length, out.status, rpcs.length], [0, "Pending", 0]);
});

Deno.test("sweep: a Daraja prompt never asks Paystack", async () => {
  const { admin } = fakeTables({ card_payment_secrets: [{ business_id: "b1", secret_key: "sk_live_x" }] });
  const { asked } = await withPaystack({ http: 500, body: {} }, () => settleOverduePrompt(admin, { ...OVERDUE, provider: "daraja" }, () => Promise.resolve(DARAJA)).catch(() => null));
  assertEquals(asked.some((a) => a.url.includes("paystack")), false);
});

Deno.test("paidMethod: what a payment link was paid with", () => {
  assertEquals(paidMethod({ channel: "card" }), "Card");
  assertEquals(paidMethod({}), "Card");
  assertEquals(paidMethod({ channel: "mobile_money", authorization: { bank: "M-PESA" } }), "M-Pesa");
  assertEquals(paidMethod({ channel: "mobile_money", authorization: { bank: "Airtel Money" } }), "Airtel Money");
  assertEquals(paidMethod({ channel: "mobile_money", authorization: { bank: "ATL_KE" } }), "Airtel Money");
  assertEquals(paidMethod({ channel: "mobile_money" }), "M-Pesa");
});

/** Paystack answering by path; unknown paths fail. */
async function withPaths(paths: Record<string, Any>, fn: () => Promise<unknown>) {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = ((url: string) => {
    const path = String(url).replace("https://api.paystack.co", "");
    asked.push(path);
    const key = Object.keys(paths).find((k) => path.startsWith(k));
    return Promise.resolve(new Response(JSON.stringify(key ? { status: true, data: paths[key] } : { status: false }), { status: key ? 200 : 500 }));
  }) as Any;
  try { return { asked, out: await fn() }; } finally { globalThis.fetch = real; }
}
const settlement = (id: number) => ({ id, status: "success", settlement_date: "2026-12-10T00:00:00.000Z", effective_amount: 1 });

Deno.test("payouts: every page of every paid settlement is matched by reference", async () => {
  const { admin, rpcs } = fakeAdmin(100);
  const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ reference: `R${from + i}`, status: "success" }));
  const { asked, out } = await withPaths({
    "/settlement?": [settlement(1)],
    "/settlement/1/transactions?perPage=100&page=1": page(0, 100),
    "/settlement/1/transactions?perPage=100&page=2": page(100, 3),
  }, () => recordPayouts(admin, "b1", "sk_live_x"));
  assertEquals(asked[0].includes("status=success") && asked[0].includes("from="), true);
  assertEquals(rpcs.length, 1);
  assertEquals([rpcs[0].name, rpcs[0].args.p_settlement_id, rpcs[0].args.p_settled_on, rpcs[0].args.p_references.length],
    ["record_paystack_payout", "1", "2026-12-10", 103]);
  assertEquals(out, 100);
});

Deno.test("payouts: a settlement that can't be read whole records nothing", async () => {
  const { admin, rpcs } = fakeAdmin(100);
  await withPaths({
    "/settlement?": [settlement(1), settlement(2)],
    "/settlement/2/transactions?perPage=100&page=1": [{ reference: "R9" }],
  }, () => recordPayouts(admin, "b1", "sk_live_x"));
  assertEquals(rpcs.map((r) => r.args.p_settlement_id), ["2"]);
});

Deno.test("a payment link takes phones, and cards only when they are on", () => {
  assertEquals(linkChannels(true, true), ["mobile_money", "card"]);
  assertEquals(linkChannels(true, false), ["mobile_money"]);
  assertEquals(linkChannels(false, true), ["card"]);
});

const PROMPT = { business_id: "b1", provider: "paystack", checkout_request_id: "M1", amount: 1000, status: "Pending" };
const KEY = { card_payment_secrets: [{ business_id: "b1", secret_key: "sk_live_x" }] };
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
for (const [name, row, paystackSays, expected] of [
  ["failed already", { ...PROMPT, status: "Failed", created_at: ago(5) }, "pending", null],
  ["paid already", { ...PROMPT, status: "Completed", created_at: ago(5) }, "pending", "This prompt was just paid."],
  ["paid a moment ago", { ...PROMPT, created_at: ago(200) }, "success", "This prompt was just paid."],
  ["still on the phone", { ...PROMPT, created_at: ago(60) }, "pending", "Wait for the prompt to finish."],
  ["over 180 seconds", { ...PROMPT, created_at: ago(200) }, "pending", null],
  ["cancelled just now", { ...PROMPT, created_at: ago(20) }, "failed", null],
  ["typing the PIN", { ...PROMPT, created_at: ago(40) }, "abandoned", "Wait for the prompt to finish."],
  ["never answered", { ...PROMPT, created_at: ago(200) }, "abandoned", null],
] as const) {
  Deno.test(`link after a prompt, ${name}`, async () => {
    const { admin } = fakeTables(KEY);
    const { out } = await withPaystack(verified({ status: paystackSays, amount: 100000, fees: 0, currency: "KES" }), () => promptBlocksLink(admin, row));
    assertEquals(out, expected);
  });
}

Deno.test("a link page the customer is still on is not a failed payment", async () => {
  const { admin, rpcs } = fakeTables(KEY);
  const row = { business_id: "b1", status: "pending", channel: "online", reference: "C1", currency: "KES", created_at: ago(60) };
  const { out } = await withPaystack(verified({ status: "abandoned", currency: "KES" }), () => refreshCardPayment(admin, row));
  assertEquals([out.status, rpcs.length], ["pending", 0]);
  const later = await withPaystack(verified({ status: "abandoned", currency: "KES" }), () => refreshCardPayment(admin, { ...row, created_at: ago(2000) }));
  assertEquals([later.out.status, rpcs], ["failed", ["settle_paystack_card"]]);
});

Deno.test("a shopper's placeholder login address is never given to Paystack", () => {
  assertEquals(realEmail("shopper-1@shoppers.invalid", "Jane@X.test"), "Jane@X.test");
  assertEquals(realEmail("", null, "shopper-2@shoppers.invalid"), null);
  assertEquals(realEmail("not an email", "a@b.test"), "a@b.test");
});
