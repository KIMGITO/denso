// Part B (2026-12-05): the cart follows the shopper between a company's branches.
import { rehomeCart, splitCart } from "../../website/src/cartRules";
import { branchLink } from "../utils/domains";
import type { CartLine, Product } from "../../website/src/api";

const p = (id: string, name: string, price: number, inStock = true) => ({ id, name, price, inStock }) as unknown as Product;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

export function runCompanyCartTests(run: (name: string, fn: () => void) => void) {
  const A = [p("a-milk", "Milk 1L", 60), p("a-bread", "Bread", 55)];
  const B = [p("b-milk", "milk  1l", 65), p("b-eggs", "Eggs", 20)];
  const lines: CartLine[] = [{ productId: "a-milk", quantity: 2 }, { productId: "a-bread", quantity: 1 }];

  run("Cart: switching branch re-prices lines at the new branch's price", () => {
    const moved = rehomeCart(lines, A, B);
    const { ready } = splitCart(moved, B);
    eq(ready.map((r) => [r.line.productId, r.product.price * r.line.quantity]), [["b-milk", 130]], "milk at B's 65.00 x 2");
  });

  run("Cart: a line the new branch doesn't sell is kept and flagged missing", () => {
    const moved = rehomeCart(lines, A, B);
    eq(moved.length, 2, "nothing dropped");
    eq(splitCart(moved, B).missing.map((l) => l.name), ["Bread"], "bread is flagged");
  });

  run("Cart: A to B and back to A restores the line at A's price", () => {
    const back = rehomeCart(rehomeCart(lines, A, B), B, A);
    const { ready, missing } = splitCart(back, A);
    eq(missing.length, 0, "nothing missing at A");
    eq(ready.map((r) => [r.line.productId, r.product.price]), [["a-milk", 60], ["a-bread", 55]], "A's ids and prices");
  });

  run("Cart: a product sold out at the new branch counts as missing", () => {
    const C = [p("c-milk", "Milk 1L", 62, false)];
    eq(splitCart(rehomeCart(lines, A, C), C).ready.length, 0, "sold out is not ready");
  });

  run("Web address: a branch gets the company link with its store key; the main branch gets none", () => {
    eq(branchLink({ is_main: false, company_home: "shop.acme.test", store_key: "acme-west" }), "https://shop.acme.test/?store=acme-west", "branch link");
    eq(branchLink({ is_main: true, company_home: "shop.acme.test", store_key: "acme" }), null, "main has no branch link");
    eq(branchLink({ is_main: false, company_home: null, store_key: "acme-west" }), null, "no company address yet");
    eq(branchLink({ slug: null } as never), null, "older database: no keys");
  });
}
