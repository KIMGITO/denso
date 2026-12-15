// deno test --allow-env supabase/tests/functions/kra_etims_test.ts
// The line amounts every KRA provider is sent (and the monthly KRA file's lines repeat, in SQL):
// lines add up to what the customer paid, each line carries its VAT type, VAT sits inside the
// amount, and delivery is a no-VAT line. The amounts are in kra_etims_cases.json.
// Direct KRA (OSCU) item lists were removed in 20261231062; DigiTax's are in digitax_test.ts.
import { assertEquals } from "jsr:@std/assert@1";
import cases from "./kra_etims_cases.json" with { type: "json" };
import { lineTotals, retryDelayMinutes, round2, saleRows, TAX_RATES, type SaleLine } from "../../functions/kra-etims/etims.ts";

const { bread: BREAD, sugar: SUGAR } = cases;
const NO_VAT = "D";
const vatIn = (total: number, type: string) => round2((total * TAX_RATES[type]) / (100 + TAX_RATES[type]));

Deno.test("no VAT: the business's no-VAT type, amounts as paid", () => {
  const c = cases.noVat;
  const rows = saleRows(c.tx, [BREAD, SUGAR], NO_VAT);
  const totals = lineTotals(rows, c.tx.final_total);
  assertEquals(totals, c.lineTotals);
  assertEquals(rows[1].unit, "kg");
  assertEquals(round2(rows[1].disc), c.sugarDiscount);
  assertEquals(totals.reduce((a, b) => a + b, 0), c.taxable);
  assertEquals(totals.map((t, i) => vatIn(t, rows[i].taxType)).reduce((a, b) => a + b, 0), c.tax);
});

Deno.test("16% VAT: lines carry VAT inside, tax is split out per line", () => {
  const c = cases.vat16;
  const rows = saleRows(c.tx, [c.bread], NO_VAT);
  const [total] = lineTotals(rows, c.tx.final_total);
  assertEquals([round2(rows[0].prc), total, vatIn(total, rows[0].taxType)], [c.price, c.lineTotal, c.lineTax]);
});

Deno.test("a mixed basket: VAT only on the 16% line, zero-rated and exempt lines keep their types", () => {
  const c = cases.mixed;
  const rows = saleRows(c.tx, c.lines, NO_VAT);
  const totals = lineTotals(rows, c.tx.final_total);
  assertEquals(rows.map((r, i) => [r.taxType, totals[i], vatIn(totals[i], r.taxType)]), c.expect);
});

Deno.test("a sale without VAT reports every line under the no-VAT type", () => {
  const rows = saleRows(cases.noVatSale.tx, cases.mixed.lines, NO_VAT);
  assertEquals(rows.map((r) => r.taxType), cases.noVatSale.types);
});

Deno.test("a cart discount is shared across lines and the last line takes the rounding", () => {
  const c = cases.cartDiscount;
  const lines: SaleLine[] = Array.from({ length: c.lineCount }, (_, n) => ({
    ...BREAD, id: `l${n}`, product_id: `p${n}`, unit_price: c.unitPrice, quantity: 1,
  }));
  const rows = saleRows(c.tx, lines, NO_VAT);
  assertEquals(lineTotals(rows, c.tx.final_total), c.lineTotals);
});

Deno.test("delivery is a no-VAT service line", () => {
  const c = cases.delivery;
  const rows = saleRows(c.tx, [cases.vat16.bread], NO_VAT);
  const totals = lineTotals(rows, c.tx.final_total);
  assertEquals(rows.map((r, i) => [r.taxType, totals[i]]), c.lines.map(([t, total]) => [t, total]));
  assertEquals(rows.map((r) => r.lineId), [cases.vat16.bread.id, "delivery"]);
});

Deno.test("retries wait longer each time, at most 6 hours", () => {
  assertEquals(cases.retry.attempts.map(retryDelayMinutes), cases.retry.minutes);
});
