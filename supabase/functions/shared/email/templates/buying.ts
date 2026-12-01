// Buying (business look): orders to suppliers, approvals for staff, payments to suppliers.
// Staff emails go only to people whose role was chosen for them (fn_email_staff).
import { dateTime, money, str } from "../format.ts";
import { docBody, docFacts, docFigure, docVars } from "../documents.ts";
import type { Ctx, Template } from "../types.ts";

const vars = (c: Ctx): Record<string, string> => ({
  ...docVars(c.doc),
  supplier_name: str(c.doc?.party?.name) || str(c.p.supplierName) || "the supplier",
  requested_by: str(c.p.requestedBy) || "A buyer",
  reason: str(c.p.reason) || "No reason given",
});

const WHY_STAFF = "You're getting this because of your role at {{business_name}}.";

export const BUYING: Readonly<Record<string, Template>> = {
  purchase_order: {
    text: {
      subject: "Purchase order {{document_number}} from {{business_name}}",
      preheader: "{{amount_total}}. PDF attached.",
      heading: "Purchase order {{document_number}}",
      intro: "Hello {{first_name}},\n\n{{business_name}} would like to order the items below. The purchase order is attached as a PDF.",
      note: "Please confirm the delivery date by replying to this email.",
    },
    vars,
    body: docBody,
    why: "You're getting this because {{business_name}} buys from you.",
  },
  purchase_approval_requested: {
    text: {
      subject: "Approve purchase {{document_number}}: {{amount_total}}",
      preheader: "{{requested_by}} asked to buy from {{supplier_name}}.",
      heading: "A purchase needs your approval",
      intro: "Hello {{first_name}},\n\n**{{requested_by}}** wants to order **{{amount_total}}** from {{supplier_name}}. It's above their limit, so it waits for you.",
      button: "Open Buying",
    },
    vars,
    body: (c) => (c.doc ? [docFigure(c.doc), docFacts(c.doc)] : []),
    link: (c) => c.links.app,
    why: WHY_STAFF,
  },
  purchase_approved: {
    text: {
      subject: "Purchase {{document_number}} approved",
      preheader: "Ordered from {{supplier_name}}.",
      heading: "Your purchase was approved",
      intro: "Hello {{first_name}},\n\nPurchase **{{document_number}}** for **{{amount_total}}** from {{supplier_name}} was approved and is now ordered.",
      button: "Open Buying",
    },
    vars,
    link: (c) => c.links.app,
    why: WHY_STAFF,
  },
  purchase_rejected: {
    text: {
      subject: "Purchase {{document_number}} was sent back",
      preheader: "{{reason}}",
      heading: "Your purchase was sent back",
      intro: "Hello {{first_name}},\n\nPurchase **{{document_number}}** from {{supplier_name}} was sent back to draft. Reason: **{{reason}}**",
      button: "Open Buying",
    },
    vars,
    link: (c) => c.links.app,
    why: WHY_STAFF,
  },
  supplier_payment_sent: {
    text: {
      subject: "Payment of {{amount_paid}} from {{business_name}}",
      preheader: "Paid by {{payment_method}}.",
      heading: "We've paid you",
      intro: "Hello {{first_name}},\n\n{{business_name}} recorded a payment of **{{amount_paid}}** to {{supplier_name}}.",
    },
    vars: (c) => ({
      amount_paid: money(c.p.amount),
      supplier_name: str(c.p.supplierName) || "you",
      payment_method: str(c.p.method) || "payment",
      reference: str(c.p.reference) || "none",
    }),
    body: (c) => [
      { t: "figure", label: "Amount paid", value: money(c.p.amount) },
      { t: "facts", rows: [["Paid by", str(c.p.method)], ["Reference", str(c.p.reference)], ["For order", str(c.p.purchaseRef)], ["Date", dateTime(c.p.at)]] },
    ],
    why: "You're getting this because {{business_name}} buys from you.",
  },
};
