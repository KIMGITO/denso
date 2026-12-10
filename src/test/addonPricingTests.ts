// Add-on percentage pricing (docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md).
import { addableModules, addonPrice, checkUpgrade, isBreach } from "../utils/addonPricing";
import type { PricingModule, PricingPlan } from "../utils/addonPricing";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const STARTER_MONTH = 3000;
const PRO_MONTH = 6000;
const PRO_PLUS_MONTH = 12000;
const YEAR_FACTOR = 10;
const GROWTH_PCT = 10;
const ADVANCED_PCT = 35;
const ODD_PCT = 33.33;
const GROWTH_MONTHLY = 600;
const ADVANCED_MONTHLY = 4200;
const ODD_MONTHLY = 2000; // 1,999.80 rounded to a whole shilling (20261231022)
const TWO_GROWTH_TOTAL = 1200;
const BREAK_EVEN_TWO = 2;
const NEGATIVE_PCT = -5;
const OVER_PCT = 101;
const BAD_PERCENTS = [NEGATIVE_PCT, NaN, OVER_PCT];
const NO_MARGIN = 0;

const starter: PricingPlan = { code: "starter", monthly: STARTER_MONTH, annual: STARTER_MONTH * YEAR_FACTOR, modules: [] };
const pro: PricingPlan = { code: "pro", monthly: PRO_MONTH, annual: PRO_MONTH * YEAR_FACTOR, modules: ["buying", "stock_report"] };
const proPlus: PricingPlan = {
  code: "pro_plus",
  monthly: PRO_PLUS_MONTH,
  annual: PRO_PLUS_MONTH * YEAR_FACTOR,
  modules: ["buying", "stock_report", "accounting", "ai"],
};
const modules: PricingModule[] = [
  { key: "buying", pct: GROWTH_PCT, basePlan: "pro" },
  { key: "stock_report", pct: GROWTH_PCT, basePlan: "pro" },
  { key: "accounting", pct: ADVANCED_PCT, basePlan: "pro_plus" },
  { key: "ai", pct: ADVANCED_PCT, basePlan: "pro_plus" },
];
const unpriced: PricingModule[] = [{ key: "ai", pct: null, basePlan: "pro_plus" }];

export function runAddonPricingTests(runTest: Run) {
  runTest("Add-on pricing: price is a percentage of the base plan, in whole shillings", () => {
    eq(addonPrice(pro, GROWTH_PCT), { monthly: GROWTH_MONTHLY, annual: GROWTH_MONTHLY * YEAR_FACTOR }, "10% of Pro");
    eq(addonPrice(proPlus, ADVANCED_PCT), { monthly: ADVANCED_MONTHLY, annual: ADVANCED_MONTHLY * YEAR_FACTOR }, "35% of Pro Plus");
    eq(addonPrice(pro, ODD_PCT).monthly, ODD_MONTHLY, "rounds to a whole shilling");
  });

  runTest("Add-on pricing: a bad percentage is refused", () => {
    const messages = BAD_PERCENTS.map((bad) => {
      try {
        addonPrice(pro, bad);
        return "no error";
      } catch (e) {
        return (e as Error).message;
      }
    });
    eq(messages, BAD_PERCENTS.map(() => "Percentage must be between 0 and 100"), "every bad percentage refused");
  });

  runTest("Add-on pricing: upgrade check per plan pair", () => {
    const rows = checkUpgrade([proPlus, starter, pro], modules);
    eq(rows.map((r) => `${r.from}>${r.to}`), ["starter>pro", "starter>pro_plus", "pro>pro_plus"], "pairs, cheapest first");
    const [sp, , ppp] = rows;
    eq([sp.gap, sp.extrasTotal, sp.singleOk, sp.lotOk, sp.breakEven], [PRO_MONTH - STARTER_MONTH, TWO_GROWTH_TOTAL, true, false, null], "starter>pro");
    eq(
      [ppp.gap, ppp.maxExtra, ppp.breakEven, ppp.singleOk, ppp.lotOk],
      [PRO_PLUS_MONTH - PRO_MONTH, ADVANCED_MONTHLY, BREAK_EVEN_TWO, true, true],
      "pro>pro_plus",
    );
    eq(isBreach(rows), true, "starter>pro breaches");
  });

  runTest("Add-on pricing: margin, unpriced modules and tiny inputs", () => {
    eq(checkUpgrade([pro, proPlus], modules, NO_MARGIN).length, 1, "one pair");
    eq(checkUpgrade([pro, proPlus], unpriced)[0].extras, [], "unpriced module ignored");
    eq(checkUpgrade([pro], modules), [], "one plan, nothing to compare");
    eq(checkUpgrade([], modules), [], "no plans");
    eq(isBreach([]), false, "no rows is no breach");
  });

  runTest("Add-on pricing: addableModules", () => {
    const priced = [
      { key: "buying", addon_monthly_price: GROWTH_MONTHLY },
      { key: "accounting", addon_monthly_price: ADVANCED_MONTHLY },
      { key: "ai", addon_monthly_price: null },
    ];
    eq(addableModules({ kind: "subscription", modules: [] }, priced).map((m) => m.key), ["buying", "accounting"], "starter gets priced ones");
    eq(addableModules({ kind: "subscription", modules: ["buying"] }, priced).map((m) => m.key), ["accounting"], "included one left out");
    eq(addableModules({ kind: "trial", modules: [] }, priced), [], "trial gets none");
  });
}
