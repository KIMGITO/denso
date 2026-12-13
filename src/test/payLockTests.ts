// The till's payment lock (design 2026-12-13): once a customer is paying, the cart and how they
// pay can't change, and the lock outlives a reload and a branch switch.
import { useCartStore } from "../stores/cartStore";
import { readPayLock, newPayLock } from "../utils/payLock";
import type { Product } from "../types";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const bread = { id: "p-bread", name: "Bread", price: 50, stock: 10 } as unknown as Product;
const milk = { id: "p-milk", name: "Milk", price: 80, stock: 10 } as unknown as Product;
const lines = () => useCartStore.getState().cart.map((i) => [i.product.id, i.quantity, i.discountPercentage]);

function fresh(branch: string): void {
  useCartStore.setState({ payLock: null, cart: [], selectedCustomer: null, quote: null, held: [] });
  localStorage.removeItem(`isms:paylock:${branch}`);
}

export function runPayLockTests(runTest: Run): void {
  runTest("Pay lock: a paying cart can't be changed, held or cleared", () => {
    fresh("b-a");
    const s = useCartStore.getState();
    s.addToCart(bread); s.addToCart(bread);
    s.setPayLock(newPayLock({ stage: "waiting", via: "prompt", method: "M-Pesa", code: "", amount: 100 }), {}, "b-a");
    const before = lines();
    s.addToCart(milk); s.removeFromCart("p-bread"); s.updateCartQty("p-bread", 1); s.updateCartDiscount("p-bread", 50);
    s.clearCart(); s.loadQuote({ id: "q", number: "Q1" }, [], null);
    eq(lines(), before, "cart unchanged");
    eq(s.holdSale(), null, "no hold");
    useCartStore.setState({ held: [{ id: "h1", heldAt: "", label: "x", cart: [], customer: null, quote: null }] });
    eq(s.resumeHeld("h1"), null, "no switching to a held sale");
    s.selectCustomer({ id: "c1", name: "Jane" } as never);
    eq(useCartStore.getState().selectedCustomer?.id, "c1", "the prompted customer can still be linked");
    eq(lines(), before, "linking changes nothing else");
  });

  runTest("Pay lock: released, the till works again", () => {
    const s = useCartStore.getState();
    s.setPayLock(null, undefined, "b-a");
    s.clearCart();
    eq(lines(), [], "cleared");
    eq(readPayLock("b-a"), null, "nothing stored");
  });

  runTest("Pay lock: kept on the device per branch, through a reload and a branch switch", () => {
    fresh("b-a"); fresh("b-b");
    const s = useCartStore.getState();
    s.addToCart(bread);
    const lock = newPayLock({ stage: "paid", via: "prompt", method: "M-Pesa", code: "QK12AB34CD", amount: 50 });
    s.setPayLock(lock, { note: "x" }, "b-a");
    eq(readPayLock("b-a")?.lock.referenceId, lock.referenceId, "stored with its reference");
    s.restoreForBranch("b-b");
    eq([lines(), useCartStore.getState().payLock], [[], null], "the other branch has its own till");
    s.restoreForBranch("b-a");
    eq(lines(), [["p-bread", 1, 0]], "cart back");
    eq(useCartStore.getState().payLock?.code, "QK12AB34CD", "lock back");
    eq(useCartStore.getState().payLockExtras, { note: "x" }, "screen extras back");
    if (lock.referenceId === newPayLock({ stage: "paid", via: "prompt", method: "M-Pesa", code: "", amount: 1 }).referenceId) throw new Error("each lock has its own reference");
    s.setPayLock(null, undefined, "b-a");
  });
}
