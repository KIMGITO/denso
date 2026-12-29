// Units of measure and recipe sums (src/utils/units.ts, src/utils/recipes.ts, migration 20261231074).
import { readFileSync } from "node:fs";
import { UNITS, convertQty, findUnit, unitKind, unitLabel, unitsConvert, unitsLike } from "../utils/units";
import { batchNeed } from "../utils/recipes";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(what);
};

export function runUnitsTests(runTest: Run) {
  runTest("Units: spellings, kinds and conversion", () => {
    eq(unitLabel("Kgs."), "kg", "Kgs. is kg");
    eq(unitLabel("Litres"), "L", "Litres is L");
    eq(unitLabel("  pcs "), "piece", "pcs is piece");
    eq(unitLabel("Debe"), "Debe", "a typed unit is kept as typed");
    eq(findUnit("")?.key, "piece", "no unit is a piece");
    eq(unitKind("Debe"), "unit:debe", "a typed unit is its own kind");
    eq(convertQty(500, "g", "kg"), 0.5, "500 g is 0.5 kg");
    eq(convertQty(2, "L", "ml"), 2000, "2 L is 2000 ml");
    eq(convertQty(2, "dozen", "pcs"), 24, "2 dozen is 24 pieces");
    eq(convertQty(1, "kg", "piece"), null, "kg and pieces don't convert");
    eq(convertQty(3, "debe", "Debe"), 3, "a typed unit matches itself");
    ok(!unitsConvert("plate", "bowl"), "a plate is not a bowl");
    eq(unitsLike("Kgs"), ["kg", "g"], "units that convert with kg");
    eq(unitsLike("Debe"), ["Debe"], "a typed unit has only itself");
  });

  runTest("Units: the database knows the same list (20261231074)", () => {
    const sql = readFileSync("supabase/migrations/20261231074_recipe_units.sql", "utf8");
    const rows = [...sql.matchAll(/\('([^']+)', '([^']+)', (\d+), ARRAY\[([^\]]*)\]\)/g)].map((m) => ({
      key: m[1], kind: m[2], factor: Number(m[3]), names: m[4].split(", ").map((n) => n.replace(/'/g, "")),
    }));
    eq(rows.length, UNITS.length, "same number of units");
    for (const u of UNITS) {
      const r = rows.find((x) => x.key === u.key);
      ok(r, `${u.key} is in the database list`);
      eq([r!.kind, r!.factor], [u.kind, u.factor], `${u.key} has the same kind and size`);
      eq([...new Set(r!.names)].sort(), [...new Set([u.key.toLowerCase(), ...u.aliases])].sort(), `${u.key} has the same spellings`);
    }
  });

  runTest("Recipes: per batch, in the stock unit, waste apart, too-small refused", () => {
    const pot = { yieldQuantity: 20, yieldUnit: "plates" };
    const made = { quantity: 40, unit: "plate" };
    eq(batchNeed({ quantityRequired: 2, unit: "kg", wastePercentage: 10 }, pot, made, "kg"), { use: 4, waste: 0.4, total: 4.4, exact: 4.4, tooSmall: false }, "rice: 2 pots x 2 kg + 10%");
    eq(batchNeed({ quantityRequired: 500, unit: "ml" }, pot, made, "L")?.total, 1, "oil: 2 x 500 ml = 1 L");
    eq(batchNeed({ quantityRequired: 40, unit: "g" }, pot, { quantity: 20, unit: "plate" }, "kg")?.tooSmall, true, "40 g of salt counted in kg is too small");
    eq(batchNeed({ quantityRequired: 40, unit: "g" }, pot, { quantity: 20, unit: "plate" }, "g")?.total, 40, "counted in g it is fine");
    eq(batchNeed({ quantityRequired: 2, unit: "kg" }, pot, made, "piece"), null, "kg into pieces: no answer");
    eq(batchNeed({ quantityRequired: 2, unit: "kg" }, { yieldQuantity: 1, yieldUnit: "Litres" }, { quantity: 3, unit: "L" }, "kg")?.total, 6, "a recipe that makes 1 is multiplied as before");
  });
}
