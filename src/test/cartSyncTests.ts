// Cart sync on sign-in (20261231088, review fix): the newer of this device's cart and the saved one
// wins, so an old device can't put back a cart the shopper already ordered elsewhere.
import { pickCartOnSignIn } from "../../website/src/cartRules";
import type { CartLine } from "../../website/src/api";

const X: CartLine[] = [{ productId: "x", quantity: 2 }];
const Y: CartLine[] = [{ productId: "y", quantity: 1 }];
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

export function runCartSyncTests(run: (name: string, fn: () => void) => void) {
  run("Cart sync: a newer empty saved cart (ordered elsewhere) empties this device", () => {
    eq(pickCartOnSignIn({ lines: X, changedAt: 1000 }, { lines: [], updatedAt: 2000 }), { use: "server", lines: [] }, "server newer");
  });
  run("Cart sync: this device's newer cart is saved", () => {
    eq(pickCartOnSignIn({ lines: X, changedAt: 3000 }, { lines: Y, updatedAt: 2000 }), { use: "local", lines: X }, "local newer");
  });
  run("Cart sync: an empty device takes the saved cart; nothing saved keeps this one", () => {
    eq(pickCartOnSignIn({ lines: [], changedAt: 0 }, { lines: Y, updatedAt: 2000 }), { use: "server", lines: Y }, "empty device");
    eq(pickCartOnSignIn({ lines: X, changedAt: 0 }, { lines: [], updatedAt: null }), { use: "local", lines: X }, "nothing saved");
  });
}
