// Ingredients and made-to-order dishes on the till (src/utils/sellable.ts, migration 20261231078).
import { isSoldAtTill, sellLimit, isIngredient, kitchenStockOf, listFor, ingredientEdit } from "../utils/sellable";
import type { Product } from "../types";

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

  runTest("Ingredients: own list, kitchen copy of a product for sale", () => {
    const p = (id: string, extra: Partial<Product> = {}) => ({ id, name: id, category: "x", price: 0, cost: 0, image: "", stock: 0, minStock: 0, unit: "L", sku: "", ...extra }) as Product;
    const milk = p("milk"), kitchen = p("k", { soldToCustomers: false, ingredientOf: "milk" }), rice = p("rice", { soldToCustomers: false });
    const all = [milk, kitchen, rice];
    eq(isIngredient({ soldToCustomers: false }), true, "raw rice is an ingredient");
    eq(isIngredient({}), false, "an older product without the field is for sale");
    eq(kitchenStockOf("milk", all)?.id, "k", "milk's kitchen copy is found");
    eq(kitchenStockOf("rice", all), undefined, "rice has no kitchen copy");
    eq(listFor("products", all).map((x) => x.id).join(","), "milk", "Products lists only what is for sale");
    eq(listFor("ingredients", all).map((x) => x.id).join(","), "k,rice", "Ingredients lists only ingredients");
  });

  runTest("Ingredients: cost can't be typed over stock on the shelf (books would drift)", () => {
    const form = { cost: 80, minStock: 2, reorderQty: 10, preferredSupplierId: null, name: "Rice", unit: "kg" };
    eq("cost" in ingredientEdit({ stock: 4, ingredientOf: null }, form), false, "4 kg on the shelf: cost is left alone");
    eq(ingredientEdit({ stock: 0, ingredientOf: null }, form).cost, 80, "empty: the cost can be set");
    eq(ingredientEdit({ stock: 0, ingredientOf: "milk" }, form).name, undefined, "a kitchen copy keeps the product's name");
    eq(ingredientEdit({ stock: 0, ingredientOf: null }, form).unit, "kg", "a plain ingredient can change its unit when empty");
    eq(ingredientEdit({ stock: 3, ingredientOf: null }, form).unit, undefined, "not with stock on the shelf");
  });
}
