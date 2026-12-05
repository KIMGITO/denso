import { readFileSync } from "fs";
import { posterButton, posterFrame, posterParts } from "../../website/src/pages/adLook";
// Website looks: shared options, starting styles and the make-safe function (docs/superpowers/specs/2026-12-05-website-looks-design.md).
import type { Storefront } from "../../website/src/api";
import { homeHtml } from "../../website/src/render";
import { arrowClass, cornerClass, markerText, slideTextClasses } from "../../website/src/pages/heroLook";
import { editorLook } from "../services/websiteDraft";
import { heroLayout, type HeroSlide } from "../../website/src/heroSlides";
import { adLayout } from "../../website/src/adCards";
import { ORIGINAL_LOOK, STARTING_LOOKS, safeLook, siteLookFor, startingLook } from "../../website/src/siteLook";

type Run = (name: string, fn: () => void) => void;

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runSiteLookTests(run: Run) {
  run("site look: original is today's look", () => {
    eq(siteLookFor(undefined, 12345, "original"), ORIGINAL_LOOK, "original");
  });
  run("site look: starting look is stable", () => {
    eq(siteLookFor(undefined, 77, "modern"), siteLookFor(undefined, 77, "modern"), "stable");
    eq(siteLookFor(undefined, 77, "modern"), startingLook(77), "same as startingLook");
  });
  run("site look: starting looks vary", () => {
    eq(STARTING_LOOKS.length, 8, "count");
    eq(STARTING_LOOKS[0], ORIGINAL_LOOK, "first is original");
    const seen = new Set([0, 1, 2, 3, 4, 5, 6, 7].map((s) => JSON.stringify(startingLook(s))));
    eq(seen.size, 8, "distinct");
  });
  run("site look: bad values fall back", () => {
    const b = safeLook({ banner: { arrows: "star", markers: "lines" } }, ORIGINAL_LOOK).banner;
    eq(b.arrows, "round", "arrows");
    eq(b.markers, "lines", "markers");
  });
  run("site look: footer limits", () => {
    const col = (n: number) => ({ source: "own", links: Array.from({ length: n }, (_, i) => ({ label: `L${i}`, href: "/a" })) });
    eq(safeLook({ footer: { columns: Array.from({ length: 6 }, () => ({ source: "shop" })) } }, ORIGINAL_LOOK).footer.columns.length, 4, "4 columns");
    eq(safeLook({ footer: { columns: [col(10)] } }, ORIGINAL_LOOK).footer.columns[0].links!.length, 8, "8 links");
    const bad = [{ label: "a", href: "javascript:alert(1)" }, { label: "b", href: "http://x.com" }, { label: "c", href: "//evil.com" }, { label: "d", href: "/about" }, { label: "e", href: "https://x.com" }];
    eq(safeLook({ footer: { columns: [{ source: "own", links: bad }] } }, ORIGINAL_LOOK).footer.columns[0].links!.map((l) => l.label), ["d", "e"], "unsafe links dropped");
    eq(safeLook({ footer: { about: "x".repeat(300) } }, ORIGINAL_LOOK).footer.about!.length, 200, "about cut");
  });
  run("site look: non-own columns carry no links", () => {
    const c = safeLook({ footer: { columns: [{ source: "shop", links: [{ label: "a", href: "/a" }] }] } }, ORIGINAL_LOOK).footer.columns[0];
    eq("links" in c, false, "no links");
  });
  run("site look: no bottom-bar keys survive", () => {
    const f = safeLook({ footer: { poweredBy: false, legal: [] } }, ORIGINAL_LOOK).footer as unknown as Record<string, unknown>;
    eq("poweredBy" in f || "legal" in f, false, "bottom bar keys");
  });
}

export function runSlideCardLayoutTests(run: Run) {
  run("heroLayout falls back: background needs a picture", () => {
    eq(heroLayout({ id: "a", title: "t", images: [], side: "background" } as HeroSlide).side, "right", "no picture");
    eq(heroLayout({ id: "a", title: "t", images: ["x"], side: "background" } as HeroSlide).side, "background", "with picture");
    eq(heroLayout({ images: [], align: "middle" } as unknown as HeroSlide).align, "left", "bad align");
  });
  run("adLayout falls back", () => {
    eq(adLayout({ picture: "background" }).picture, "right", "no image");
    eq(adLayout({ image: "x", picture: "background" }).picture, "background", "with image");
    eq(adLayout({ textPlace: "side" as never }).textPlace, "top", "bad place");
  });
}

export function runEditorLookTests(run: Run) {
  run("editor look: an old draft with no look shows the starting style, and saving keeps it", () => {
    eq(editorLook({ look: null, brand: { design_preset: "modern" } }, 5), startingLook(5), "starting style");
    eq(editorLook({ look: null, brand: { design_preset: "original" } }, 5), ORIGINAL_LOOK, "original");
    const shown = editorLook({ look: null, brand: { design_preset: "modern" } }, 5);
    eq(editorLook({ look: shown, brand: { design_preset: "modern" } }, 5), shown, "saved unchanged");
  });
}

export function runHeroLookTests(run: Run) {
  run("hero look: arrows, corners, markers and the box behind words", () => {
    eq(arrowClass("none"), null, "no arrows");
    eq(arrowClass("round")!.includes("rounded-full"), true, "round");
    eq(markerText("numbers", 1, 4), "2 / 4", "numbers");
    eq(markerText("dots", 0, 4), null, "dots");
    eq(cornerClass("square"), "rounded-none", "square");
    eq(cornerClass("rounded"), "rounded-2xl", "original corners");
    eq(slideTextClasses({ side: "background", align: "left", place: "top" }).includes("bg-black/55"), true, "shaded box");
    eq(slideTextClasses({ side: "right", align: "left", place: "bottom" }), "", "plain column");
  });
  run("hero look: a store with arrows none still renders", () => {
    const store = {
      business: { name: "Look Shop", description: "", address: null, contactEmail: null, contactPhone: null, logoUrl: null, coverImageUrl: null, primaryColor: null, currency: "KSh", paymentMethods: [] },
      settings: { deliveryEnabled: true, deliveryFee: 0, minOrder: 0, assistantEnabled: false },
      products: [], look: { banner: { arrows: "none" } }, lookSeed: 3,
    } as unknown as Storefront;
    eq(homeHtml(store, "<ul></ul>", "<ul></ul>").includes("Look Shop"), true, "renders");
  });
}

export function runAdLookTests(run: Run) {
  run("ad look: height, text place and one height per row", () => {
    eq(posterFrame({ height: "standard", corners: "rounded", button: "pill" }).includes("aspect-[4/3]"), true, "standard");
    eq(posterFrame({ height: "standard", corners: "rounded", button: "pill" }), "group relative flex aspect-[4/3] overflow-hidden rounded-xl", "original classes");
    eq(posterParts({ picture: "background", textPlace: "bottom" }).text.includes("self-end"), true, "bottom");
    eq(posterParts({ picture: "right", textPlace: "bottom" }).text.includes("justify-end"), true, "justify");
    eq(posterButton("link").includes("underline"), true, "link");
    const src = readFileSync("website/src/pages/HomePage.tsx", "utf8");
    const poster = src.slice(src.indexOf("function AdPoster"), src.indexOf("function AdStrip"));
    eq(poster.includes("aspect-["), false, "height only from posterFrame");
  });
}
