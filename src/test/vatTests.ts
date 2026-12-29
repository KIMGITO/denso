// VAT per product (src/services/kra/vat.ts): the till works VAT out line by line at each product's
// rate, never on the whole receipt; a price typed with VAT included is worked back on save.
import { cartForSale, cartVat, priceBeforeVat, priceWithVat, vatLines } from "../services/kra/vat";
import { roundMoney } from "../utils/money";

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

  // 20261231080: a price that includes VAT is kept as typed and split only while VAT is on.
  const shelf = (price: number, quantity: number, discountPercentage = 0) => ({
    product: { price, vatType: "E" as const, priceIncludesVat: true }, quantity, discountPercentage,
  });
  const pay = (cart: ReturnType<typeof shelf>[], vatOn: boolean) => {
    const priced = cartForSale(cart, vatOn);
    const subtotal = roundMoney(priced.reduce((s, i) => s + i.product.price * i.quantity * (1 - i.discountPercentage / 100), 0));
    const vat = vatOn ? cartVat(vatLines(priced), subtotal) : 0;
    return { subtotal, vat, total: roundMoney(subtotal + vat) };
  };

  runTest("VAT: 230.00 with 8% included charges 230.00 with VAT off", () => {
    eq(pay([shelf(230, 1)], false), { subtotal: 230, vat: 0, total: 230 }, "no eTIMS");
  });

  runTest("VAT: 230.00 with 8% included is 212.96 + 17.04 with VAT on", () => {
    eq(pay([shelf(230, 1)], true), { subtotal: 212.96, vat: 17.04, total: 230 }, "one");
  });

  runTest("VAT: an included price never drifts with quantity or a line discount", () => {
    eq(pay([shelf(230, 2)], true).total, 460, "two");
    eq(pay([shelf(230, 7)], true).total, 1610, "seven");
    eq(pay([shelf(99.99, 3)], true).total, 299.97, "3 x 99.99");
    eq(pay([shelf(230, 2, 10)], true).total, 414, "10% off two");
    eq(pay([shelf(230, 1.5)], true).total, 345, "1.5");
  });

  runTest("VAT: a price before VAT still gets VAT on top", () => {
    const cart = [{ product: { price: 230, vatType: "E" as const, priceIncludesVat: false }, quantity: 1, discountPercentage: 0 }];
    const priced = cartForSale(cart, true);
    eq(priced[0].product.price, 230, "unchanged");
    eq(cartVat(vatLines(priced), 230), 18.4, "8% of 230");
  });

  runTest("VAT: an included price on a zero-rated product is not split", () => {
    const cart = [{ product: { price: 65, vatType: "C" as const, priceIncludesVat: true }, quantity: 1, discountPercentage: 0 }];
    eq(cartForSale(cart, true)[0].product.price, 65, "zero-rated");
  });
}
