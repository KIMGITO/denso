// Add-on prices as a percentage of the plan that includes the module, and the proof that
// upgrading beats piling on add-ons (docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md).
// The database mirrors this in fn_addon_reprice / fn_pricing_check; both are pinned to the same numbers.
import { roundMoney, roundShillings } from './money';

const PERCENT_BASE = 100;
const DEFAULT_MARGIN = 0.1;

export interface PricingPlan { code: string; monthly: number; annual: number; modules: string[] }
export interface PricingModule { key: string; pct: number | null; basePlan: string }

export interface PairCheck {
  from: string;
  to: string;
  gap: number;
  extras: { key: string; monthly: number }[];
  extrasTotal: number;
  maxExtra: number;
  /** How many add-ons (cheapest first) it takes before upgrading is cheaper; null if never. */
  breakEven: number | null;
  /** Every single extra module costs less than the upgrade gap. */
  singleOk: boolean;
  /** Buying every extra module costs at least the upgrade price plus the margin. */
  lotOk: boolean;
}

/** Monthly and yearly price of one add-on: pct % of the base plan's monthly and annual price, in whole shillings (20261231022). */
export function addonPrice(basePlan: Pick<PricingPlan, 'monthly' | 'annual'>, pct: number): { monthly: number; annual: number } {
  if (!Number.isFinite(pct) || pct < 0 || pct > PERCENT_BASE) throw new Error('Percentage must be between 0 and 100');
  return {
    monthly: roundShillings((basePlan.monthly * pct) / PERCENT_BASE),
    annual: roundShillings((basePlan.annual * pct) / PERCENT_BASE),
  };
}

function breakEvenCount(prices: number[], gap: number): number | null {
  const sorted = [...prices].sort((a, b) => a - b);
  const running = sorted.reduce<number[]>((acc, price) => [...acc, (acc[acc.length - 1] ?? 0) + price], []);
  const index = running.findIndex((total) => total >= gap);
  return index < 0 ? null : index + 1;
}

/** One row per plan pair (cheaper A, dearer B), cheapest pair first. */
export function checkUpgrade(plans: PricingPlan[], modules: PricingModule[], margin: number = DEFAULT_MARGIN): PairCheck[] {
  const byPrice = [...plans].sort((a, b) => a.monthly - b.monthly);
  const priceOf = (key: string): number | null => {
    const mod = modules.find((m) => m.key === key);
    const base = byPrice.find((p) => p.code === mod?.basePlan);
    return mod && mod.pct !== null && base ? addonPrice(base, mod.pct).monthly : null;
  };
  return byPrice.flatMap((from, i) =>
    byPrice.slice(i + 1).map((to) => {
      const gap = roundMoney(to.monthly - from.monthly);
      const extras = to.modules
        .filter((key) => !from.modules.includes(key))
        .flatMap((key) => {
          const monthly = priceOf(key);
          return monthly === null ? [] : [{ key, monthly }];
        });
      const prices = extras.map((e) => e.monthly);
      const extrasTotal = roundMoney(prices.reduce((sum, p) => sum + p, 0));
      return {
        from: from.code,
        to: to.code,
        gap,
        extras,
        extrasTotal,
        maxExtra: prices.reduce((max, p) => Math.max(max, p), 0),
        breakEven: breakEvenCount(prices, gap),
        singleOk: prices.every((p) => p < gap),
        lotOk: roundMoney(from.monthly + extrasTotal) >= roundMoney(to.monthly * (1 + margin)),
      };
    }),
  );
}

export function isBreach(rows: PairCheck[]): boolean {
  return rows.some((r) => !r.singleOk || !r.lotOk);
}

/** Modules a company on this plan can still buy: priced, and not already in the plan. Trial buys none. */
export function addableModules<M extends { key: string; addon_monthly_price?: number | null }>(
  plan: { kind: string; modules: string[] },
  modules: M[],
): M[] {
  if (plan.kind !== 'subscription') return [];
  return modules.filter((m) => (m.addon_monthly_price ?? null) !== null && !plan.modules.includes(m.key));
}
