// Website product options (20261231089): products with the same group fold into one item with a
// button per option; the card shows the cheapest buyable option and "from" when prices differ.
import { cardsFor, foldFor, sameGroup, foldProducts, matchesSearch } from "../../website/src/productGroups";
import type { Product } from "../../website/src/api";

const p = (id: string, price: number, extra: Partial<Product> = {}): Product => ({
  id, name: `Milk ${id}`, category: "Dairy", price, unit: "Packet", description: null, image: null, inStock: true, ...extra,
});
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const big = p("big", 120, { group: "Fresh Milk", option: "1 L" });
const small = p("small", 65, { group: "fresh milk ", option: "500 ml" });

export function runProductGroupTests(run: (name: string, fn: () => void) => void) {
  run("Groups: ungrouped products stay single", () => {
    const items = foldProducts([p("a", 10), p("b", 20)]);
    eq(items.map((i) => [i.id, i.options.length, i.fromPrice]), [["a", 1, false], ["b", 1, false]], "single");
  });
  run("Groups: case and spaces fold into one item, named as typed on the first option", () => {
    const items = foldProducts([big, small]);
    eq(items.length, 1, "one item");
    eq(items[0].name, "fresh milk", "name from the cheapest option, trimmed");
    eq(items[0].options.map((o) => o.id), ["small", "big"], "sorted by price");
  });
  run("Groups: from price when prices differ, not when equal", () => {
    const [item] = foldProducts([big, small]);
    eq([item.price, item.fromPrice], [65, true], "from");
    const [same] = foldProducts([p("x", 50, { group: "G", option: "Red" }), p("y", 50, { group: "G", option: "Blue" })]);
    eq(same.fromPrice, false, "equal prices");
    eq(same.options.map((o) => o.option), ["Blue", "Red"], "same price sorted by option name");
  });
  run("Groups: a sold-out cheapest option gives way to a buyable one", () => {
    const [item] = foldProducts([big, { ...small, inStock: false }]);
    eq([item.id, item.price, item.inStock], ["big", 120, true], "buyable first");
  });
  run("Groups: all sold out shows the cheapest, sold out", () => {
    const [item] = foldProducts([{ ...big, inStock: false }, { ...small, inStock: false }]);
    eq([item.id, item.inStock], ["small", false], "all sold out");
  });
  run("Groups: the was price only comes from the option shown", () => {
    const [item] = foldProducts([{ ...big, wasPrice: 150 }, small]);
    eq(item.wasPrice ?? null, null, "no borrowed offer");
    const [own] = foldProducts([big, { ...small, wasPrice: 80 }]);
    eq(own.wasPrice, 80, "own offer kept");
  });
  run("Groups: the picture falls back to another option's", () => {
    const [item] = foldProducts([{ ...big, image: "big.jpg" }, small]);
    eq([item.id, item.image], ["small", "big.jpg"], "fallback picture");
  });
  run("Groups: a group with one product left is plain", () => {
    const [item] = foldProducts([big]);
    eq(item.options.length, 1, "one option");
  });
  run("Groups: groups keep their place in the list", () => {
    const items = foldProducts([p("a", 10), big, p("b", 20), small]);
    eq(items.map((i) => i.id), ["a", "small", "b"], "first-appearance order");
  });
  run("Groups: foldFor keeps the named option", () => {
    const item = foldFor(big, [big, small]);
    eq([item.id, item.options.length, item.fromPrice], ["big", 2, false], "named option, its own price");
    eq(item.price, 120, "its own price");
  });
  run("Groups: search finds a group by an option's name", () => {
    const [item] = foldProducts([big, small]);
    eq(matchesSearch(item, "1 l"), true, "option label");
    eq(matchesSearch(item, "milk big"), true, "option product name");
    eq(matchesSearch(item, "bread"), false, "no match");
  });
  run("Groups: cardsFor gives one card per group from a slice, built from every option", () => {
    const plain = p("a", 10);
    const cards = cardsFor([big, plain, small], [plain, big, small, p("c", 5)]);
    eq(cards.map((c) => [c.id, c.options.length]), [["small", 2], ["a", 1]], "one per group, full options");
  });
  run("Groups: sameGroup ignores case and spaces; a product is its own group when ungrouped", () => {
    eq([sameGroup(big, small), sameGroup(big, p("a", 1)), sameGroup(p("a", 1), p("a", 1)), sameGroup(p("a", 1), p("b", 1))], [true, false, true, false], "same group");
  });
  run("Groups: cardsFor can keep the option a list named (adverts, offers, picks)", () => {
    const cards = cardsFor([big], [big, small], true);
    eq([cards[0].id, cards[0].options.length], ["big", 2], "named option shown");
  });
  run("Groups: 'from' only when the price shown is the lowest", () => {
    eq(foldFor(big, [big, small]).fromPrice, false, "1 L shown at its own price, not 'from'");
    const [item] = foldProducts([big, { ...small, inStock: false }]);
    eq([item.price, item.fromPrice], [120, false], "cheapest sold out: plain price of the one shown");
    eq(foldFor(small, [big, small]).fromPrice, true, "cheapest shown: from");
  });
}
