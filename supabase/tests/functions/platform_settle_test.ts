// deno test -A supabase/tests/functions/platform_settle_test.ts
// What Paystack's verify answer means for a payment to Denso POS. Paystack says "abandoned" for a card
// page that is still open (or whose first card was declined), so that is waiting, not failed.
import { assertEquals } from "jsr:@std/assert@1";
import { settlePlatformReference, verifyOutcome } from "../../functions/platform-pay/settle.ts";

const MINUTE = 60_000;
const OPEN = "The transaction was not completed";

Deno.test("an open card page is waiting, with no reason to show", () => {
  assertEquals(verifyOutcome({ status: "abandoned", gateway_response: OPEN }, "card", MINUTE), { outcome: "pending", reason: null });
});

Deno.test("a declined card leaves the page open: waiting, with the reason", () => {
  assertEquals(verifyOutcome({ status: "abandoned", gateway_response: "Declined" }, "card", MINUTE), { outcome: "pending", reason: "Declined" });
});

Deno.test("a card page past its window has failed", () => {
  assertEquals(verifyOutcome({ status: "abandoned", gateway_response: OPEN }, "card", 31 * MINUTE).outcome, "failed");
});

Deno.test("M-Pesa, failed and paid answers are as before", () => {
  assertEquals(verifyOutcome({ status: "abandoned", gateway_response: "Request cancelled by user" }, "mpesa", MINUTE),
    { outcome: "failed", reason: "Request cancelled by user" });
  assertEquals(verifyOutcome({ status: "failed", gateway_response: "Insufficient Funds" }, "card", MINUTE),
    { outcome: "failed", reason: "Insufficient Funds" });
  assertEquals(verifyOutcome({ status: "success" }, "card", MINUTE).outcome, "success");
});

// deno-lint-ignore no-explicit-any
function fakeAdmin(row: Record<string, unknown>): { admin: any; rpcs: string[] } {
  const rpcs: string[] = [];
  const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve({ data: row }) };
  return { rpcs, admin: { from: () => query, rpc: (name: string) => { rpcs.push(name); return Promise.resolve({ data: null, error: null }); } } };
}

Deno.test("asking about an open page does not close the payment", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ status: true, message: "ok", data: { status: "abandoned", gateway_response: OPEN } })));
  try {
    const { admin, rpcs } = fakeAdmin({ status: "pending", channel: "card", failure_reason: null, created_at: new Date().toISOString() });
    assertEquals(await settlePlatformReference(admin, "sk_test_x", "KKREF0001"), { status: "pending", reason: null });
    assertEquals(rpcs, []);
  } finally {
    globalThis.fetch = real;
  }
});
