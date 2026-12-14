// deno test --allow-env supabase/tests/functions/kra_etims_test.ts
// What a sale and a credit note send to KRA eTIMS: lines add up to what the customer paid, VAT
// is split out of VAT-inclusive amounts, and a credit note repeats the signed sale's lines.
// The amounts are in kra_etims_cases.json.
import { assertEquals } from "jsr:@std/assert@1";
import cases from "./kra_etims_cases.json" with { type: "json" };
import {
  creditNoteItemList,
  lineTotals,
  retryDelayMinutes,
  saleItemList,
  saleRows,
  saleTaxType,
  totalsFields,
  type SaleLine,
} from "../../functions/kra-etims/etims.ts";

const { codes: CODES, bread: BREAD, sugar: SUGAR } = cases;
const NO_VAT = "D";

Deno.test("no VAT: the business's no-VAT type, amounts as paid", () => {
  const c = cases.noVat;
  assertEquals(saleTaxType(c.tx, NO_VAT), c.type);
  const rows = saleRows(c.tx, [BREAD, SUGAR], c.type.taxType, c.type.rate, NO_VAT);
  const built = saleItemList(rows, CODES, c.tx.final_total);
  const [, sugar] = built.itemList;
  assertEquals(built.itemList.map((i) => i.totAmt), c.lineTotals);
  assertEquals(sugar.qtyUnitCd, "KG");
  assertEquals(sugar.dcAmt, c.sugarDiscount);
  assertEquals(totalsFields(built).totTaxblAmt, c.taxable);
  assertEquals(totalsFields(built).totTaxAmt, c.tax);
});

Deno.test("16% VAT: lines carry VAT inside, tax is split out per line", () => {
  const c = cases.vat16;
  assertEquals(saleTaxType(c.tx, NO_VAT), c.type);
  const built = saleItemList(saleRows(c.tx, [BREAD], c.type.taxType, c.type.rate, NO_VAT), CODES, c.tx.final_total);
  const [line] = built.itemList;
  assertEquals([line.prc, line.totAmt, line.taxAmt], [c.price, c.lineTotal, c.lineTax]);
  const f = totalsFields(built);
  assertEquals([f.taxblAmtB, f.taxAmtB, f.taxRtB], c.typeB);
});

Deno.test("a VAT rate KRA has no type for is refused", () => {
  assertEquals(saleTaxType(cases.vat10.tx, NO_VAT), { error: cases.vat10.error });
});

Deno.test("a cart discount is shared across lines and the last line takes the rounding", () => {
  const c = cases.cartDiscount;
  const lines: SaleLine[] = Array.from({ length: c.lineCount }, (_, n) => ({
    ...BREAD, id: `l${n}`, product_id: `p${n}`, unit_price: c.unitPrice, quantity: 1,
  }));
  const rows = saleRows(c.tx, lines, NO_VAT, 0, NO_VAT);
  assertEquals(lineTotals(rows, c.tx.final_total), c.lineTotals);
});

Deno.test("delivery is a no-VAT service line", () => {
  const c = cases.delivery;
  const built = saleItemList(saleRows(c.tx, [BREAD], cases.vat16.type.taxType, cases.vat16.type.rate, NO_VAT), CODES, c.tx.final_total);
  assertEquals(built.itemList.map((i) => [i.taxTyCd, i.totAmt, i.qtyUnitCd]), c.lines);
  assertEquals(built.signed.map((s) => s.lineId), [BREAD.id, "delivery"]);
});

Deno.test("a credit note repeats the signed line's code, tax type and price", () => {
  const v = cases.vat16;
  const sale = saleItemList(saleRows(v.tx, [BREAD], v.type.taxType, v.type.rate, NO_VAT), CODES, v.tx.final_total);
  const note = creditNoteItemList([cases.creditNote.line], sale.signed);
  if ("error" in note) throw new Error(note.error);
  const [line] = note.itemList;
  assertEquals([line.itemCd, line.taxTyCd, line.prc, line.qty, line.totAmt, line.taxAmt], cases.creditNote.expect);
  assertEquals(totalsFields(note).totTaxblAmt, cases.creditNote.taxable);
});

Deno.test("a credit note line that is not on the signed sale is refused", () => {
  assertEquals(creditNoteItemList([cases.unknownLine.line], []), { error: cases.unknownLine.error });
});

Deno.test("retries wait longer each time, at most 6 hours", () => {
  assertEquals(cases.retry.attempts.map(retryDelayMinutes), cases.retry.minutes);
});
