// Product codes (src/utils/productCode.ts).
import { codeWithQuantity, companyInitials, looksLikeCode, makeSku, readCode, readWrittenLine, shortCode, skuAfterEdit } from "../utils/productCode";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const p = (id: string, sku: string, category = "fish") => ({ id, name: id, sku, category });
const shop = [p("tilapia", "kk-fish-123"), p("omena", "kk-fish-124"), p("milk", "kk-milk-500", "milk"), p("soda", "6161100123456", "drinks"), p("old", "sku-1234", "x")];
const read = (t: string) => readCode(t, shop).map((h) => [h.product.id, h.quantity]);
const written = (t: string) => { const h = readWrittenLine(t, shop); return h && [h.product.id, h.quantity]; };

export function runProductCodeTests(runTest: Run) {
  runTest("Product code: initials follow the company name", () => {
    eq(["Kay Kays", "Test Bistro", "Bistro", "kay kays milk bar", "", "X"].map(companyInitials), ["KK", "TB", "BI", "KK", "SK", "XX"], "initials");
  });
  runTest("Product code: made from company, category and a free number", () => {
    eq(makeSku({ companyName: "Test Bistro", category: "Fish", products: [], random: () => 0 }), "TB-FISH-100", "first");
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: [p("a", "kk-fish-100")], random: () => 0 }), "BI-FISH-101", "free without the initials too");
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: [], taken: ["BI-FISH-100"], random: () => 0 }), "BI-FISH-101", "refused code skipped");
    eq(makeSku({ companyName: "Bistro", category: "T & C", products: [], random: () => 0 }), "BI-TCXX-100", "symbols left out");
    const full = Array.from({ length: 900 }, (_, i) => p(`${i}`, `bi-fish-${100 + i}`));
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: full, random: () => 0 }), "BI-FISA-100", "full category");
  });
  runTest("Product code: an edit keeps the number unless the category changes", () => {
    const base = { companyName: "Test Bistro", products: shop };
    eq(skuAfterEdit({ ...base, product: shop[0], category: "fish" }), "TB-FISH-123", "initials corrected");
    eq(skuAfterEdit({ ...base, product: shop[0], category: "meat" }).slice(0, 8), "TB-MEAT-", "new category");
    eq(skuAfterEdit({ ...base, product: shop[3], category: "meat" }), "6161100123456", "own code kept");
  });
  runTest("Product code: the quantity after the number", () => {
    eq(shortCode("kk-fish-123"), "FISH-123", "short");
    eq(read("fish-123"), [["tilapia", 1]], "one");
    eq(read("FISH-123.5"), [["tilapia", 0.5]], "half");
    eq(read("fish-12310"), [["tilapia", 10]], "ten");
    eq(read("fish 1231.5"), [["tilapia", 1.5]], "one and a half");
    eq(read("kk-fish-1240.5"), [["omena", 0.5]], "with initials");
    eq(read("fish-12305"), [], "05 refused");
    eq(read("fish-123.25"), [], "two decimals refused");
    eq(read("fish-1230"), [], "zero refused");
    eq(read("6161100123456"), [["soda", 1]], "factory barcode");
    eq(read("sku-12345"), [], "own codes take no quantity");
    eq(read("fish"), [], "a word is a search");
  });
  runTest("Product code: handwriting the camera mixes up", () => {
    eq(written("F1SH-I23.5"), ["tilapia", 0.5], "I and 1");
    eq(written("MiLK 5OO x 10"), ["milk", 10], "O and 0, times");
    eq(written("KK-FISH-12410"), ["omena", 10], "initials");
    eq(written("Shopping list"), null, "other words");
    eq(written("FISH-129"), null, "no such product");
  });
  runTest("Product code: a wrong reading can be put back in the box and fixed", () => {
    for (const quantity of [1, 0.5, 1.5, 10]) eq(read(codeWithQuantity({ product: shop[0], quantity })), [["tilapia", quantity]], `round trip ${quantity}`);
    eq(codeWithQuantity({ product: shop[3], quantity: 4 }), "6161100123456", "own code has no quantity");
    eq(["FISH-129", "kk fish 12910", "Total 500 ksh", "0712345678"].map(looksLikeCode), [true, true, false, false], "looks like a code");
  });
}
