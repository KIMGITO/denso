// Maintenance windows (20261231026), platform look, to owners and every staff member of each company
// affected: planned, 1 hour before, cancelled, finished. Read-only = look but not save; payments and
// scheduled jobs keep running. A restore window closes the app for its few minutes.
import { dateTime, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

const company = (c: Ctx): string => str(c.p.company) || "your business";
const whatHappens = (c: Ctx): string => (c.p.kind === "restore"
  ? "The app will be closed for those minutes, and the online shop will not take orders. Payments that come in are kept and recorded when it ends."
  : "You can open the app and look at everything, but nothing can be saved: no sales, no changes. The online shop shows your products but does not take orders. Payments that come in are still recorded.");
const windowVars = (c: Ctx) => ({
  company: company(c),
  starts: dateTime(c.p.startsAt),
  ends: dateTime(c.p.endsAt),
  reason: str(c.p.reason).trim() || "Maintenance",
  what_happens: whatHappens(c),
});
const WHY = "You're getting this because you work in a company that uses this system.";

export const MAINTENANCE: Readonly<Record<string, Template>> = {
  maintenance_scheduled: {
    text: {
      subject: "Planned maintenance: {{starts}} to {{ends}}",
      preheader: "{{reason}}. Plan your sales around it.",
      heading: "Maintenance is planned",
      intro: "Hello {{first_name}},\n\n{{platform_name}} will be under maintenance from **{{starts}}** to about **{{ends}}** for **{{company}}**. Reason: {{reason}}.\n\n{{what_happens}}\n\nWe'll email you again when it's over.",
    },
    vars: windowVars,
    why: WHY,
  },
  maintenance_reminder: {
    text: {
      subject: "In 1 hour: maintenance from {{starts}}",
      preheader: "Finish anything you need to save before {{starts}}.",
      heading: "Maintenance starts in 1 hour",
      intro: "Hello {{first_name}},\n\nA reminder: maintenance starts at **{{starts}}** and should end about **{{ends}}**. Reason: {{reason}}.\n\n{{what_happens}}\n\nPlease finish and save any sales before {{starts}}.",
    },
    vars: windowVars,
    why: WHY,
  },
  maintenance_cancelled: {
    text: {
      subject: "Maintenance on {{starts}} is cancelled",
      preheader: "Everything works as normal.",
      heading: "The maintenance won't happen",
      intro: "Hello {{first_name}},\n\nThe maintenance planned for **{{starts}}** for {{company}} is cancelled. Everything keeps working as normal.",
    },
    vars: (c) => ({ company: company(c), starts: dateTime(c.p.startsAt) }),
    why: WHY,
  },
  maintenance_ended: {
    text: {
      subject: "Maintenance is over: {{platform_name}} is working again",
      preheader: "You can sell and save again.",
      heading: "We're back",
      intro: "Hello {{first_name}},\n\nMaintenance for {{company}} finished at **{{ended}}**. You can sell, save and take online orders again.\n\nIf anything looks wrong, use Report a problem in the app.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({ company: company(c), ended: dateTime(c.p.endedAt) }),
    link: (c) => c.links.app,
    why: WHY,
  },
};
