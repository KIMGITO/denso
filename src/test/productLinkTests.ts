// Back-in-stock emails (20261231088) link to /products/<product id>; the shop forwards that to the
// product's readable address (seo.ts productPaths), and leaves every other address alone.
import { productPathForId } from "../../website/src/seo";
import type { Product } from "../../website/src/api";

const ID = "d5200000-0000-0000-0000-000000000000";
const OTHER = "d5300000-0000-0000-0000-000000000000";
const p = (id: string, name: string) => ({ id, name }) as unknown as Product;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

export function runProductLinkTests(run: (name: string, fn: () => void) => void) {
  const products = [p(OTHER, "Eggs tray"), p(ID, "Eggs tray")];
  run("Product link: an id address goes to the readable one (shared names keep their suffix)", () => {
    eq(productPathForId(products, `/products/${ID}`), "/products/eggs-tray-d52000", "second Eggs tray");
    eq(productPathForId(products, `/products/${OTHER}`), "/products/eggs-tray", "first Eggs tray");
  });
  run("Product link: readable, unknown and other addresses are left alone", () => {
    eq(productPathForId(products, "/products/eggs-tray"), null, "already readable");
    eq(productPathForId(products, "/products/e0000000-0000-0000-0000-000000000000"), null, "no such product");
    eq(productPathForId(products, "/shop"), null, "not a product address");
  });
}
