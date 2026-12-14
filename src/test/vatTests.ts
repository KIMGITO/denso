// VAT per product (src/services/kra/vat.ts): the till works VAT out line by line at each product's
// rate, never on the whole receipt; a price typed with VAT included is worked back on save.
import { cartVat, priceBeforeVat, priceWithVat } from "../services/kra/vat";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const soda = { price: 100, quantity: 1, discountPercentage: 0, vatType: "B" as const };
const milk = { price: 65, quantity: 1, discountPercentage: 0, vatType: "C" as const };
const veg = { price: 50, quantity: 1, discountPercentage: 0, vatType: "A" as const };

export function runVatTests(runTest: Run) {
  runTest("VAT: a mixed basket charges VAT only on the 16% item (231.00, VAT 16.00)", () => {
    const tax = cartVat([soda, milk, veg], 215);
    eq(tax, 16, "VAT");
    eq(215 + tax, 231, "to pay");
  });

  runTest("VAT: a cart discount lowers VAT in proportion", () => {
    // 10% off the whole cart: the soda line is 90, VAT 14.40.
    eq(cartVat([soda, milk, veg], 193.5), 14.4, "VAT after a cart discount");
  });

  runTest("VAT: an 8% item and a line discount", () => {
    eq(cartVat([{ price: 200, quantity: 2, discountPercentage: 25, vatType: "E" }], 300), 24, "8% of 300");
  });

  runTest("VAT: a product without a type counts as 16%", () => {
    eq(cartVat([{ price: 100, quantity: 1, discountPercentage: 0 }], 100), 16, "default");
  });

  runTest("VAT: a shelf price that includes VAT is stored before VAT", () => {
    eq(priceBeforeVat(116, "B"), 100, "116 with VAT");
    eq(priceWithVat(100, "B"), 116, "back again");
    eq(priceBeforeVat(65, "C"), 65, "zero-rated keeps its price");
  });
}
