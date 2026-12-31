// deno test --allow-env --allow-read --no-config supabase/tests/functions/customer_emails_test.ts
// Website order emails (20261218003) on the shared renderer (20261223001): money and quantities
// follow the number rules, times are Kenya time, links go to the shop, adverts alone unsubscribe.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { renderEmail, type RenderInput } from "../../functions/shared/email/render.ts";
import { money } from "../../functions/shared/email/format.ts";
import type { Payload } from "../../functions/shared/email/types.ts";
import { makeUnsubscribeToken, readUnsubscribeToken } from "../../functions/shared/unsubscribeToken.ts";

const SITE = "https://shop.test";
/** Fixture amounts: 1.5 trays at 400 = 600, plus 100 delivery = 700. */
const QTY = 1.5;
const PRICE = 400;
const LINE = 600;
const FEE = 100;
const TOTAL = 700;
const SAMPLE_AMOUNT = 1250.5;
const ORDER_NO = 1042;
const order: Payload = {
  shop: { name: "Mama Mboga", color: "#16a34a", phone: "0712 000 000", email: "hi@shop.test" },
  orderNumber: ORDER_NO, status: "pending_payment", fulfilment: "delivery", address: "Kilimani", zone: "Zone A",
  items: [{ name: "Eggs", unit: "tray", quantity: QTY, unitPrice: PRICE, lineTotal: LINE }],
  subtotal: LINE, deliveryFee: FEE, discount: 0, total: TOTAL,
  paymentMethod: "M-Pesa", paymentReference: "RCP123", receiptNumber: "TXN-1", rider: "Ray",
  holdEndsAt: "2026-11-29T12:30:00Z", createdAt: "2026-11-29T12:00:00Z",
};
const LINKS = { site: SITE, downloads: { android: "", windows: "", linux: "", page: "" } };
const make = (kind: string, extra: Partial<RenderInput> = {}) =>
  renderEmail({ kind, identity: "business", payload: order, toName: "Ann Wanjiru", links: LINKS, ...extra });

Deno.test("amounts have 2 decimals, quantities at most 1", () => {
  assertEquals(money(SAMPLE_AMOUNT), "KSh 1,250.50");
  const e = make("payment_received");
  assertStringIncludes(e.html, "KSh 700.00");
  assertStringIncludes(e.html, "1.5 tray x KSh 400.00");
  assertStringIncludes(e.html, "TXN-1");
  assertStringIncludes(e.text, "Hello Ann,");
});

Deno.test("hold time in Kenya time, and links to the shop", () => {
  assertStringIncludes(make("order_placed").html, "15:30");
  assertStringIncludes(make("order_placed").html, `${SITE}/account/orders`);
  assertStringIncludes(make("review_request").html, `${SITE}/reviews`);
});

Deno.test("why an order was cancelled", () => {
  assertStringIncludes(make("order_cancelled", { payload: { ...order, cancelReason: "hold_expired" } }).html, "held your items for 30 minutes");
});

Deno.test("only adverts carry the unsubscribe link", () => {
  const promo = make("promotion", {
    payload: { shop: order.shop, headline: "December deals", discountLabel: "20% off", landing: "december" },
    links: { ...LINKS, unsubscribe: `${SITE}/u` },
  });
  assertStringIncludes(promo.html, "Unsubscribe from these emails");
  assertStringIncludes(promo.html, `${SITE}/promotions/december`);
  assertEquals(promo.subject, "December deals: 20% off");
  assert(!make("payment_received").html.includes("Unsubscribe"));
});

Deno.test("unsubscribe tokens can't be forged", async () => {
  const id = "c1000000-0000-0000-0000-000000000000";
  const token = await makeUnsubscribeToken(id, "secret-1");
  assertEquals(await readUnsubscribeToken(token, "secret-1"), id);
  assertEquals(await readUnsubscribeToken(token, "secret-2"), null);
  assertEquals(await readUnsubscribeToken(token.replace("c1", "c2"), "secret-1"), null);
  assertEquals(await readUnsubscribeToken("not-a-token", "secret-1"), null);
});

// Cart reminder and back in stock (20261231088): today's prices, 2-decimal money, links to the shop.
const PRODUCT_ID = "d5200000-0000-0000-0000-000000000000";
const CART_TOTAL = 897.5;
Deno.test("cart reminder lists the items at today's prices and links to the cart", () => {
  const e = make("cart_reminder", {
    payload: {
      shop: order.shop,
      items: [
        { name: "Eggs tray", quantity: 2, unitPrice: PRICE, lineTotal: 800 },
        { name: "Milk 500ml", unit: "packet", quantity: 1.5, unitPrice: 65, lineTotal: 97.5 },
      ],
      total: CART_TOTAL,
    },
  });
  assertStringIncludes(e.subject, "2 items");
  assertStringIncludes(e.text, "Eggs tray");
  assertStringIncludes(e.text, "1.5 packet x KSh 65.00");
  assertStringIncludes(e.text, "KSh 897.50");
  assertStringIncludes(e.html, `${SITE}/cart`);
  assert(!e.html.includes("Unsubscribe"));
});

Deno.test("back in stock names the product and links to it", () => {
  const e = make("back_in_stock", { payload: { shop: order.shop, productId: PRODUCT_ID, productName: "Eggs tray", price: PRICE } });
  assertStringIncludes(e.subject, "Eggs tray is back in stock");
  assertStringIncludes(e.text, "KSh 400.00");
  assertStringIncludes(e.html, `${SITE}/products/${PRODUCT_ID}`);
});
