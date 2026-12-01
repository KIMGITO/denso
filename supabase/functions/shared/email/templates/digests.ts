// Daily lists for staff (business look). One email a day at most, only when there is something
// to act on (run_email_schedules), never one per stock movement or payment.
import { money, qty, str } from "../format.ts";
import type { Template } from "../types.ts";

const WHY_STAFF = "You're getting this once a day because of your role at {{business_name}}. You can turn it off in your Profile.";

export const DIGESTS: Readonly<Record<string, Template>> = {
  low_stock_digest: {
    text: {
      subject: "{{item_count}} items low on stock at {{business_name}}",
      preheader: "{{out_count}} are out.",
      heading: "Stock to reorder",
      intro: "Hello {{first_name}},\n\nThese items are at or below their minimum today.",
      button: "Open Inventory",
    },
    vars: (c) => ({ item_count: str(c.p.total ?? c.p.items?.length ?? 0), out_count: str(c.p.out ?? 0) }),
    body: (c) => [
      {
        t: "list",
        items: (c.p.items ?? []).map((i) => ({
          title: str(i.name),
          meta: Number(i.stock) <= 0 ? "Out of stock" : `${qty(i.stock)}${i.unit ? " " + i.unit : ""} left (min ${qty(i.min)})`,
        })),
      },
      ...(Number(c.p.total) > (c.p.items?.length ?? 0)
        ? [{ t: "small" as const, text: `And ${Number(c.p.total) - (c.p.items?.length ?? 0)} more in the app.` }]
        : []),
    ],
    link: (c) => c.links.app,
    why: WHY_STAFF,
  },
  unclaimed_payments_digest: {
    text: {
      subject: "{{payment_count}} till payments to match at {{business_name}}",
      preheader: "{{amount_total}} not yet matched to a sale or customer.",
      heading: "Payments waiting to be matched",
      intro: "Hello {{first_name}},\n\n**{{payment_count}}** till payments (**{{amount_total}}**) arrived more than an hour ago and nobody has matched them to a sale or customer yet.",
      button: "Open Unclaimed payments",
    },
    vars: (c) => ({ payment_count: str(c.p.count ?? 0), amount_total: money(c.p.amount) }),
    link: (c) => c.links.app,
    why: WHY_STAFF,
  },
};
