// deno test --allow-env --allow-read --no-config supabase/tests/functions/business_from_test.ts
// Business email add-ons (20261231030): the address a business email asks people to answer to.
import { assertEquals } from "jsr:@std/assert@1";
import { inboxReplyAddress } from "../../functions/shared/mailer.ts";

Deno.test("a handle gives a clean reply address, no random key", () => {
  assertEquals(inboxReplyAddress("order_placed", "denso.co.ke", "3fa9c0d1e2", "business", { handle: "kaykays" }), "orders.kaykays@denso.co.ke");
  assertEquals(inboxReplyAddress("low_stock_digest", "denso.co.ke", "3fa9c0d1e2", "business", { handle: "kaykays" }), "kaykays@denso.co.ke");
});

Deno.test("an own receiving domain wins over a handle", () => {
  assertEquals(inboxReplyAddress("sales_invoice_sent", "denso.co.ke", "3fa9c0d1e2", "business",
    { handle: "kaykays", receivingDomain: "kaykays.co.ke" }), "billing@kaykays.co.ke");
});

Deno.test("no add-on: exactly the address as before", () => {
  assertEquals(inboxReplyAddress("sales_invoice_sent", "in.example", "3fa9c0d1e2", "business"), "billing+3fa9c0d1e2@in.example");
  assertEquals(inboxReplyAddress("sales_invoice_sent", "in.example", "3fa9c0d1e2", "business", {}), "billing+3fa9c0d1e2@in.example");
});

Deno.test("receiving off or the platform's own mail ignores the business options", () => {
  assertEquals(inboxReplyAddress("order_placed", undefined, "3fa9c0d1e2", "business", { handle: "kaykays" }), undefined);
  assertEquals(inboxReplyAddress("welcome", "denso.co.ke", undefined, "platform", { handle: "kaykays" }), "welcome@denso.co.ke");
});
