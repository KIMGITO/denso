// Subscription emails (platform look) to the company's owner. Only events the billing system
// really has: recorded payments, plan changes, suspension, paid-up date and trial reminders.
import { day, str } from "../format.ts";
import { docBody, docVars } from "../documents.ts";
import type { Ctx, Template } from "../types.ts";

const plan = (c: Ctx): string => str(c.p.planName) || "your plan";

export const BILLING: Readonly<Record<string, Template>> = {
  subscription_payment_received: {
    text: {
      subject: "Payment received: {{amount}} for {{plan_name}}",
      preheader: "Paid up to {{period_end}}. Receipt {{receipt_number}} attached.",
      heading: "Thank you, your payment is in",
      intro: "Hello {{first_name}},\n\nWe've received **{{amount}}** for {{plan_name}}. You're paid up to **{{period_end}}**. The receipt is attached as a PDF.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({
      amount: docVars(c.doc).amount_total ?? "",
      plan_name: str(c.doc?.planName) || plan(c),
      period_end: day(c.doc?.periodEnd),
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
      intro: "Hello {{first_name}},\n\nYour company is paid up to **{{paid_until}}** on {{plan_name}}. Pay before then to keep everything running without a break.",
      button: "See how to pay",
    },
    vars: (c) => {
      const left = Number(c.p.daysLeft) || 0;
      return { plan_name: plan(c), paid_until: day(c.p.paidUntil), days_left: left === 1 ? "1 day" : `${left} days` };
    },
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
  },
  subscription_expired: {
    text: {
      subject: "Your {{platform_name}} plan has ended",
      preheader: "It was paid up to {{paid_until}}.",
      heading: "Your paid time has ended",
      intro: "Hello {{first_name}},\n\nYour company was paid up to **{{paid_until}}** on {{plan_name}}. Pay now to keep full access; your records are safe in the meantime.",
      button: "See how to pay",
    },
    vars: (c) => ({ plan_name: plan(c), paid_until: day(c.p.paidUntil) }),
    link: (c) => c.links.app,
    why: "You're getting this because you own this company's subscription.",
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
      intro: "Hello {{first_name}},\n\nAccess for your company has been suspended. Your records are kept. Contact us to settle anything outstanding and restore access.",
    },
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
};
