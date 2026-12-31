// Home profit counts stock lost or found (20261231069): the same books figure Finance and
// Books > Profit & loss use, so the three screens agree (money rule 2).
import { analyse, makeBuckets } from "../features/home/metrics";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const range = { start: new Date("2026-12-01T00:00:00+03:00"), end: new Date("2026-12-31T23:59:59+03:00") };
const LOST = 120; // 4 loaves at a cost of 30.00
const FOUND = 30; // 1 loaf found again
const OLD_LOSS = 500; // before the range
const empty = { transactions: [], expenses: [], debtPayments: [], payments: [] };

export function runHomeStockLossTests(runTest: Run) {
  runTest("Home: a stock count that finds goods missing lowers what is left after spending (KSh 120.00 lost)", () => {
    const r = analyse({ ...empty, stockLosses: [{ date: "2026-12-10T10:00:00+03:00", value: LOST }] }, range, makeBuckets(range, "day"));
    eq(r.total.stockLost, LOST, "stock lost");
    eq([r.total.profit, r.total.afterSpending], [0, -LOST], "profit is sold minus cost; the loss comes off after spending");
  });
  runTest("Home: stock found raises what is left after spending, and losses outside the range are left out", () => {
    const r = analyse({ ...empty, stockLosses: [
      { date: "2026-12-10T10:00:00+03:00", value: LOST },
      { date: "2026-12-11T10:00:00+03:00", value: -FOUND },
      { date: "2026-10-01T10:00:00+03:00", value: OLD_LOSS },
    ] }, range, makeBuckets(range, "day"));
    eq(r.total.afterSpending, FOUND - LOST, "after spending");
  });
}
