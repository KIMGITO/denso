// Bring back from an export ZIP (src/services/restoreFromExport.ts): the CSV the export writes
// (supabase/functions/export-company/build.ts) reads back cell for cell, and only the kinds that may be restored.
import { strToU8, zipSync } from "fflate";
import { toCsv } from "../../supabase/functions/export-company/build";
import { orderRows, parseCsv, readExportZip } from "../services/restoreFromExport";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
// No column is secret here: matches only the empty name "" and rejects "pin" or "name".
// Try it: https://regex101.com/?regex=%5E%24&testString=pin
const NO_SECRET = /^$/;
/** A big shop's customer list, and how long reading it may take. */
const BIG_SHOP_ROWS = 50_000;
const BIG_SHOP_MS = 3000;
/** "é" as Excel's plain "CSV" (Windows-1252) writes it: one byte that isn't UTF-8 on its own. */
const LATIN1_E_ACUTE = 0xe9;

export function runRestoreExportTests(runTest: Run) {
  runTest("Restore ZIP: the export's CSV reads back cell for cell", () => {
    const rows = [
      { id: "1", name: "Soap, big", note: 'He said "hi"', lines: "a\r\nb", pad: " x", empty: null, tags: ["a", "b"], meta: { k: 1 } },
      { id: "2", name: "Plain", note: "", lines: "", pad: "", empty: null, tags: [], meta: {} },
    ];
    eq(parseCsv(toCsv(rows, NO_SECRET)), [
      { id: "1", name: "Soap, big", note: 'He said "hi"', lines: "a\r\nb", pad: " x", empty: "", tags: '["a","b"]', meta: '{"k":1}' },
      { id: "2", name: "Plain", note: "", lines: "", pad: "", empty: "", tags: "[]", meta: "{}" },
    ], "round trip");
  });

  runTest("Restore ZIP: a file saved again without the byte-order mark and with \\n lines reads the same", () => {
    const csv = toCsv([{ id: "1", name: "Soap, big" }, { id: "2", name: "Milk" }], NO_SECRET).replace("\uFEFF", "").split("\r\n").join("\n");
    eq(parseCsv(csv), [{ id: "1", name: "Soap, big" }, { id: "2", name: "Milk" }], "no BOM, LF");
    eq(parseCsv(""), [], "empty file");
  });

  runTest("Restore ZIP: only the kinds that may be brought back are read", () => {
    const zip = zipSync({
      "csv/products.csv": strToU8(toCsv([{ id: "p1", name: "Soap" }], NO_SECRET)),
      "csv/transactions.csv": strToU8(toCsv([{ id: "t1" }], NO_SECRET)),
      "README.txt": strToU8("x"),
    });
    const got = readExportZip(zip);
    eq(Object.keys(got), ["products"], "kinds");
    eq(got.products, [{ id: "p1", name: "Soap" }], "rows");
  });

  runTest("Restore ZIP: a ZIP that isn't an export is refused", () => {
    let message = "";
    try { readExportZip(zipSync({ "x.txt": strToU8("x") })); } catch (e) { message = (e as Error).message; }
    eq(message, "This isn't a Denso export ZIP.", "message");
  });

  runTest("Restore ZIP: a shop with 50,000 customers reads in a few seconds", () => {
    const rows = Array.from({ length: BIG_SHOP_ROWS }, (_, i) => ({ id: `c${i}`, name: `Customer ${i}, Nairobi`, phone: `07${i}`, note: 'said "hi"' }));
    const started = Date.now();
    const got = parseCsv(toCsv(rows, NO_SECRET));
    eq(got.length, BIG_SHOP_ROWS, "rows");
    eq(got[BIG_SHOP_ROWS - 1].name, `Customer ${BIG_SHOP_ROWS - 1}, Nairobi`, "last row");
    if (Date.now() - started > BIG_SHOP_MS) throw new Error(`took ${Date.now() - started} ms`);
  });

  runTest("Restore ZIP: a file Excel saved as plain CSV (not UTF-8) is refused with what to do", () => {
    const latin1 = new Uint8Array([...strToU8("id,name\r\n1,Caf"), LATIN1_E_ACUTE, ...strToU8("\r\n")]);
    let message = "";
    try { readExportZip(zipSync({ "csv/customers.csv": latin1 })); } catch (e) { message = (e as Error).message; }
    eq(message, "customers.csv was saved in a way that loses letters like é. Use the ZIP as it was downloaded, or save it as CSV UTF-8.", "message");
  });

  runTest("Restore ZIP: a customer merged into another comes after the one it points to", () => {
    eq(orderRows("customers", [{ id: "b", merged_into_id: "a" }, { id: "a", merged_into_id: "" }]).map((r) => r.id), ["a", "b"], "customers");
    eq(orderRows("products", [{ id: "b" }, { id: "a" }]).map((r) => r.id), ["b", "a"], "other kinds keep their order");
  });
}
