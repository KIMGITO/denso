// Subscription renewals (docs/superpowers/specs/2026-12-12-subscription-renewals-design.md):
// the saved card, the last paid day and the dates a payment covers (20261231042).
import { cardLabel, coversText, daysText, paidToDay } from "../utils/subscription";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runSubscriptionTests(runTest: Run) {
  runTest("Subscription: the card is named by brand, last 4 and a padded expiry", () => {
    eq(cardLabel({ brand: "visa ", last4: "4242", exp_month: 8, exp_year: 2028 }), "Visa ending 4242, expires 08/28", "visa");
    eq(cardLabel({ brand: null, last4: "1111", exp_month: 12, exp_year: 2030 }), "Card ending 1111, expires 12/30", "no brand");
  });

  runTest("Subscription: the last paid day is the day before the paid time ends", () => {
    eq(paidToDay("2027-01-01T00:00:00+03:00"), "31 Dec 2026", "midnight in Nairobi");
    eq(paidToDay("2026-12-31T12:00:00+03:00"), "31 Dec 2026", "midday");
  });

  runTest("Subscription: dates covered read from first to last day", () => {
    eq(coversText("2026-12-20", "2026-12-31"), "20 Dec 2026 to 31 Dec 2026", "both");
    eq(coversText(null, "2026-12-31"), "", "no first day");
    eq(daysText(1), "1 day", "one");
    eq(daysText(19), "19 days", "many");
  });
}
