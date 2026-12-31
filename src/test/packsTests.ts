// Packs and pieces (20261231090): the shared pack maths used by the app, the website and eTIMS
// (supabase/functions/shared/packs.ts).
import { linePieces, packAvailable, packByBarcode, packCostsMore, packLabel, stockInPacks } from "../../supabase/functions/shared/packs";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const tray = { id: "t", name: "Tray", size: 30, price: 450, barcode: "TRAY-30" };
const crate = { id: "c", name: "Crate", size: 360, price: 5200, barcode: null };

export function runPacksTests(run: (name: string, fn: () => void) => void) {
  run("Packs: a line moves quantity x size pieces", () => {
    eq(linePieces(2, 30), 60, "2 trays");
    eq(linePieces(3, null), 3, "pieces");
    eq(linePieces(1.5, undefined), 1.5, "loose pieces keep their decimal");
  });
  run("Packs: stock shows the largest pack that fits, then loose pieces", () => {
    eq(stockInPacks(132, [tray, crate], "egg"), "4 Tray + 12 egg (132)", "trays and eggs");
    eq(stockInPacks(120, [tray], "egg"), "4 Tray (120)", "whole trays");
    eq(stockInPacks(12, [tray], "egg"), "12 egg", "no pack fits");
    eq(stockInPacks(132, [], "egg"), "132 egg", "no packs");
    eq(stockInPacks(400, [tray, crate], "egg"), "1 Crate + 40 egg (400)", "largest pack first");
    eq(stockInPacks(2.5, [tray], "kg"), "2.5 kg", "decimals kept");
  });
  run("Packs: whole packs a shopper can still buy, up to 100", () => {
    eq(packAvailable(132, 30), 4, "4 trays");
    eq(packAvailable(29, 30), 0, "none");
    eq(packAvailable(100000, 30), 100, "capped");
  });
  run("Packs: warn when a pack costs more than its pieces", () => {
    eq(packCostsMore({ size: 30, price: 500 }, 16), true, "500 > 480");
    eq(packCostsMore({ size: 30, price: 450 }, 16), false, "450 < 480");
  });
  run("Packs: label and barcode", () => {
    eq(packLabel(tray), "Tray (30)", "label");
    eq(packByBarcode(" tray-30 ", [tray, crate])?.id, "t", "barcode, any case");
    eq(packByBarcode("nope", [tray, crate]), null, "unknown code");
  });
}
