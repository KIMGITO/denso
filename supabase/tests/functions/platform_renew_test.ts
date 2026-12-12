// deno test -A supabase/tests/functions/platform_renew_test.ts
// Automatic renewals (20261231037): platform-pay "renew" charges the saved card for one renewal
// charge; saveCardIfAsked keeps a card only when Paystack says it can be reused.
import { assertEquals } from "jsr:@std/assert@1";
import { type RenewDeps, renewCharge } from "../../functions/platform-pay/renew.ts";
import { type RpcClient, saveCardIfAsked } from "../../functions/platform-pay/settle.ts";
import type { PaystackResult } from "../../functions/card-payments/paystack.ts";

type Call = { name: string; args: Record<string, unknown> };

const PRICE = 6000;
const FEE = 92;
const AMOUNT = PRICE + FEE;
const CENTS_PER_SHILLING = 100;
const AMOUNT_SUBUNITS = AMOUNT * CENTS_PER_SHILLING;
const HTTP_OK = 200;
const HTTP_BAD = 400;
const OPEN_CARD = { charge_id: "c1", tenant_id: "t1", status: "open", authorization_code: "AUTH_1", email: "o@t.test" };

function fakeDeps(paystackAnswer: () => Promise<PaystackResult>, card: unknown = OPEN_CARD) {
  const rpcs: Call[] = [];
  const paystackCalls: Call[] = [];
  const settled: string[] = [];
  const deps: RenewDeps = {
    rpc: (name, args) => {
      rpcs.push({ name, args });
      if (name === "platform_renewal_card") return Promise.resolve({ data: card, error: null });
      if (name === "platform_start_attempt") {
        return Promise.resolve({ data: { amount: AMOUNT, price_part: PRICE, fee: FEE }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    paystack: (method, path, body) => {
      paystackCalls.push({ name: `${method} ${path}`, args: body as Record<string, unknown> });
      return paystackAnswer();
    },
    settle: (reference) => {
      settled.push(reference);
      return Promise.resolve({ status: "paid", reason: null });
    },
    newReference: () => "KKREF0001",
  };
  return { deps, rpcs, paystackCalls, settled };
}

const answer = (data: unknown, ok = true) => (): Promise<PaystackResult> =>
  Promise.resolve({ ok, status: ok ? HTTP_OK : HTTP_BAD, message: ok ? "ok" : "Declined", data });

function fakeAdmin(result: unknown) {
  const calls: Call[] = [];
  const admin: RpcClient = {
    rpc: (name, args) => {
      calls.push({ name, args });
      return Promise.resolve({ data: result, error: null });
    },
  };
  return { admin, calls };
}

Deno.test("a successful charge is settled from Paystack's own record", async () => {
  const f = fakeDeps(answer({ status: "success" }));
  const r = await renewCharge(f.deps, "c1");
  assertEquals(r.status, "paid");
  assertEquals(f.settled, ["KKREF0001"]);
  const start = f.rpcs.find((c) => c.name === "platform_start_attempt");
  assertEquals(start?.args.p_auto, true);
  assertEquals(start?.args.p_channel, "card");
  assertEquals(f.paystackCalls[0].name, "POST /transaction/charge_authorization");
  assertEquals(f.paystackCalls[0].args.amount, AMOUNT_SUBUNITS);
  assertEquals(f.paystackCalls[0].args.authorization_code, "AUTH_1");
  assertEquals(f.paystackCalls[0].args.currency, "KES");
});

Deno.test("a declined charge is one failed try with Paystack's reason", async () => {
  const f = fakeDeps(answer({ status: "failed", gateway_response: "Insufficient Funds" }));
  const r = await renewCharge(f.deps, "c1");
  assertEquals(r.status, "failed");
  assertEquals(f.settled, []);
  const failed = f.rpcs.find((c) => c.name === "platform_attempt_failed");
  assertEquals(failed?.args, { p_reference: "KKREF0001", p_reason: "Insufficient Funds" });
});

Deno.test("a charge that asks for an OTP or is pending counts as a failed try", async () => {
  const results = await Promise.all(["send_otp", "pending", "open_url"].map(async (status) => {
    const f = fakeDeps(answer({ status }));
    const r = await renewCharge(f.deps, "c1");
    return `${r.status}:${f.rpcs.filter((c) => c.name === "platform_attempt_failed").length}`;
  }));
  assertEquals(results, ["failed:1", "failed:1", "failed:1"]);
});

Deno.test("an HTTP error or no answer is a failed try", async () => {
  const f = fakeDeps(answer(null, false));
  assertEquals((await renewCharge(f.deps, "c1")).status, "failed");
  const g = fakeDeps(() => Promise.reject(new Error("timeout")));
  assertEquals((await renewCharge(g.deps, "c1")).status, "failed");
  assertEquals(g.rpcs.find((c) => c.name === "platform_attempt_failed")?.args.p_reason, "Paystack did not answer in time");
});

Deno.test("no card, or a charge no longer open: nothing is charged", async () => {
  const f = fakeDeps(answer({ status: "success" }), null);
  assertEquals((await renewCharge(f.deps, "c1")).status, "skipped");
  assertEquals(f.paystackCalls.length, 0);
  const g = fakeDeps(answer({ status: "success" }), { ...OPEN_CARD, status: "approved" });
  assertEquals((await renewCharge(g.deps, "c1")).status, "skipped");
  assertEquals(g.paystackCalls.length, 0);
});

Deno.test("saveCardIfAsked passes the authorization and email to the database", async () => {
  const { admin, calls } = fakeAdmin("saved");
  const auth = { authorization_code: "AUTH_9", reusable: true, last4: "4081" };
  assertEquals(await saveCardIfAsked(admin, "KKREF1", { authorization: auth, customer: { email: "o@t.test" } }), "saved");
  assertEquals(calls[0], { name: "platform_save_card", args: { p_reference: "KKREF1", p_authorization: auth, p_email: "o@t.test" } });
});

Deno.test("saveCardIfAsked asks nothing when Paystack sent no authorization", async () => {
  const { admin, calls } = fakeAdmin(null);
  assertEquals(await saveCardIfAsked(admin, "KKREF1", { channel: "mobile_money" }), "not_asked");
  assertEquals(calls.length, 0);
});
