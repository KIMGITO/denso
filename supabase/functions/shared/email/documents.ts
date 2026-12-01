// The body every document email shares: the key figure with its real payment status, the facts,
// the lines and totals. All figures come from the document payload (fn_email_doc), the same one
// the PDF is drawn from, so the email and its attachment can't disagree.
import type { Block, Line, Total } from "./blocks.ts";
import { day, money, num, qty, STATUS_WORD, str } from "./format.ts";
import type { Ctx, Doc, DocLine } from "./types.ts";

/** What the figure at the top shows, per document type. */
const FIGURE_LABEL: Readonly<Record<string, string>> = {
  quote: "Quote total",
  sales_order: "Order total",
  sales_invoice: "Amount due",
  debt_invoice: "Amount due",
  receipt: "Total",
  credit_note: "Credit total",
  purchase_order: "Order total",
  statement: "Balance owed",
  subscription_receipt: "Amount paid",
};

/** Documents whose figure is what is still owed (when something is). */
const SHOWS_BALANCE = new Set(["sales_invoice", "debt_invoice", "statement"]);

const TONE: Readonly<Record<string, "good" | "warn" | "plain">> = { paid: "good", part_paid: "warn", unpaid: "warn" };

export function lineDetail(l: DocLine): string {
  if (l.balanceAfter !== undefined && l.balanceAfter !== null) return `${str(l.date)}  Balance ${money(l.balanceAfter)}`;
  if (l.unitPrice === undefined || l.unitPrice === null) return [l.date, l.quantity ? `${qty(l.quantity)}${l.unit ? " " + l.unit : ""}` : ""].filter(Boolean).join("  ");
  return `${str(l.date) ? str(l.date) + "  " : ""}${qty(l.quantity)}${l.unit ? " " + l.unit : ""} x ${money(l.unitPrice)}`;
}

export function docLines(doc: Doc): Line[] {
  return (doc.lines ?? []).map((l) => ({ name: str(l.name), detail: lineDetail(l), amount: money(l.total) }));
}

/** Totals in order: the parts, the total, then paid and still owed where they apply. */
export function docTotals(doc: Doc): Total[] {
  // A lone subtotal equal to the total says nothing new.
  const rawParts = doc.totals ?? [];
  const redundant = rawParts.length === 1 && money(rawParts[0].amount) === money(doc.total);
  const parts = redundant ? [] : rawParts.map((t) => ({ label: t.label, amount: money(t.amount) }));
  const paid = doc.paid === null || doc.paid === undefined ? [] : [{ label: "Paid", amount: money(doc.paid) }];
  const owed = num(doc.balance) > 0 && !doc.statement ? [{ label: "Still owed", amount: money(doc.balance), strong: true }] : [];
  const totalLabel = doc.statement ? "Balance owed" : "Total";
  return [...parts, { label: totalLabel, amount: money(doc.total), strong: owed.length === 0 }, ...(doc.statement ? [] : paid), ...owed];
}

export function docFigure(doc: Doc): Block {
  const useBalance = SHOWS_BALANCE.has(doc.type) && num(doc.balance) > 0;
  const status = doc.status ? STATUS_WORD[doc.status] : undefined;
  return {
    t: "figure",
    label: FIGURE_LABEL[doc.type] ?? "Total",
    value: money(useBalance ? doc.balance : doc.total),
    status,
    tone: TONE[doc.status ?? ""] ?? "plain",
  };
}

export function docFacts(doc: Doc): Block {
  return {
    t: "facts",
    rows: [
      [doc.title, str(doc.number)],
      ["Date", day(doc.date)],
      [doc.party?.label ?? "To", str(doc.party?.name)],
      ...(doc.details ?? []),
    ],
  };
}

/** Figure, facts, the staff member's note, the lines and totals, then the document's notes. */
export function docBody(c: Ctx): Block[] {
  const doc = c.doc;
  if (!doc) return [];
  const message = str(c.p.message);
  return [
    docFigure(doc),
    docFacts(doc),
    ...(message ? [{ t: "quote", text: message, by: str(c.p.sentBy) || undefined } as Block] : []),
    { t: "items", lines: docLines(doc), totals: docTotals(doc) },
    ...(doc.notes ? [{ t: "small", text: doc.notes } as Block] : []),
  ];
}

/** {{variables}} every document email can use. */
export function docVars(doc: Doc | null): Record<string, string> {
  if (!doc) return {};
  return {
    document_number: str(doc.number),
    amount_total: money(doc.total),
    amount_paid: money(doc.paid ?? doc.total),
    balance: money(doc.balance ?? 0),
    payment_status: STATUS_WORD[doc.status ?? ""] ?? "",
    receipt_number: str(doc.number),
    due_date: day(doc.dueDate) || "on receipt",
    valid_until: day(doc.validUntil) || "until further notice",
    expected_date: day(doc.expectedDate) || "to be confirmed",
    period: str(doc.period),
    supplier_name: str(doc.party?.name),
  };
}
