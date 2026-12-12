// Subscription emails (platform look) to the company's owner. Only events the billing system
// really has: recorded payments, plan changes, suspension, paid-up date and trial reminders.
import { day, money, num, str } from "../format.ts";
import { docBody, docVars } from "../documents.ts";
import type { Block } from "../blocks.ts";
import type { Bill, Ctx, Template } from "../types.ts";

const plan = (c: Ctx): string => str(c.p.planName) || "your plan";
const reason = (c: Ctx): string => str(c.p.reason).trim() || "No reason was given.";
const daysLeft = (c: Ctx): string => {
  const left = Math.max(Number(c.p.daysLeft) || 0, 0);
  return left === 1 ? "1 day" : `${left} days`;
};
/** Deleting a company: scheduled and countdown emails say the same things. */
const deletionVars = (c: Ctx) => ({ reason: reason(c), delete_on: day(c.p.deleteOn), days_left: daysLeft(c) });

/** A company created and not paid for yet (20261231016): what is owed and the last day to pay. */
const unpaidVars = (c: Ctx) => ({
  company: str(c.p.company) || "your business",
  plan: plan(c),
  amount: c.p.amount == null ? "the plan price" : money(c.p.amount),
  delete_on: day(c.p.deleteOn),
  days_left: daysLeft(c),
});

/** Link that opens the console on the payment waiting for approval. */
const approvalLink = (c: Ctx): string | undefined => {
  const app = (c.links.app ?? "").replace(/\/+$/, "");
  const id = str(c.p.paymentId);
  return app ? `${app}/?console=approvals${id ? `&payment=${encodeURIComponent(id)}` : ""}` : undefined;
};
const actionLines = (c: Ctx): string => (Array.isArray(c.p.actions) ? c.p.actions : []).map((a) => `- ${str(a)}`).join("\n");
const adminVars = (c: Ctx) => ({
  company: str(c.p.company) || "A company",
  amount: money(c.p.amount),
  what: str(c.p.what) || "Payment",
  hours: `${num(c.p.hours)} hours`,
  actions: actionLines(c),
});

/** Opens the plan card's Pay now sheet for the renewal (?pay=renewal, 20261231037). */
const payLink = (c: Ctx): string | undefined => {
  const app = (c.links.app ?? "").replace(/\/+$/, "");
  return app ? `${app}/?pay=renewal` : undefined;
};
const cardText = (c: Ctx): string => (str(c.p.cardLast4) ? `the card ending ${str(c.p.cardLast4)}` : "your saved card");
const cycleText = (c: Ctx): string => (str(c.p.cycle || c.p.billing_cycle) === "annual" ? "yearly" : "monthly");

/** Label and value rows, the empty ones left out. */
const rows = (...all: ReadonlyArray<readonly [string, string]>): Block => ({ t: "facts", rows: all.filter(([, value]) => value !== "") });
/** The next bill (fn_next_bill) line by line with its total, so the amount is never just a number. */
function billItems(bill: Bill | undefined, fee?: unknown): Block[] {
  const lines = bill?.lines ?? [];
  if (!bill || lines.length === 0) return [];
  const total = num(bill.price) + num(fee);
  return [{
    t: "items",
    lines: lines.map((l) => ({ name: str(l.label), amount: money(l.amount) })),
    totals: [...(num(fee) > 0 ? [{ label: "Card fee", amount: money(fee) }] : []), { label: "Total", amount: money(total), strong: true }],
  }];
}
/** The next bill a reminder was queued with (fn_next_bill); older queued emails have none. */
const bill = (c: Ctx) => c.p.bill;

export const BILLING: Readonly<Record<string, Template>> = {
  subscription_payment_waiting: {
    text: {
      subject: "We received your payment of {{amount}}",
      preheader: "We are checking it. We'll confirm as soon as it is approved.",
      heading: "Your payment is in, we're checking it",
      intro: "Hello {{first_name}},\n\nWe received **{{amount}}** for {{what}}. Nothing changes on your account until we approve it, and we'll email you a receipt as soon as we do.",
    },
    vars: (c) => ({ amount: money(c.p.amount), what: str(c.p.what) || "your account" }),
    why: "You're getting this because you own this company's subscription.",
  },
  platform_payment_admin: {
    text: {
      subject: "Payment to approve: {{amount}} from {{company}}",
      preheader: "{{what}}. Nothing is activated until you approve it.",
      heading: "A payment is waiting for you",
      intro: "Hello {{first_name}},\n\n**{{company}}** paid **{{amount}}** for {{what}}.\n\nWhat to do:\n{{actions}}",
      button: "Open the payment",
    },
    vars: adminVars,
    link: approvalLink,
    why: "You're getting this because you are a platform admin.",
  },
  platform_payment_reminder: {
    text: {
      subject: "Still waiting: {{amount}} from {{company}} ({{hours}})",
      preheader: "This payment has waited {{hours}} for your decision.",
      heading: "This payment is still waiting",
      intro: "Hello {{first_name}},\n\n**{{company}}** paid **{{amount}}** for {{what}}, and it has waited **{{hours}}**. We'll keep reminding you every 12 hours until it is approved or rejected.\n\nWhat to do:\n{{actions}}",
      button: "Open the payment",
    },
    vars: adminVars,
    link: approvalLink,
    why: "You're getting this because you are a platform admin.",
  },
  platform_payment_auto: {
    text: {
      subject: "Paid online: {{amount}} from {{company}}",
      preheader: "{{what}}. Already switched on; nothing to approve.",
      heading: "A payment came in and was switched on",
      intro: "Hello {{first_name}},\n\n**{{company}}** paid **{{amount}}** for {{what}} by {{method}} (reference {{reference}}). Paystack confirmed the money, so it was switched on straight away.\n\nNothing to approve. If the money is not on Paystack, void the payment in the console.",
      button: "Open the console",
    },
    vars: (c) => ({
      company: str(c.p.company) || "A company",
      amount: money(c.p.amount),
      what: str(c.p.what) || "Payment",
      method: str(c.p.method) || "Paystack",
      reference: str(c.p.reference) || "none",
    }),
    link: approvalLink,
    why: "You're getting this because you are a platform admin.",
  },
  platform_payment_problem: {
    text: {
      subject: "Payment problem from {{account}}",
      preheader: "Reference {{reference}}: {{status}}",
      heading: "Someone has a problem with a payment",
      intro: "Hello {{first_name}},\n\n**{{account}}** ({{company}}) wrote:\n\n{{message}}\n\n- Reference: {{reference}}\n- Amount: {{amount}}\n- Status: {{status}}\n- M-Pesa message: {{mpesa_text}}\n\nReply to them by email. Check the payment on Paystack before you promise anything.",
    },
    vars: (c) => ({
      account: str(c.p.account) || "A customer",
      company: str(c.p.company) || "no company yet",
      message: str(c.p.message),
      reference: str(c.p.reference) || "Not given",
      amount: c.p.amount == null ? "Unknown" : money(c.p.amount),
      status: str(c.p.status) || "Unknown",
      mpesa_text: str(c.p.mpesa_text) || "Not given",
    }),
    why: "You're getting this because you are a platform admin.",
  },
  payment_problem_received: {
    text: {
      subject: "We got your message about a payment",
      preheader: "We will answer by email.",
      heading: "We have your message",
      intro: "Hello {{first_name}},\n\nThanks for telling us. This is what you sent:\n\n{{message}}\n\nPayment reference: {{reference}}. We will look at the payment and answer you by email.",
    },
    vars: (c) => ({ message: str(c.p.message), reference: str(c.p.reference) || "Not given" }),
    why: "You're getting this because you reported a problem with a payment.",
  },
  subscription_payment_received: {
    text: {
      subject: "Receipt {{receipt_number}}: {{amount}} for {{plan_name}}",
      preheader: "{{covers}}",
      heading: "Payment received",
      intro: "Hello {{first_name}},\n\nThank you. The PDF receipt is attached.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({
      amount: docVars(c.doc).amount_total ?? "",
      plan_name: str(c.doc?.planName) || plan(c),
      period_end: day(c.doc?.periodEnd),
      covers: c.doc?.periodEnd ? `Covers ${day(c.doc?.periodFrom)} to ${day(c.doc?.periodEnd)}.` : "The receipt is attached.",
      receipt_number: str(c.doc?.number),
    }),
    body: docBody,
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_plan_changed: {
    text: {
      subject: "Your plan was {{change}}: {{plan_name}}",
      preheader: "From {{old_plan}} to {{plan_name}}.",
      heading: "You're now on {{plan_name}}",
      intro: "Hello {{first_name}},\n\nYour company's plan was {{change}} from {{old_plan}} to **{{plan_name}}**. The screens and limits that come with it apply now.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({ old_plan: str(c.p.oldPlan) || "the previous plan", plan_name: plan(c), change: str(c.p.change) || "changed" }),
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_renewal_reminder: {
    text: {
      subject: "Your {{platform_name}} plan ends in {{days_left}}",
      preheader: "Paid up to {{paid_until}}.",
      heading: "Renew before {{paid_until}}",
      intro: "Hello {{first_name}},\n\nYour plan is paid to **{{paid_until}}**. This is the next bill:",
      button: "Pay now",
    },
    vars: (c) => {
      const left = Number(c.p.daysLeft) || 0;
      return { plan_name: plan(c), paid_until: day(c.p.paidUntil), days_left: left === 1 ? "1 day" : `${left} days` };
    },
    body: (c) => [
      rows(["Plan", plan(c)], ["Paid to", day(c.p.paidUntil)], ["Next bill", day(bill(c)?.due_on)]),
      ...billItems(bill(c)),
      { t: "small", text: "The payment fee is added when you choose how to pay." },
    ],
    link: payLink,
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_expired: {
    text: {
      subject: "Your {{platform_name}} plan has ended",
      preheader: "It was paid up to {{paid_until}}.",
      heading: "Your paid time has ended",
      intro: "Hello {{first_name}},\n\nPay now to keep full access. Your records are safe.",
      button: "Pay now",
    },
    vars: (c) => ({ plan_name: plan(c), paid_until: day(c.p.paidUntil) }),
    body: (c) => [rows(["Plan", plan(c)], ["Was paid to", day(c.p.paidUntil)]), ...billItems(bill(c))],
    link: payLink,
    why: "You're getting this because you own this company's subscription.",
  },
  auto_renew_upcoming: {
    text: {
      subject: "We'll renew {{plan_name}} on {{due_on}}",
      preheader: "{{total}} from {{card}}.",
      heading: "Your plan renews in {{days_left}}",
      intro: "Hello {{first_name}},\n\nWe'll charge {{card}} on **{{due_on}}**. Nothing to do. To change anything, open Business in the app before then.",
      button: "Manage subscription",
    },
    vars: (c) => ({
      company: str(c.p.company) || "your company",
      plan_name: str(c.p.plan_name) || "your plan",
      due_on: day(c.p.due_on),
      total: money(c.p.total),
      card: cardText(c),
      days_left: daysLeft(c),
    }),
    body: (c) => [
      rows(["Company", str(c.p.company)], ["Charge date", day(c.p.due_on)], ["Card", str(c.p.cardLast4) ? `Ending ${str(c.p.cardLast4)}` : ""]),
      ...billItems(c.p, c.p.card_fee),
    ],
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription and auto-renew is on.",
  },
  renewal_failed: {
    text: {
      subject: "We couldn't charge your card ({{try_number}} of {{tries}})",
      preheader: "{{amount}} for {{company}}. Pay now to keep full access.",
      heading: "Your card payment didn't go through",
      intro: "Hello {{first_name}},\n\nWe tried to charge **{{amount}}** for {{company}}'s plan and the card was not charged: {{reason}}\n\nThis was try {{try_number}} of {{tries}}; we try again on the next try day. You can pay now by M-Pesa or card instead.",
      button: "Pay now",
    },
    vars: (c) => ({
      company: str(c.p.company) || "your company",
      try_number: String(num(c.p.try)),
      tries: String(num(c.p.of) || 4),
      amount: money(c.p.amount),
      reason: str(c.p.reason).trim() || "no reason was given.",
    }),
    link: payLink,
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_cancelled: {
    text: {
      subject: "Your {{platform_name}} subscription is cancelled",
      preheader: "Paid up to {{paid_up_to}}.",
      heading: "Subscription cancelled",
      intro: "Hello {{first_name}},\n\nNothing more will be charged. To keep going after the last day, renew under Business > Plan.",
      button: "Open the app",
    },
    vars: (c) => ({ company: str(c.p.company) || "your company", paid_up_to: day(c.p.paid_up_to) }),
    body: (c) => [rows(["Company", str(c.p.company)], ["Works in full to", day(c.p.paid_up_to)])],
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  plan_change_scheduled: {
    text: {
      subject: "Plan change booked for {{from}}",
      preheader: "{{plan}}, {{cycle}}, from {{from}}.",
      heading: "Your plan changes on {{from}}",
      intro: "Hello {{first_name}},\n\nNothing changes until **{{from}}**. You can undo it until then under Business > Plan.",
      button: "Manage subscription",
    },
    vars: (c) => ({
      company: str(c.p.company) || "your company",
      plan: str(c.p.plan) || "the new plan",
      cycle: cycleText(c),
      from: day(c.p.from),
      total: money(c.p.total),
    }),
    body: (c) => [rows(["Company", str(c.p.company)], ["New plan", `${str(c.p.plan)}, ${cycleText(c)}`], ["Starts", day(c.p.from)], ["Next bill, card fee included", money(c.p.total)])],
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  card_expiring: {
    text: {
      subject: "Your saved card runs out before {{due_on}}",
      preheader: "Update it so your plan renews.",
      heading: "Your saved card is about to expire",
      intro: "Hello {{first_name}},\n\n{{card}} expires on **{{card_end}}**, before **{{company}}** renews on **{{due_on}}**. Pay once with your new card and tick \"Renew automatically with this card\" to keep renewals going.",
      button: "Pay with a new card",
    },
    vars: (c) => ({
      company: str(c.p.company) || "your company",
      card: cardText(c).replace(/^t/, "T"),
      card_end: day(c.p.cardEnd),
      due_on: day(c.p.dueOn),
    }),
    link: payLink,
    why: "You're getting this because you own this company's subscription and auto-renew is on.",
  },
  trial_ending: {
    text: {
      subject: "Your {{platform_name}} trial ends on {{trial_end}}",
      preheader: "{{days_left}} left.",
      heading: "Your trial ends soon",
      intro: "Hello {{first_name}},\n\nYour free trial ends on **{{trial_end}}**. Choose a plan before then to keep your data and carry on without a break.",
      button: "Choose a plan",
    },
    vars: (c) => ({ trial_end: day(c.p.trialEnd), days_left: `${Number(c.p.daysLeft) || 0} days` }),
    link: (c) => c.links.app,
    why: "You're getting this because you started a trial.",
  },
  subscription_suspended: {
    text: {
      subject: "Your {{platform_name}} account is suspended",
      preheader: "Contact us to restore access.",
      heading: "Your company's access is suspended",
      intro: "Hello {{first_name}},\n\nAccess for your company has been suspended. Reason: **{{reason}}**\n\nYour records are kept. Reply to this email or contact us to sort it out and restore access.",
    },
    vars: (c) => ({ reason: reason(c) }),
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_reactivated: {
    text: {
      subject: "Your {{platform_name}} account is active again",
      preheader: "Welcome back.",
      heading: "You're back on {{plan_name}}",
      intro: "Hello {{first_name}},\n\nAccess for your company is restored on **{{plan_name}}**. Everyone on your team can sign in again.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({ plan_name: plan(c) }),
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  company_deletion_scheduled: {
    text: {
      subject: "Your company on {{platform_name}} will be deleted on {{delete_on}}",
      preheader: "Suspended now. Reason: {{reason}}",
      heading: "Your company is set to be deleted",
      intro: "Hello {{first_name}},\n\nYour company has been suspended and will be **deleted for good on {{delete_on}}** ({{days_left}} from now). Reason: **{{reason}}**\n\nUntil then your records are kept, but nobody on your team can sell or change anything and your online shop is closed. On {{delete_on}} every branch and everything in them (sales, stock, customers, books, staff and website) is deleted and can't be brought back.\n\nIf this is a mistake, or you want to settle it, reply to this email before {{delete_on}}.",
    },
    vars: deletionVars,
    why: "You're getting this because you own this company.",
  },
  company_deletion_reminder: {
    text: {
      subject: "{{days_left}} left: your company will be deleted on {{delete_on}}",
      preheader: "Reason: {{reason}}",
      heading: "{{days_left}} until your company is deleted",
      intro: "Hello {{first_name}},\n\nA reminder: your company is suspended and will be **deleted for good on {{delete_on}}**. Reason: **{{reason}}**\n\nAfter that, every branch and all its records are gone and can't be brought back. If you want to keep your company, reply to this email before {{delete_on}}.",
    },
    vars: deletionVars,
    why: "You're getting this because you own this company.",
  },
  company_restored: {
    text: {
      subject: "Your company on {{platform_name}} will not be deleted",
      preheader: "Your records are as they were.",
      heading: "Your company is kept",
      intro: "Hello {{first_name}},\n\nYour company is no longer set to be deleted. All your records are as they were. {{access_note}}",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({
      access_note: c.p.stillSuspended
        ? "Access is still suspended, as it was before. Contact us to restore it."
        : "Everyone on your team can sign in and work again.",
    }),
    link: (c) => c.links.app,
    why: "You're getting this because you own this company.",
  },
  company_deleted: {
    text: {
      subject: "Your company on {{platform_name}} has been deleted",
      preheader: "Reason: {{reason}}",
      heading: "Your company has been deleted",
      intro: "Hello {{first_name}},\n\nYour company was deleted for good on {{deleted_on}}, with every branch and its records. Reason: **{{reason}}**\n\nYour sign-in still works, and you can start a new business at any time. Payments you made to us stay on record.",
    },
    vars: (c) => ({ reason: reason(c), deleted_on: day(c.p.deletedAt) }),
    why: "You're getting this because you owned this company.",
  },
  unpaid_company_reminder: {
    text: {
      subject: "{{company}} is not paid for yet: {{days_left}} left",
      preheader: "Pay {{amount}} to keep it. Not paid by {{delete_on}}, it is deleted.",
      heading: "Pay to keep {{company}}",
      intro: "Hello {{first_name}},\n\nYou created **{{company}}** on {{platform_name}}, but its plan ({{plan}}, **{{amount}}**) is not paid for yet, so it stays locked.\n\nYou have **{{days_left}}** to pay. If it is not paid for by the end of **{{delete_on}}**, the business is deleted, and your sign-in with it unless you use it for another business.\n\nTo keep it, sign in and pay on the checkout screen by M-Pesa or card. It opens the moment the payment arrives, and your paid time starts that day.",
      button: "Pay now",
    },
    vars: unpaidVars,
    link: (c) => c.links.app,
    why: "You're getting this because you created this business.",
  },
  unpaid_company_last_day: {
    text: {
      subject: "Last day to pay for {{company}}",
      preheader: "Not paid today, it is deleted tonight with your sign-in.",
      heading: "Today is the last day to keep {{company}}",
      intro: "Hello {{first_name}},\n\n**{{company}}** is still not paid for. Today, **{{delete_on}}**, is the last day.\n\nIf it is not paid today, the business is deleted tonight, and your sign-in with it unless you use it for another business. This can't be undone.\n\nTo keep it, sign in and pay **{{amount}}** ({{plan}}) on the checkout screen.",
      button: "Pay now",
    },
    vars: unpaidVars,
    link: (c) => c.links.app,
    why: "You're getting this because you created this business.",
  },
  unpaid_company_deleted: {
    text: {
      subject: "{{company}} was deleted: it was never paid for",
      preheader: "Not paid for within 7 days.",
      heading: "{{company}} has been deleted",
      intro: "Hello {{first_name}},\n\n**{{company}}** was not paid for within 7 days of being created, so it was deleted on {{deleted_on}}. Nothing was charged.\n\n{{login_note}}",
    },
    vars: (c) => ({
      company: str(c.p.company) || "Your business",
      deleted_on: day(c.p.deletedAt),
      login_note: c.p.loginDeleted
        ? "Your sign-in was deleted too. You are welcome to sign up again at any time."
        : "Your sign-in still works, because you use it elsewhere. You can create a new business at any time.",
    }),
    why: "You're getting this because you created this business.",
  },
};
