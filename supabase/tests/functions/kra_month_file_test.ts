// deno test --allow-env --allow-read supabase/tests/functions/kra_month_file_test.ts
// The monthly KRA file (kra-month-file/workbook.ts): its sheets, the iTax columns, who counts as a
// registered buyer, credit notes, late lines and Turnover Tax, read back from the xlsx itself.
// The amounts are in kra_month_file_cases.json.
import { assertEquals } from "jsr:@std/assert@1";
import ExcelJS from "npm:exceljs@4.4.0";
import cases from "./kra_month_file_cases.json" with { type: "json" };
import { buildKraWorkbook, type KraMonthInput, type TaxLine } from "../../functions/kra-month-file/workbook.ts";
import { ITAX_REGISTERED_COLUMNS } from "../../functions/kra-month-file/itax_columns.ts";

const HEADER = 1;
const FIRST_DATA_ROW = 2;
const line = (over: Partial<TaxLine>): TaxLine => ({ ...(cases.base as TaxLine), ...over });
const VAT_LINES = (cases.vatLines as Partial<TaxLine>[]).map(line);
const vatInput = (lines: TaxLine[] = VAT_LINES): KraMonthInput => ({ business: cases.vatBusiness, month: cases.month, lines });

async function read(input: KraMonthInput) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildKraWorkbook(input)).buffer as ArrayBuffer);
  return wb;
}
const rows = (wb: ExcelJS.Workbook, sheet: string) => {
  const out: unknown[][] = [];
  wb.getWorksheet(sheet)!.eachRow((r) => out.push((r.values as unknown[]).slice(1)));
  return out;
};
const [, , REGISTERED, UNREGISTERED, CREDIT_NOTES, CORRECTIONS] = cases.sheets;

Deno.test("the sheets, in order", async () => {
  const wb = await read(vatInput());
  assertEquals(wb.worksheets.map((w) => w.name), cases.sheets);
});

Deno.test("registered buyers: one row per invoice in iTax's columns; the rest are totals per type", async () => {
  const wb = await read(vatInput());
  const reg = rows(wb, REGISTERED);
  assertEquals(reg[0], [...ITAX_REGISTERED_COLUMNS]);
  assertEquals(reg.length - HEADER, cases.registered.rows);
  const [first] = reg.slice(HEADER);
  assertEquals([first[0], first[1]], cases.registered.firstBuyer);
  assertEquals([first[5], first[6]], cases.registered.firstAmounts);
  const unreg = rows(wb, UNREGISTERED);
  for (const [type, amounts] of Object.entries(cases.unregistered)) {
    assertEquals(unreg.find((r) => r[0] === type)!.slice(2), amounts);
  }
});

Deno.test("a credit note is negative and names its invoice", async () => {
  const cn = rows(await read(vatInput()), CREDIT_NOTES);
  assertEquals(cn.length - HEADER, cases.creditNote.rows);
  const [number, , , , orig, origDate, taxable] = cn[HEADER];
  assertEquals([number, orig, origDate, taxable], cases.creditNote.expect);
});

Deno.test("a late line is only on the Corrections sheet", async () => {
  const wb = await read(vatInput());
  const corr = rows(wb, CORRECTIONS);
  assertEquals(corr.length - HEADER, cases.corrections.rows);
  assertEquals(corr[HEADER][0], cases.corrections.doc);
  assertEquals(rows(wb, UNREGISTERED).find((r) => r[0] === "B")![2], cases.corrections.unregisteredB);
});

Deno.test("Turnover Tax: gross turnover and the tax due, no VAT on the summary", async () => {
  const lines = (cases.tot.lines as Partial<TaxLine>[]).map(line);
  const summary = rows(await read({ business: cases.totBusiness, month: cases.month, lines }), cases.sheets[0]);
  const find = (label: string) => summary.find((r) => r[0] === label)?.[1];
  assertEquals(find("Gross turnover (Ksh)"), cases.tot.turnover);
  assertEquals(find("Turnover Tax due (Ksh)"), cases.tot.due);
  assertEquals(summary.flat().some((c) => String(c ?? "").includes("VAT")), false);
});

Deno.test("2,500 lines: every one is counted", async () => {
  const m = cases.many;
  const many = Array.from({ length: m.count }, (_, i) =>
    line({ doc_number: `TXN-${i}`, customer_pin: i % m.everyNthRegistered === 0 ? `P${String(i).padStart(9, "0")}Z` : null }));
  const wb = await read(vatInput(many));
  const reg = rows(wb, REGISTERED).slice(HEADER);
  const unreg = rows(wb, UNREGISTERED).slice(HEADER);
  assertEquals(reg.length, m.registeredRows);
  const taxable = reg.reduce((s, r) => s + Number(r[5]), 0) + unreg.reduce((s, r) => s + Number(r[2]), 0);
  assertEquals(taxable, m.count * m.taxableEach);
});

Deno.test("money cells show two decimals", async () => {
  const wb = await read(vatInput());
  assertEquals(wb.getWorksheet(REGISTERED)!.getRow(FIRST_DATA_ROW).getCell(cases.moneyCells.registeredTaxable).numFmt, cases.moneyFormat);
  assertEquals(wb.getWorksheet(CREDIT_NOTES)!.getRow(FIRST_DATA_ROW).getCell(cases.moneyCells.creditTaxable).numFmt, cases.moneyFormat);
});
