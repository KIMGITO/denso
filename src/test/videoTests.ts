// How-to video scripts (docs/superpowers/specs/2026-12-29-howto-videos-design.md):
// documentation/videos/NN-<slug>.md -> documentation/videos/catalogue.json.
import { readFileSync } from "node:fs";
import { buildCatalogue, parseVideoScript } from "../../scripts/videoCatalogue";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const throws = (fn: () => unknown, what: string) => {
  try { fn(); } catch { return; }
  throw new Error(`${what}: did not throw`);
};

const SCRIPT = `---
title: Make a sale
description: Ring up a sale on the till.
section: 2.1 POS (the till)
youtube:
---

## Step: open-till
Chapter: Starting a sale
Shown: The till with an empty cart
Say: To start a sale, open the Till.

## Step: add-items
Shown: Two products in the cart
Say: Tap each product to add it.
`;

export function runVideoTests(runTest: Run) {
  runTest("Video script: parses front matter and steps", () => {
    const v = parseVideoScript("03-make-a-sale.md", SCRIPT);
    eq(v.number, 3, "number from the file name");
    eq(v.slug, "make-a-sale", "slug from the file name");
    eq(v.title, "Make a sale", "title");
    eq(v.section, "2.1 POS (the till)", "section");
    eq(v.youtube, null, "blank youtube is null");
    eq(v.steps.length, 2, "two steps");
    eq(v.steps[0], { id: "open-till", shown: "The till with an empty cart", say: "To start a sale, open the Till.", chapter: "Starting a sale" }, "first step");
    eq(v.steps[1].say, "Tap each product to add it.", "second step says");
    eq(v.steps[1].chapter, null, "no chapter line is null");
    eq(parseVideoScript("03-make-a-sale.md", SCRIPT.replace("youtube:", "youtube: https://youtu.be/abc123")).youtube, "https://youtu.be/abc123", "youtube link kept");
    eq(JSON.stringify(parseVideoScript("03-make-a-sale.md", SCRIPT.replace(/\n/g, "\r\n"))), JSON.stringify(v), "a Windows checkout (\\r\\n line ends) reads the same");
  });

  runTest("Video script: refuses bad files", () => {
    throws(() => parseVideoScript("make-a-sale.md", SCRIPT), "name without NN-");
    throws(() => parseVideoScript("03-Make_a_sale.md", SCRIPT), "bad slug");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("title: Make a sale", `title: ${"x".repeat(101)}`)), "title over 100");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("## Step: add-items", "## Step: open-till")), "duplicate step id");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("Say: Tap each product to add it.", "")), "step without Say");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("## Step: add-items", "## Step: Add Items")), "bad step id");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("youtube:", "youtube: https://evil.example/x")), "youtube not a YouTube link");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace("title: Make a sale\n", "")), "missing title");
    throws(() => parseVideoScript("03-make-a-sale.md", SCRIPT.replace(/## Step[\s\S]*/, "")), "no steps");
  });

  runTest("Video catalogue: catalogue.json is up to date", () => {
    const want = JSON.parse(readFileSync("documentation/videos/catalogue.json", "utf8"));
    eq(buildCatalogue("documentation/videos"), want, "run npm run videos:catalogue");
  });
}
