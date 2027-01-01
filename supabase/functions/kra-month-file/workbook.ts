// supabase/functions/kra-month-file/workbook.ts
// The monthly KRA file, built from the month's tax lines (kra_tax_lines, 20261231061) alone:
//   Summary                      business, month, totals by tax type (or turnover and TOT due)
//   Sales register               every sale and invoice of the month, one row each, whoever bought
//   Sales - registered buyers    one row per invoice to a buyer with a KRA PIN, in iTax's columns
//   Sales - unregistered buyers  totals per tax type of everything else sold
//   Credit notes                 refunds and voids, negative, naming the invoice they take back
//   Corrections                  late lines: sales from a month already submitted, filed now
// Pure: lines in, xlsx bytes out, so supabase/tests/functions/kra_month_file_test.ts checks it
// without a database.
import ExcelJS from "npm:exceljs@4.4.0";
import { ITAX_COLUMNS_CHECKED, ITAX_REGISTERED_COLUMNS, ITAX_UNREGISTERED_COLUMNS } from "./itax_columns.ts";

export type VatType = "A" | "B" | "C" | "D" | "E";

/** One row of kra_tax_lines, as the function reads it. */
export type TaxLine = {
  kind: "sale" | "invoice" | "credit_note" | "void";
  doc_number: string;
  occurred_at: string;
  tax_month: string;
  late: boolean;
  customer_name: string | null;
  customer_pin: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  vat_type: VatType | string;
  taxable: number;
  vat: number;
  total: number;
  orig_doc_number: string | null;
  orig_date: string | null;
};

export type KraMonthInput = {
  business: { name: string; pin: string | null; vatRegistered: boolean; totRate: number };
  /** YYYY-MM */
  month: string;
  /** Every line filed in this month (reported_month), late ones included. */
  lines: TaxLine[];
};

const MONEY = "#,##0.00";
/** On the Summary sheet the amount sits in the second column. */
const SUMMARY_AMOUNT_COL = 2;
const CENTS = 100;
const PERCENT = 100;
const DESCRIPTION_MAX = 250;
const DAY_CHARS = 10;
const WIDE = 28;
const NARROW = 14;

/** KRA's tax types, in the order iTax lists them. */
const TYPES: { type: VatType; label: string }[] = [
  { type: "B", label: "Standard rated (16%)" },
  { type: "E", label: "Reduced rate (8%)" },
  { type: "C", label: "Zero rated" },
  { type: "A", label: "Exempt" },
  { type: "D", label: "Not charged (no VAT)" },
];

/** The last two columns of the unregistered sheet's money start here (taxable, VAT, total). */
const UNREGISTERED_TEXT_COLS = 2;
const round2 = (n: number) => Math.round(n * CENTS) / CENTS;
const sum = (lines: TaxLine[], key: "taxable" | "vat" | "total") => round2(lines.reduce((s, l) => s + Number(l[key]), 0));
const isSale = (l: TaxLine) => l.kind === "sale" || l.kind === "invoice";
/** The Kenyan calendar day of a moment, YYYY-MM-DD. */
const kenyaDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso)).slice(0, DAY_CHARS);

/** Lines grouped by document, in the order they first appear. */
function byDocument(lines: TaxLine[]): TaxLine[][] {
  const docs = lines.reduce((m, l) => {
    const key = `${l.kind}:${l.doc_number}`;
    return m.set(key, [...(m.get(key) ?? []), l]);
  }, new Map<string, TaxLine[]>());
  return [...docs.values()];
}

function sheet(wb: ExcelJS.Workbook, name: string, headers: readonly string[], moneyFrom: number) {
  const ws = wb.addWorksheet(name);
  ws.addRow([...headers]).font = { bold: true };
  ws.columns = headers.map((_, i) => ({ width: i + 1 >= moneyFrom ? NARROW : WIDE }));
  return ws;
}

/** A sheet with nothing for the month says so under its headings, so it doesn't look broken. */
function noteIfEmpty(ws: ExcelJS.Worksheet, text: string) {
  if (ws.rowCount <= 1) ws.addRow([text]).font = { italic: true };
}

/** Adds a row whose cells from `moneyFrom` (1-based) on are money. */
function moneyRow(ws: ExcelJS.Worksheet, values: unknown[], moneyFrom: number) {
  const row = ws.addRow(values);
  values.forEach((v, i) => {
    if (i + 1 >= moneyFrom && typeof v === "number") row.getCell(i + 1).numFmt = MONEY;
  });
  return row;
}

function summarySheet(wb: ExcelJS.Workbook, input: KraMonthInput, filed: TaxLine[], late: TaxLine[]) {
  const { business } = input;
  const ws = wb.addWorksheet("Summary");
  ws.columns = [{ width: WIDE + WIDE }, { width: NARROW }, { width: NARROW }, { width: NARROW }];
  ws.addRow([`KRA monthly file: ${business.name}`]).font = { bold: true };
  ws.addRow(["Month", input.month]);
  ws.addRow(["KRA PIN", business.pin ?? "Not given"]);
  ws.addRow(["Tax status", business.vatRegistered ? "VAT registered" : "Turnover Tax"]);
  ws.addRow([]);
  const all = [...filed, ...late];
  const sales = filed.filter(isSale);
  const credits = filed.filter((l) => !isSale(l));
  const net = sum(all, "total");
  if (business.vatRegistered) {
    ws.addRow(["Tax type", "Taxable value (Ksh)", "VAT (Ksh)", "Total (Ksh)"]).font = { bold: true };
    TYPES.map((t) => ({ t, of: all.filter((l) => l.vat_type === t.type) }))
      .filter(({ of }) => of.length)
      .forEach(({ t, of }) => moneyRow(ws, [`${t.type}: ${t.label}`, sum(of, "taxable"), sum(of, "vat"), sum(of, "total")], SUMMARY_AMOUNT_COL));
    moneyRow(ws, ["All types", sum(all, "taxable"), sum(all, "vat"), net], SUMMARY_AMOUNT_COL).font = { bold: true };
    ws.addRow([]);
  }
  moneyRow(ws, ["Sales (Ksh)", sum(sales, "total")], SUMMARY_AMOUNT_COL);
  ws.addRow(["Number of sales", byDocument(sales).length]);
  moneyRow(ws, ["Credit notes (Ksh)", sum(credits, "total")], SUMMARY_AMOUNT_COL);
  ws.addRow(["Number of credit notes", byDocument(credits).length]);
  moneyRow(ws, ["Corrections from earlier months (Ksh)", sum(late, "total")], SUMMARY_AMOUNT_COL);
  if (business.vatRegistered) {
    moneyRow(ws, ["Net (Ksh)", net], SUMMARY_AMOUNT_COL).font = { bold: true };
    ws.addRow(["Sales without a buyer KRA PIN", byDocument(sales.filter((l) => !l.customer_pin)).length]);
    // A VAT-registered shop's sales that carried no VAT (website orders, or a till that did not know the tax status): check them.
    ws.addRow(["Sales filed as not charged VAT (check these)", byDocument(sales.filter((l) => l.vat_type === "D" && !/^Delivery$/.test(l.item_name))).length]);
  } else {
    moneyRow(ws, ["Gross turnover (Ksh)", net], SUMMARY_AMOUNT_COL).font = { bold: true };
    ws.addRow(["Turnover Tax rate (%)", business.totRate]);
    moneyRow(ws, ["Turnover Tax due (Ksh)", round2((net * business.totRate) / PERCENT)], SUMMARY_AMOUNT_COL).font = { bold: true };
  }
  if (!ITAX_COLUMNS_CHECKED) {
    ws.addRow([]);
    ws.addRow(["Check the sales sheets' columns against the current iTax template before uploading."]);
  }
}

const REGISTER_COLUMNS = ["Date", "Document", "Kind", "Buyer", "PIN of Purchaser", "Items", "Taxable Value (Ksh)", "Amount of VAT (Ksh)", "Total (Ksh)"];
const REGISTER_MONEY_FROM = 7;

function registerSheet(wb: ExcelJS.Workbook, sales: TaxLine[]) {
  const ws = sheet(wb, "Sales register", REGISTER_COLUMNS, REGISTER_MONEY_FROM);
  byDocument(sales).forEach((doc) => {
    const [first] = doc;
    const items = [...new Set(doc.map((l) => l.item_name))].join(", ").slice(0, DESCRIPTION_MAX);
    moneyRow(ws, [kenyaDay(first.occurred_at), first.doc_number, KIND_LABEL[first.kind], first.customer_name ?? "", first.customer_pin ?? "",
      items, sum(doc, "taxable"), sum(doc, "vat"), sum(doc, "total")], REGISTER_MONEY_FROM);
  });
  noteIfEmpty(ws, "No sales this month.");
}

function registeredSheet(wb: ExcelJS.Workbook, sales: TaxLine[]) {
  const moneyFrom = ITAX_REGISTERED_COLUMNS.length - REGISTERED_MONEY_COLS + 1;
  const ws = sheet(wb, "Sales - registered buyers", ITAX_REGISTERED_COLUMNS, moneyFrom);
  byDocument(sales.filter((l) => l.customer_pin)).forEach((doc) => {
    const [first] = doc;
    const description = [...new Set(doc.map((l) => l.item_name))].join(", ").slice(0, DESCRIPTION_MAX);
    moneyRow(ws, [first.customer_pin, first.customer_name ?? "", kenyaDay(first.occurred_at), first.doc_number, description,
      sum(doc, "taxable"), sum(doc, "vat")], moneyFrom);
  });
  noteIfEmpty(ws, "No sales to buyers with a KRA PIN this month. Every sale is on the Sales register sheet.");
}

function unregisteredSheet(wb: ExcelJS.Workbook, sales: TaxLine[]) {
  const moneyFrom = UNREGISTERED_TEXT_COLS + 1;
  const ws = sheet(wb, "Sales - unregistered buyers", ITAX_UNREGISTERED_COLUMNS, moneyFrom);
  const rest = sales.filter((l) => !l.customer_pin);
  TYPES.map((t) => ({ t, of: rest.filter((l) => l.vat_type === t.type) }))
    .filter(({ of }) => of.length)
    .forEach(({ t, of }) => moneyRow(ws, [t.type, t.label, sum(of, "taxable"), sum(of, "vat"), sum(of, "total")], moneyFrom));
  noteIfEmpty(ws, "No sales to buyers without a KRA PIN this month.");
}

/** The registered sheet ends with two money columns: taxable value and VAT. */
const REGISTERED_MONEY_COLS = 2;
const CREDIT_COLUMNS = ["Credit note number", "Date", "PIN of Purchaser", "Name of Purchaser", "Original invoice number",
  "Original invoice date", "Taxable Value (Ksh)", "Amount of VAT (Ksh)", "Total (Ksh)"];
const CREDIT_MONEY_FROM = 7;

function creditSheet(wb: ExcelJS.Workbook, credits: TaxLine[]) {
  const ws = sheet(wb, "Credit notes", CREDIT_COLUMNS, CREDIT_MONEY_FROM);
  byDocument(credits).forEach((doc) => {
    const [first] = doc;
    moneyRow(ws, [first.doc_number, kenyaDay(first.occurred_at), first.customer_pin ?? "", first.customer_name ?? "",
      first.orig_doc_number ?? "", first.orig_date ?? "", sum(doc, "taxable"), sum(doc, "vat"), sum(doc, "total")], CREDIT_MONEY_FROM);
  });
  noteIfEmpty(ws, "No refunds or voided invoices this month.");
}

const CORRECTION_COLUMNS = ["Document", "Kind", "Date", "Belongs to month", "PIN of Purchaser", "Item", "Tax type",
  "Taxable Value (Ksh)", "Amount of VAT (Ksh)", "Total (Ksh)"];
const CORRECTION_MONEY_FROM = 8;
const KIND_LABEL: Record<TaxLine["kind"], string> = { sale: "Sale", invoice: "Invoice", credit_note: "Credit note", void: "Voided invoice" };
const MONTH_CHARS = 7;

function correctionsSheet(wb: ExcelJS.Workbook, late: TaxLine[]) {
  const ws = sheet(wb, "Corrections", CORRECTION_COLUMNS, CORRECTION_MONEY_FROM);
  late.forEach((l) =>
    moneyRow(ws, [l.doc_number, KIND_LABEL[l.kind], kenyaDay(l.occurred_at), l.tax_month.slice(0, MONTH_CHARS), l.customer_pin ?? "",
      l.item_name, l.vat_type, Number(l.taxable), Number(l.vat), Number(l.total)], CORRECTION_MONEY_FROM));
  noteIfEmpty(ws, "No late lines from earlier months.");
}

/** The month's KRA file as xlsx bytes. */
export async function buildKraWorkbook(input: KraMonthInput): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Denso POS";
  wb.created = new Date();
  const late = input.lines.filter((l) => l.late);
  const filed = input.lines.filter((l) => !l.late);
  summarySheet(wb, input, filed, late);
  registerSheet(wb, filed.filter(isSale));
  registeredSheet(wb, filed.filter(isSale));
  unregisteredSheet(wb, filed.filter(isSale));
  creditSheet(wb, filed.filter((l) => !isSale(l)));
  correctionsSheet(wb, late);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
