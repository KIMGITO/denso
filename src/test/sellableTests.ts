// Ingredients and made-to-order dishes on the till (src/utils/sellable.ts, migration 20261231078).
import { isSoldAtTill, sellLimit } from "../utils/sellable";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: got ${String(got)}, want ${String(want)}`);
};

export function runSellableTests(runTest: Run) {
  runTest("Till: ingredients hidden, dishes never capped by stock", () => {
    eq(isSoldAtTill({ soldToCustomers: false }), false, "raw rice is not on the till");
    eq(isSoldAtTill({ soldToCustomers: true }), true, "milk is on the till");
    eq(isSoldAtTill({}), true, "an older product without the field is sold");
    eq(sellLimit({ stock: 3, madeToOrder: false }), 3, "a counted product stops at its stock");
    eq(sellLimit({ stock: 0, madeToOrder: true }), Number.POSITIVE_INFINITY, "a dish with 0 counted still sells");
    eq(sellLimit({ stock: 0 }), 0, "a counted product at 0 can't be sold");
  });
}
