// Product codes (src/utils/productCode.ts), and what the scanner makes of a picture
// (src/utils/writtenCode.ts, src/services/codeReader/found.ts).
import { understand } from "../services/codeReader/found";
import { LABELS, MAX_STICKERS, isLabel, runsOf, stickerPages, stickersPerPage } from "../services/productStickers";
import type { TextBox } from "../services/codeReader/textLines";
import { categoryPart, companyInitials, looksLikeCode, makeSku, needsCode, readCode, readNumber, showCode, skuAfterEdit } from "../utils/productCode";
import { CLASSES, matchCodes, plainText, type Reading } from "../utils/writtenCode";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const p = (id: string, sku: string, category = "fresh") => ({ id, name: id, sku, category });
const shop = [p("fish", "trfr533"), p("omena", "trfr534"), p("milk", "trmi500", "milk"), p("soda", "6161100123456", "drinks"), p("old", "kk-fish-123")];
const read = (t: string) => readCode(t, shop).map((h) => [h.product.id, h.quantity]);

// A line as the reader would give it: each character for two steps, a gap between. "a/b" in
// `also` adds a second likelihood, as the reader does when it can't decide.
const ORDER = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,-/|!$+?:*×·&()#=' ";
const line = (text: string, sure = 0.9): Reading => {
  const steps = text.length * 3 + 1;
  const probs = new Float32Array(steps * CLASSES).fill((1 - sure) / CLASSES);
  for (let t = 0; t < steps; t++) {
    const i = Math.floor((t - 1) / 3);
    probs[t * CLASSES + (t % 3 === 0 ? 0 : ORDER.indexOf(text[i]) + 1)] = sure;
  }
  return { steps, probs };
};
const codes = [...shop.map((x) => ({ code: showCode(x.sku), made: x.id !== "soda" && x.id !== "old" }))];
const best = (text: string) => { const [m] = matchCodes(line(text), codes); return [m.code, m.rest, m.doubt < 0.45]; };
const box: TextBox = { cx: 0, cy: 0, w: 1, h: 1, angle: 0 };
const seen = (...texts: string[]) => {
  const { hits, questions } = understand({ printed: [], written: texts.map((t) => ({ text: plainText(line(t)), matches: matchCodes(line(t), codes), box })) }, shop);
  return [hits.map((h) => [h.product.id, h.quantity]), questions.map((q) => [q.text, q.options.map((o) => o.product.id)])];
};

export function runProductCodeTests(runTest: Run) {
  runTest("Product code: two company letters, two category letters", () => {
    eq(["Kay Kays", "Test Bistro", "Bistro", "7 Eleven", "", "X"].map(companyInitials), ["KK", "TB", "BI", "EL", "SK", "XX"], "company");
    eq(["Fresh", "T & C", "7up", "é"].map(categoryPart), ["FR", "TC", "UP", "EX"], "category");
  });
  runTest("Product code: four letters, three free digits, no separators", () => {
    eq(makeSku({ companyName: "Test Restaurant", category: "Fresh", products: [], random: () => 0.4812 }), "TRFR533", "the owner's example");
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: [p("a", "bifi100")], random: () => 0 }), "BIFI101", "used number skipped");
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: [], taken: ["BIFI100"], random: () => 0 }), "BIFI101", "refused code skipped");
    const full = Array.from({ length: 900 }, (_, i) => p(`${i}`, `bifi${100 + i}`));
    eq(makeSku({ companyName: "Bistro", category: "Fish", products: full, random: () => 0 }), "BIFA100", "full category");
  });
  runTest("Product code: an edit keeps the code unless the category changes or the code is an old one", () => {
    const base = { companyName: "Test Restaurant", products: shop };
    eq(skuAfterEdit({ ...base, product: shop[0], category: "Fresh" }), "trfr533", "kept");
    eq(skuAfterEdit({ ...base, product: shop[0], category: "Meat" }).slice(0, 4), "TRME", "new category");
    eq(skuAfterEdit({ ...base, product: shop[3], category: "meat" }), "6161100123456", "own code kept");
    eq(/^TRFR\d{3}$/.test(skuAfterEdit({ ...base, product: shop[4], category: "fresh" })), true, "old code made short");
    eq(["", null, "KK-FISH-123", "TRFR533", "btr-250"].map(needsCode), [true, true, true, false, false], "who needs a code");
  });
  runTest("Product code: the quantity after the digits", () => {
    eq(read("trfr533"), [["fish", 1]], "one");
    eq(read("TRFR533.5"), [["fish", 0.5]], "half");
    eq(read("trfr53310"), [["fish", 10]], "ten");
    eq(read("trfr 533 x 1.5"), [["fish", 1.5]], "one and a half");
    eq(read("trfr53305"), [], "05 refused");
    eq(read("trfr533.25"), [], "two decimals refused");
    eq(read("trfr5330"), [], "zero refused");
    eq(read("6161100123456"), [["soda", 1]], "factory barcode");
    eq(read("KK-FISH-123"), [["old", 1]], "old code still scans");
    eq(read("trfr"), [], "a word is a search");
    eq(readNumber("533", shop).map((h) => h.product.id), ["fish"], "number alone");
    eq(readNumber("5331", shop), [], "only three digits");
    eq(["TRFR539", "trfr 53910", "Total 500 ksh", "0712345678"].map(looksLikeCode), [true, true, false, false], "looks like a code");
  });
  runTest("Scanner: handwriting is matched to the shop's codes", () => {
    eq(best("TRFR533"), ["TRFR533", "", true], "clean");
    eq(best("TRFR53310"), ["TRFR533", "10", true], "quantity");
    eq(best("TRFR5333"), ["TRFR533", "3", true], "quantity starting like the code ends");
    eq(best("TRFR533.5"), ["TRFR533", ".5", true], "half");
    eq(best("TRMI5OO 2"), ["TRMI500", "2", true], "O for 0, and a gap");
    eq(best("trfr534"), ["TRFR534", "", true], "small letters");
    eq(matchCodes(line("Shopping list"), codes)[0].doubt > 2.5, true, "other words");
    eq(matchCodes({ steps: 0, probs: new Float32Array(0) }, codes), [], "nothing");
  });
  runTest("Scanner: sure, ask, or leave alone", () => {
    eq(seen("TRFR533", "TRMI50010"), [[["fish", 1], ["milk", 10]], []], "two lines");
    eq(seen("534"), [[["omena", 1]], []], "number alone");
    eq(seen("Sugar"), [[], []], "other words");
    eq(seen("ABCD999"), [[], [["ABCD999", []]]], "a code of no product");
    const printed = understand({ printed: [{ text: "TRFR533", box }, { text: "999", box }], written: [] }, shop);
    eq([printed.hits.map((h) => h.product.id), printed.questions.map((q) => q.text)], [["fish"], ["999"]], "QR codes");
    const twins = [p("a", "123456"), p("b", "123456")];
    eq(understand({ printed: [{ text: "123456", box }], written: [] }, twins).questions[0].options.length, 2, "two products, one code");
  });
  runTest("Stickers: counts fill A4 pages in order, nothing for 0 or no code", () => {
    const fish = p("fish", "trfr533");
    const pages = stickerPages([{ product: fish, count: 25 }, { product: p("milk", "trmi500"), count: 2 }, { product: p("none", ""), count: 5 }, { product: p("omena", "trfr534"), count: 0 }], "medium");
    eq(stickersPerPage("medium"), 24, "medium is 3 x 8");
    eq(pages.map((pg) => pg.length), [24, 3], "27 stickers on two pages");
    eq(pages[1].map((x) => x.id), ["fish", "milk", "milk"], "order kept");
    eq(stickerPages([{ product: fish, count: 5000 }], "small").flat().length, MAX_STICKERS, "capped");
    eq(stickerPages([{ product: fish, count: 2.7 }], "large").flat().length, 2, "whole stickers only");
  });
  runTest("Stickers: label printer, one sticker a page at 50 x 25 bar code or 25 x 25 QR", () => {
    const fish = p("fish", "trfr533");
    eq(stickerPages([{ product: fish, count: 3 }], "label_bar").map((pg) => pg.length), [1, 1, 1], "one per page");
    eq([LABELS.label_bar.w, LABELS.label_bar.h, LABELS.label_bar.marks], [50, 25, "bar"], "bar label");
    eq([LABELS.label_qr.w, LABELS.label_qr.h, LABELS.label_qr.marks], [25, 25, "qr"], "QR label");
    eq([isLabel("label_qr"), isLabel("medium")], [true, false], "labels told apart");
  });
  runTest("Stickers: bars and QR rows drawn as runs", () => {
    eq(runsOf([false, true, true, false, true]), [[1, 2], [4, 1]], "two runs");
    eq(runsOf([]), [], "empty");
  });
}
