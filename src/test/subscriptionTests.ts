// Subscription renewals (docs/superpowers/specs/2026-12-12-subscription-renewals-design.md):
// the words the plan card shows for the next bill, the saved card, and booked changes.
import { canScheduleChange, cardLabel, describeNextBill, type MySubscription } from "../utils/subscription";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const BASE: MySubscription = {
  due_on: "2027-01-12", plan_code: "pro", plan_name: "Pro", billing_cycle: "monthly", addons: ["accounting"],
  price: 3000, card_fee: 46, total: 3046, plan_code_now: "pro", billing_cycle_now: "monthly",
  paid_up_to: "2027-01-12T00:00:00+03:00", auto_renew: true, card: null, scheduled: null, cancelled_at: null,
  renewal_failures: 0, card_save_note: null, agreed_price: false, can_renew: true,
};

export function runSubscriptionTests(runTest: Run) {
  runTest("Subscription: the card is named by brand, last 4 and a padded expiry", () => {
    eq(cardLabel({ brand: "visa ", last4: "4242", exp_month: 8, exp_year: 2028 }), "Visa ending 4242, expires 08/28", "visa");
    eq(cardLabel({ brand: null, last4: "1111", exp_month: 12, exp_year: 2030 }), "Card ending 1111, expires 12/30", "no brand");
  });

  runTest("Subscription: the next bill shows money with 2 decimals and the date", () => {
    eq(describeNextBill(BASE), "Next bill KSh 3,046.00 on 12 Jan 2027", "next bill");
  });

  runTest("Subscription: a cancelled plan has no next bill and says until when", () => {
    const cancelled = { ...BASE, cancelled_at: "2026-12-12T10:00:00Z", total: undefined, due_on: undefined };
    eq(describeNextBill(cancelled), "Cancelled: you can use it until 12 Jan 2027", "cancelled");
  });

  runTest("Subscription: without auto-renew the bill is paid by hand", () => {
    eq(describeNextBill({ ...BASE, auto_renew: false }), "KSh 3,046.00 due on 12 Jan 2027 (pay by M-Pesa or card)", "manual");
  });

  runTest("Subscription: a smaller plan or fewer add-ons is booked, a bigger one is an upgrade", () => {
    const now = { plan: "pro", cycle: "monthly", addons: ["accounting"], dayRate: 100 };
    eq(canScheduleChange(now, { plan: "pro", cycle: "monthly", addons: [], dayRate: 80 }), "schedule", "fewer add-ons");
    eq(canScheduleChange(now, { plan: "starter", cycle: "monthly", addons: ["accounting"], dayRate: 60 }), "schedule", "smaller plan");
    eq(canScheduleChange(now, { plan: "pro", cycle: "annual", addons: ["accounting"], dayRate: 90 }), "schedule", "other cycle");
    eq(canScheduleChange(now, { plan: "pro", cycle: "monthly", addons: ["accounting", "buying"], dayRate: 120 }), "upgrade", "more add-ons");
    eq(canScheduleChange(now, { plan: "pro", cycle: "monthly", addons: ["accounting"], dayRate: 100 }), "same", "no change");
  });
}
