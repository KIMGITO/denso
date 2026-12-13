// Saving a file (src/core/native/FileService.ts): names every system accepts, and what the sheet
// after a download may offer in a browser, which can't open folders.
import { safeFileName, savedFileActions } from "../core/native/FileService";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const NAME_MAX = 120;

export function runSavedFileTests(runTest: Run): void {
  runTest("Saved files: names are safe everywhere and keep their ending", () => {
    eq(safeFileName("INV/21 A.pdf"), "INV-21-A.pdf", "slash and space");
    eq(safeFileName("../../.bashrc"), "bashrc", "no folders or hidden files");
    eq(safeFileName("   "), "file", "nothing left");
    const long = safeFileName(`${"a".repeat(NAME_MAX)}.xlsx`);
    eq([long.length, long.endsWith(".xlsx")], [NAME_MAX, true], "long name");
  });
  runTest("Saved files: the phone offers everything; a browser only what it can do", () => {
    const g = globalThis as { window?: unknown };
    const had = g.window;
    g.window = {};
    try {
      const pdf = new Blob(["x"], { type: "application/pdf" });
      eq(savedFileActions({ name: "a.pdf", blob: pdf, where: "Downloads", uri: "content://x" }), { share: true, open: true, folder: true }, "phone");
      eq(savedFileActions({ name: "a.pdf", blob: pdf, where: "" }), { share: false, open: true, folder: false }, "browser PDF");
      eq(savedFileActions({ name: "a.zip", blob: new Blob(["x"], { type: "application/zip" }), where: "" }), { share: false, open: false, folder: false }, "browser ZIP");
    } finally {
      g.window = had;
    }
  });
}
