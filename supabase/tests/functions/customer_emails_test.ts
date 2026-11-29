// deno test --allow-env --no-config supabase/tests/functions/customer_emails_test.ts
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildCustomerEmail, type EmailKind, money, type OutboxRow } from "../../functions/shared/customerEmails.ts";
import { makeUnsubscribeToken, readUnsubscribeToken } from "../../functions/shared/unsubscribeToken.ts";

const SITE = "https://shop.test";
/** Fixture amounts: 1.5 trays at 400 = 600, plus 100 delivery = 700. */
const FX = { orderNo: 1042, qty: 1.5, price: 400, line: 600, fee: 100, total: 700, sample: 1250.5, minSubject: 3 } as const;
const order = {
  shop: { name: "Mama <b>Mboga</b>", color: "#16a34a", phone: "0712 000 000", email: "hi@shop.test" },
  orderNumber: FX.orderNo, status: "pending_payment", fulfilment: "delivery", address: "Kilimani", zone: "Zone A",
  items: [{ name: "Eggs <script>", unit: "tray", quantity: FX.qty, unitPrice: FX.price, lineTotal: FX.line }],
  subtotal: FX.line, deliveryFee: FX.fee, discount: 0, total: FX.total,
  paymentMethod: "M-Pesa", paymentReference: "RCP123", receiptNumber: "TXN-1", rider: "Ray",
  holdEndsAt: "2026-11-29T12:30:00Z", createdAt: "2026-11-29T12:00:00Z",
};
const row = (kind: EmailKind, extra: Partial<OutboxRow> = {}): OutboxRow => ({
  id: "1", business_id: "b", kind, purpose: "service", to_email: "ann@t.test", to_name: "Ann Wanjiru",
  customer_id: "c1000000-0000-0000-0000-000000000000", payload: order, ...extra,
});

const KINDS: EmailKind[] = ["order_placed", "payment_received", "payment_failed", "order_preparing", "out_for_delivery",
  "ready_for_pickup", "order_completed", "order_cancelled", "review_request", "welcome", "promotion"];

Deno.test("every kind builds a subject and a page", () => {
  KINDS.forEach((kind) => {
    const e = buildCustomerEmail(row(kind), { site: SITE, unsubscribe: `${SITE}/u` });
    assert(e.subject.length > FX.minSubject, kind);
    assertStringIncludes(e.html, "<!DOCTYPE html>");
    assertStringIncludes(e.html, "Hello Ann,");
  });
});

Deno.test("names and items are escaped", () => {
  const e = buildCustomerEmail(row("order_placed"), { site: SITE });
  assert(!e.html.includes("<script>"));
  assert(!e.html.includes("<b>Mboga"));
  assertStringIncludes(e.html, "Eggs &#60;script&#62;");
});

Deno.test("amounts have 2 decimals, quantities at most 1", () => {
  assertEquals(money(FX.sample), "KSh 1,250.50");
  const e = buildCustomerEmail(row("payment_received"), { site: SITE });
  assertStringIncludes(e.html, "KSh 700.00");
  assertStringIncludes(e.html, "1.5 tray x KSh 400.00");
  assertStringIncludes(e.html, "TXN-1");
});

Deno.test("hold time in Kenya time, and links to the shop", () => {
  const e = buildCustomerEmail(row("order_placed"), { site: SITE });
  assertStringIncludes(e.html, "15:30");
  assertStringIncludes(e.html, `${SITE}/account/orders`);
  assertStringIncludes(buildCustomerEmail(row("review_request"), { site: SITE }).html, `${SITE}/reviews`);
});

Deno.test("why an order was cancelled", () => {
  const held = buildCustomerEmail(row("order_cancelled", { payload: { ...order, cancelReason: "hold_expired" } }), { site: SITE });
  assertStringIncludes(held.html, "held your items for 30 minutes");
});

Deno.test("only adverts carry the unsubscribe link", () => {
  const promo = buildCustomerEmail(row("promotion", { purpose: "promotion", payload: { shop: order.shop, headline: "December deals", discountLabel: "20% off", landing: "december" } }), { site: SITE, unsubscribe: `${SITE}/u` });
  assertStringIncludes(promo.html, "Unsubscribe from offers");
  assertStringIncludes(promo.html, `${SITE}/promo/december`);
  assertEquals(promo.subject, "December deals: 20% off");
  assert(!buildCustomerEmail(row("payment_received"), { site: SITE, unsubscribe: `${SITE}/u` }).html.includes("Unsubscribe"));
});

Deno.test("unsubscribe tokens can't be forged", async () => {
  const id = "c1000000-0000-0000-0000-000000000000";
  const token = await makeUnsubscribeToken(id, "secret-1");
  assertEquals(await readUnsubscribeToken(token, "secret-1"), id);
  assertEquals(await readUnsubscribeToken(token, "secret-2"), null);
  assertEquals(await readUnsubscribeToken(token.replace("c1", "c2"), "secret-1"), null);
  assertEquals(await readUnsubscribeToken("not-a-token", "secret-1"), null);
});
