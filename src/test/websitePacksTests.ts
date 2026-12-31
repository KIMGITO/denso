// Website packs (20261231090/093): a tray and loose pieces of one product are separate cart lines
// that share what is left; saved carts from before packs load as pieces.
import { addToLines, capLine, lineSoldOut, fromSavedLines, linePrice, rehomeCart, setLineQuantity, splitCart } from "../../website/src/cartRules";
import type { CartLine, Product } from "../../website/src/api";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

const TRAY_SIZE = 30;
const TRAY_PRICE = 450;
const PIECE_PRICE = 16;
/** 132 eggs on the shelf: the server says 4 whole trays. */
const TRAYS_LEFT = 4;
/** The storefront shows at most 100 left for a product. */
const SHOWN_CAP = 100;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const ASK_MANY = 9;
const HALF_MORE = 1.5;
/** An exact count: 40 eggs left, enough for 1 tray. */
const EXACT_LEFT = 40;
const LOOSE = 20;
const LOOSE_FEW = 5;
const ASK_PIECES = 50;

const tray = { id: "t", name: "Tray", size: TRAY_SIZE, price: TRAY_PRICE, available: TRAYS_LEFT, inStock: true };
const eggs = (patch: Partial<Product> = {}): Product =>
  ({ id: "e", name: "Eggs", category: "Eggs", price: PIECE_PRICE, unit: "piece", description: null, image: null, inStock: true, available: SHOWN_CAP, packs: [tray], ...patch }) as Product;

export function runWebsitePacksTests(run: (name: string, fn: () => void) => void) {
  run("Website packs: a tray and pieces of one product are two cart lines", () => {
    let lines: CartLine[] = [];
    lines = addToLines(lines, eggs(), "t", ONE);
    lines = addToLines(lines, eggs(), null, TWO);
    lines = addToLines(lines, eggs(), "t", ONE);
    eq(lines.map((l) => [l.packId ?? null, l.quantity]), [["t", TWO], [null, TWO]], "lines");
    eq(lines[0].packName, "Tray", "the line remembers the pack's name for another branch");
  });
  run("Website packs: a tray with 132 pieces left caps at 4", () => {
    eq(capLine(eggs(), "t", ASK_MANY, []), TRAYS_LEFT, "4 trays");
    eq(capLine(eggs({ packs: [{ ...tray, inStock: false, available: 0 }] }), "t", ONE, []), 0, "sold-out tray");
    eq(capLine(eggs(), "t", HALF_MORE, []), ONE, "packs are whole");
  });
  run("Website packs: pieces in other lines leave less for a tray when the count is exact", () => {
    const p = eggs({ available: EXACT_LEFT, packs: [{ ...tray, available: ONE }] });
    eq(capLine(p, "t", ONE, [{ productId: "e", quantity: LOOSE }]), 0, "40 - 20 pieces is less than a tray");
    const after = setLineQuantity([{ productId: "e", quantity: ONE, packId: "t" }, { productId: "e", quantity: LOOSE_FEW }], p, null, ASK_PIECES);
    eq(after.map((l) => l.quantity), [ONE, EXACT_LEFT - TRAY_SIZE], "pieces capped at 40 - 30");
  });
  run("Website packs: a line is priced at its pack's price", () => {
    eq(linePrice(eggs(), { productId: "e", quantity: TWO, packId: "t" }), TRAY_PRICE, "tray");
    eq(linePrice(eggs(), { productId: "e", quantity: TWO }), PIECE_PRICE, "piece");
  });
  run("Website packs: an old saved cart line without packId loads as pieces", () => {
    eq(
      fromSavedLines([{ productId: "e", quantity: String(THREE) }, { productId: "e", quantity: TWO, packId: "t" }]),
      [{ productId: "e", quantity: THREE }, { productId: "e", quantity: TWO, packId: "t" }],
      "lines",
    );
  });
  run("Website packs: a removed pack's line is not ready; another branch's tray is found by name", () => {
    const lines: CartLine[] = [{ productId: "e", quantity: ONE, packId: "gone", packName: "Crate", name: "Eggs" }];
    eq(splitCart(lines, [eggs()]).missing.length, ONE, "pack gone: not ready");
    const there = eggs({ id: "e2", packs: [{ ...tray, id: "t2" }] });
    const moved = rehomeCart([{ productId: "e", quantity: TWO, packId: "t", packName: "Tray", name: "Eggs" }], [eggs()], [there]);
    eq([moved[0].productId, moved[0].packId], ["e2", "t2"], "same pack name at the other branch");
  });
  run("Website packs: a sold-out tray says so in the cart, while loose eggs still sell", () => {
    const soldOutTray = eggs({ available: LOOSE_FEW, packs: [{ ...tray, available: 0, inStock: false }] });
    eq(lineSoldOut(soldOutTray, "t"), true, "no tray left");
    eq(lineSoldOut(soldOutTray, null), false, "5 loose eggs left");
    eq(lineSoldOut(eggs({ inStock: false, available: 0 }), null), true, "nothing left");
    eq(lineSoldOut(eggs(), "gone"), true, "a removed pack can't be ordered");
    eq(lineSoldOut(eggs(), "t"), false, "trays left");
  });
}
