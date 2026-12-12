// deno test -A supabase/tests/functions/paystack_prompt_test.ts
// M-Pesa and Airtel prompts through Paystack (20261231038): what is sent, and that a prompt is
// settled only from Paystack's own record of it.
import { assertEquals } from "jsr:@std/assert@1";
import { sendPaystackPrompt, settlePaystackPrompt } from "../../functions/mpesa-payments/paystackPrompt.ts";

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
