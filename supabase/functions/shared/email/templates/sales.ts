// Sales documents and customer money (business look). Every figure comes from the document
// payload (fn_email_doc) or the debt payment row; the PDF is drawn from the same payload.
// A part-paid receipt says "Part paid" with what is still owed; it never says "Paid".
import { day, money, str } from "../format.ts";
import { docBody, docVars } from "../documents.ts";
import type { Ctx, Template } from "../types.ts";

const WHY_CUSTOMER = "You're getting this because you're a customer of {{business_name}}.";
const vars = (c: Ctx): Record<string, string> => docVars(c.doc);

export const SALES: Readonly<Record<string, Template>> = {
  sale_receipt: {
    text: {
      subject: "Receipt {{receipt_number}} from {{business_name}}",
      preheader: "{{amount_total}}, {{payment_status}}.",
      heading: "Your receipt",
      intro: "Hello {{first_name}},\n\nThank you for shopping at {{business_name}}. Your receipt is below and attached as a PDF.",
    },
    vars,
    body: (c) => [
      ...docBody(c),
      ...(c.doc?.status === "part_paid" || c.doc?.status === "unpaid"
        ? [{ t: "notice" as const, tone: "info" as const, text: `**${money(c.doc?.balance)}** of this sale is on your account.` }]
        : []),
    ],
    why: WHY_CUSTOMER,
  },
  debt_payment_received: {
    text: {
      subject: "Payment received: {{amount_paid}}",
      preheader: "Still owed: {{balance}}.",
      heading: "We've received your payment",
      intro: "Hello {{first_name}},\n\nThank you. We've recorded your payment of **{{amount_paid}}** to {{business_name}}.",
    },
    vars: (c) => ({ amount_paid: money(c.p.amount), balance: money(c.p.balance), payment_method: str(c.p.method) || "Payment" }),
    body: (c) => [
      { t: "figure", label: "Still owed", value: money(c.p.balance), status: Number(c.p.balance) > 0 ? "Part paid" : "All paid", tone: Number(c.p.balance) > 0 ? "warn" : "good" },
      { t: "facts", rows: [["Amount paid", money(c.p.amount)], ["Paid by", str(c.p.method)], ["Date", day(c.p.at)]] },
    ],
    why: WHY_CUSTOMER,
  },
  debt_reminder: {
    text: {
      subject: "Your balance with {{business_name}}: {{balance}}",
      preheader: "A friendly reminder.",
      heading: "A reminder of your balance",
      intro: "Hello {{first_name}},\n\nThis is a reminder that **{{balance}}** is open on your account with {{business_name}}. If you've paid recently, thank you, and please ignore this.",
    },
    vars: (c) => ({ balance: money(c.p.balance) }),
    body: (c) => [
      { t: "figure", label: "Balance owed", value: money(c.p.balance), status: "Not paid yet", tone: "warn" },
      ...(c.p.shop?.phone ? [{ t: "small" as const, text: `Questions about it? Call ${c.p.shop.phone}.` }] : []),
    ],
    why: WHY_CUSTOMER,
  },
  quote_sent: {
    text: {
      subject: "Quotation {{document_number}} from {{business_name}}",
      preheader: "{{amount_total}}, valid until {{valid_until}}.",
      heading: "Your quotation",
      intro: "Hello {{first_name}},\n\nHere is quotation **{{document_number}}** from {{business_name}}. The PDF is attached. It's valid until **{{valid_until}}**.",
      note: "To go ahead, reply to this email or call us.",
    },
    vars,
    body: docBody,
    why: WHY_CUSTOMER,
  },
  sales_order_sent: {
    text: {
      subject: "Order {{document_number}} confirmed by {{business_name}}",
      preheader: "{{amount_total}}, expected {{expected_date}}.",
      heading: "Your order is confirmed",
      intro: "Hello {{first_name}},\n\nWe've confirmed order **{{document_number}}**. Expected: **{{expected_date}}**. The PDF is attached.",
    },
    vars,
    body: docBody,
    why: WHY_CUSTOMER,
  },
  sales_invoice_sent: {
    text: {
      subject: "Invoice {{document_number}} from {{business_name}}",
      preheader: "{{balance}} due by {{due_date}}.",
      heading: "Invoice {{document_number}}",
      intro: "Hello {{first_name}},\n\nHere is invoice **{{document_number}}** from {{business_name}}, attached as a PDF.",
      note: "Already paid? Thank you, and please ignore the amount above if your payment crossed with this email.",
    },
    vars,
    body: docBody,
    why: WHY_CUSTOMER,
  },
  debt_invoice_sent: {
    text: {
      subject: "Invoice {{document_number}} from {{business_name}}",
      preheader: "{{balance}} due by {{due_date}}.",
      heading: "Invoice {{document_number}}",
      intro: "Hello {{first_name}},\n\nHere is invoice **{{document_number}}** for your account with {{business_name}}, attached as a PDF. Payment is due by **{{due_date}}**.",
    },
    vars,
    body: docBody,
    why: WHY_CUSTOMER,
  },
  credit_note_sent: {
    text: {
      subject: "Credit note {{document_number}} from {{business_name}}",
      preheader: "{{amount_total}} credited.",
      heading: "Credit note {{document_number}}",
      intro: "Hello {{first_name}},\n\n{{business_name}} issued credit note **{{document_number}}** for **{{amount_total}}**. The details are below and attached as a PDF.",
    },
    vars,
    body: docBody,
    why: WHY_CUSTOMER,
  },
  customer_statement: {
    text: {
      subject: "Your statement from {{business_name}}",
      preheader: "Balance owed: {{balance}}.",
      heading: "Your account statement",
      intro: "Hello {{first_name}},\n\nHere is your account statement with {{business_name}} for **{{period}}**. The full statement is attached as a PDF.",
    },
    vars: (c) => ({ ...docVars(c.doc), balance: money(c.doc?.balance ?? 0) }),
    body: docBody,
    why: WHY_CUSTOMER,
  },
};
