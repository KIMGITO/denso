// deno test --allow-env supabase/tests/functions/digitax_test.ts
// What a sale, a refund and a stock change send to DigiTax. The rules checked here are DigiTax's
// own, seen on its test system: total = quantity x price to the cent, a product once per sale,
// rates from 0 to 1, no date after today in UTC. The chain with real calls is
// supabase/tests/kra/digitax_end_to_end.sh.
import { assertEquals } from "jsr:@std/assert@1";
import { lineTotals, type SaleLine, saleRows } from "../../functions/kra-etims/etims.ts";
import {
  classCodeFor,
  digitaxDate,
  type DigitaxItem,
  digitaxSignature,
  isTestKey,
  lineAmounts,
  refundItems,
  saleItems,
  signedAt,
  stockMove,
} from "../../functions/kra-etims/digitax.ts";

const line = (id: string, product: string | null, price: number, qty: number, disc = 0, vat = "B"): SaleLine => ({
  id, product_id: product, product_name: `Product ${product}`, unit_price: price, quantity: qty, discount_percentage: disc, unit: "pcs", vat_type: vat,
});
const build = (tx: Parameters<typeof saleRows>[0], lines: SaleLine[]) => {
  const rows = saleRows(tx, lines, "D");
  return saleItems(rows, lineTotals(rows, Number(tx.final_total)), new Map(lines.map((l) => [l.id, l.product_id])), "99010000");
};
const round2 = (n: number) => Math.round(n * 100) / 100;

Deno.test("total is quantity x price to the cent, and discounts bring it to what was paid", () => {
  const cases: [number, number, number, string][] = [[116, 2, 208.8, "B"], [33.3333, 3, 100, "D"], [38.6628, 3, 115.99, "B"], [33.33, 0.5, 16.68, "A"], [50, 1, 0, "B"], [0, 1, 0, "D"]];
  for (const [price, qty, net, type] of cases) {
    const a = lineAmounts(price, qty, net, type);
    assertEquals(a.total_amount, round2(a.unit_price * a.quantity));
    assertEquals(round2(a.total_amount - a.discount_amount), net);
    assertEquals(round2(a.taxable_amount + a.tax_amount), net);
    assertEquals(a.discount_rate >= 0 && a.discount_rate <= 1 && a.discount_amount >= 0, true);
  }
  assertEquals(lineAmounts(116, 2, 208.8, "B"), {
    quantity: 2, unit_price: 116, total_amount: 232, discount_rate: 0.1, discount_amount: 23.2, taxable_amount: 180, tax_amount: 28.8,
  });
});

Deno.test("the same product on two lines goes once, with both quantities and amounts", () => {
  const items = build({ total: 300, discount: 10, tax: 0, final_total: 290 }, [line("l1", "p1", 100, 1), line("l2", "p2", 50, 2), line("l3", "p1", 100, 1, 10)]);
  assertEquals(items.map((i) => [i.barCode, i.qty, i.net, i.lineIds]), [["p1", 2, 190, ["l1", "l3"]], ["p2", 2, 100, ["l2"]]]);
});

Deno.test("delivery and typed-in lines hold no stock; products do", () => {
  const items = build({ total: 100, discount: 0, tax: 0, final_total: 250, is_delivery: true, delivery_fee: 150 }, [line("l1", "p1", 50, 1), line("l2", null, 50, 1)]);
  assertEquals(items.map((i) => [i.barCode, i.productId, i.classCode]), [["p1", "p1", "99010000"], ["line-l2", null, "99010000"], ["delivery", null, "99020000"]]);
});

Deno.test("exempt and zero-rated goods get their own class code unless the shop chose one", () => {
  assertEquals([classCodeFor("A", "99010000", false), classCodeFor("C", "99010000", false), classCodeFor("B", "99010000", false)], ["99011000", "99032000", "99010000"]);
  assertEquals(classCodeFor("A", "50180000", false), "50180000");
});

Deno.test("a refund uses the sale's price and VAT type, joining lines of one product", () => {
  const sold: DigitaxItem[] = [{ lineIds: ["l1", "l2"], barCode: "p1", productId: "p1", name: "Soda", taxType: "B", classCode: "99010000", price: 116, qty: 4, net: 464 }];
  const back = refundItems([
    { transaction_item_id: "l1", name: "Soda", quantity: 1, line_total: 116 },
    { transaction_item_id: "l2", name: "Soda", quantity: 0.5, line_total: 58 },
  ], sold);
  if ("error" in back) throw new Error(back.error);
  assertEquals(back.map((i) => [i.barCode, i.qty, i.net, i.price, i.taxType]), [["p1", 1.5, 174, 116, "B"]]);
  assertEquals("error" in refundItems([{ transaction_item_id: "other", name: "Tea", quantity: 1, line_total: 5 }], sold), true);
});

Deno.test("stock: one movement for the difference, none when they agree", () => {
  const t = { name: "Soda", unit: null, price: 1, vat_type: "B", target: 0, busy: false, move_in: "02", move_out: "15" };
  assertEquals(stockMove("i", 4, 10.5, t), { item_id: "i", quantity: 6.5, action: "ADD", movement_type: "02" });
  assertEquals(stockMove("i", 4.1, 4, t), { item_id: "i", quantity: 0.1, action: "DEDUCT", movement_type: "15" });
  assertEquals(stockMove("i", 0.3, 0.1 + 0.2, t), null);
});

Deno.test("dates: the Kenyan day, but never after today in UTC", () => {
  assertEquals(digitaxDate("2026-12-14T10:00:00Z", new Date("2026-12-14T10:00:00Z")), "2026-12-14");
  // 00:30 on the 15th in Nairobi is still the 14th in UTC, and DigiTax refuses the 15th.
  assertEquals(digitaxDate("2026-12-14T21:30:00Z", new Date("2026-12-14T21:30:00Z")), "2026-12-14");
  assertEquals(digitaxDate("2026-12-14T21:30:00Z", new Date("2026-12-15T06:00:00Z")), "2026-12-15");
  assertEquals(signedAt("14/12/2026", "10:55:56 AM"), "14/12/2026 13:55:56");
  assertEquals(signedAt("14/12/2026", "12:05:00 AM"), "14/12/2026 03:05:00");
});

Deno.test("the signature keeps the PIN KRA signed under, from the QR link", () => {
  const s = digitaxSignature({ invoice_number: 7, receipt_number: 9, serial_number: "KRARVS1", internal_data: "I", receipt_signature: "SIG",
    etims_url: "https://etims-sbx.kra.go.ke/x?Data=P052100681P01SIG", date: "14/12/2026", time: "10:55:56 AM" }, "P000000000P", "00");
  assertEquals([s.kra_pin, s.branch_id, s.invoice_no, s.rcpt_no, s.sdc_id], ["P052100681P", "01", 7, 9, "KRARVS1"]);
});

Deno.test("test keys are told from live ones", () => {
  assertEquals([isTestKey("ABC_TEST_1"), isTestKey("ABC_LIVE_1"), isTestKey("latest1")], [true, false, false]);
});

Deno.test("packs: 2 trays of 30 at 450 go to KRA as 60 eggs, never under what was paid", () => {
  const tray = { ...line("l1", "egg", 450, 2), pack_size: 30 };
  const [item] = build({ id: "t", total: 900, discount: 0, tax: 0, final_total: 900, payment_method: "Cash" } as never, [tray]);
  const sent = lineAmounts(item.price, item.qty, item.net, item.taxType);
  assertEquals(sent.quantity, 60);
  assertEquals(sent.total_amount >= 900 && sent.total_amount < 900 + 60 * 0.01, true);
  assertEquals(round2(sent.total_amount - sent.discount_amount), 900);
});

Deno.test("packs: refunding 1 tray of 30 gives back 30 eggs", () => {
  const sold: DigitaxItem[] = [{ lineIds: ["l1"], barCode: "egg", productId: "egg", name: "Eggs", taxType: "D", classCode: "99010000", price: 15, qty: 60, net: 900 }];
  const back = refundItems([{ transaction_item_id: "l1", name: "Eggs", quantity: 1, line_total: 450, pack_size: 30 }], sold);
  if ("error" in back) throw new Error(back.error);
  assertEquals(back.map((i) => [i.qty, i.net]), [[30, 450]]);
});
