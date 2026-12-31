// The platform's public pages (docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md):
// shared layout, trial link, home, plans, directory, sitemap.
import { platformPage, trialHref, trialLabel } from "../../website/worker/platformLayout";
import type { PublicPlans } from "../../website/worker/platformLayout";
import { homePageHtml } from "../../website/worker/homePage";
import { plansPageHtml } from "../../website/worker/plansPage";
import { featureRows } from "../../website/worker/planCards";
import { businessPageHtml, BUSINESS_PATHS, BUSINESS_SECTIONS } from "../../website/worker/businessPages";
import { art } from "../../website/worker/platformArt";
import { helpPageHtml } from "../../website/worker/helpPage";
import { onlineShopPageHtml } from "../../website/worker/onlineShopPage";
import { BUSINESS_PAGES, cheapestPlan, platformKeyFile, platformPaths, platformSitemap, SHARE_PICTURES, suggestedPlan } from "../../website/worker/platformLayout";
import { directoryPageHtml } from "../../website/worker/directoryPage";
import { restaurantPageHtml } from "../../website/worker/restaurantPage";
import { contactPageHtml } from "../../website/worker/contactPage";
import { FEATURES, QUESTIONS, featuresPageHtml } from "../../website/worker/featuresPage";
import { downloadPageHtml, downloadsFrom } from "../../website/worker/downloadPage";
import { brandName, waNumber, whatsappHref } from "../../website/worker/platformLayout";
import { buildLegalPage, LEGAL_PAGES, LEGAL_SITE } from "../../website/src/legalPages";
import { escapeHtml } from "../../website/src/render";
import { existsSync, readFileSync, statSync } from "node:fs";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(what);
};

export const PLANS: PublicPlans = {
  platform_name: "Denso POS", app_url: "https://app.denso.co.ke", trial_enabled: true, trial_days: 14, vat_percent: 0,
  terms_url: null, contact_text: "Call 0700 000 000", modules: [],
  plans: [
    { code: "starter", name: "Starter", kind: "subscription", description: "One shop", monthly_price: 3000, annual_price: 30000, one_time_price: null, setup_fee: null, max_branches: 1, max_staff: 3, storage_mb: 100, ai_daily_cap: 0, addons_allowed: false, show_powered_by: true, modules: [] },
    { code: "pro", name: "Pro", kind: "subscription", description: "Growing", monthly_price: 6000, annual_price: 60000, one_time_price: null, setup_fee: null, max_branches: 3, max_staff: 10, storage_mb: 500, ai_daily_cap: 20, addons_allowed: true, show_powered_by: true, modules: [] },
    { code: "pro_plus", name: "Pro Plus", kind: "subscription", description: "Chains", monthly_price: 12000, annual_price: 120000, one_time_price: null, setup_fee: null, max_branches: 10, max_staff: 40, storage_mb: 2000, ai_daily_cap: 100, addons_allowed: true, show_powered_by: false, modules: ["own_domain"] },
  ],
};
export const SITE = { name: "Denso POS", domain: "denso.co.ke", appUrl: "https://app.denso.co.ke", googleVerification: null, bingVerification: null, directory: true };

/** Plans as the Console sets them after 20261231011/20261231017: Pro suggested, add-ons on every plan, a one-off plan. */
const MOD = (key: string, name: string, monthly: number | null) => ({ key, name, tier: "advanced", addable: true, addon_monthly_price: monthly, addon_annual_price: monthly == null ? null : monthly * 10 });
export const P2: PublicPlans = {
  ...PLANS, grace_days: 7, read_only_days: 30,
  modules: [MOD("online_store", "Online store", 1000), MOD("deliveries", "Deliveries and riders", 600), MOD("own_branch_name", "Own branch name", null)],
  plans: [
    ...PLANS.plans.map((p) => ({ ...p, addons_allowed: true, suggested: p.code === "pro", modules: p.code === "starter" ? [] : p.code === "pro" ? ["deliveries"] : ["deliveries", "online_store"] })),
    { code: "lifetime", name: "Lifetime", kind: "perpetual", description: "Pay once", monthly_price: null, annual_price: null, one_time_price: 90000, setup_fee: null, max_branches: 1, max_staff: 5, storage_mb: 1024, ai_daily_cap: 0, addons_allowed: false, show_powered_by: true, modules: [] },
  ],
};
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

export function runPlatformPagesTests(runTest: Run) {
  runTest("Platform layout: trial button, escaping, canonical", () => {
    const html = platformPage({ title: "T", description: "D", path: "/plans", siteUrl: "https://denso.test", site: SITE, plans: PLANS, body: "<p>x</p>" });
    ok(html.includes('<link rel="canonical" href="https://denso.test/plans">'), "canonical is the page's own address");
    ok(html.includes("Try it Free for 14 Days") && html.includes("https://app.denso.co.ke/?plan=trial"), "the header leads to the free trial");
    ok(html.includes('href="/shops"') && html.includes('href="/terms"') && html.includes("Call 0700 000 000"), "footer links and contact text");
    const noTrial = { ...PLANS, trial_enabled: false };
    eq(trialHref(noTrial), "/plans", "no trial: the button goes to the plans");
    eq(trialLabel(noTrial), "Choose a plan", "no trial: the button says so");
    eq(trialHref({ ...PLANS, app_url: null }), "/plans", "no app address: no broken link");
    eq(trialHref(null), "/plans", "no plan data: plans page");
    const evil = platformPage({ title: 'a<b>"c', description: 'd"<x>', path: "/", siteUrl: "https://denso.test", site: { ...SITE, name: 'a<b>"c' }, plans: { ...PLANS, platform_name: 'a<b>"c' }, body: "" });
    ok(!evil.includes("a<b>") && !evil.includes("<x>"), "names and descriptions are escaped everywhere");
    ok(!evil.includes('a<b>"c'), "no raw name in the page");
  });

  runTest("Platform plan helpers: cheapest and suggested", () => {
    eq(cheapestPlan(PLANS)?.code, "starter", "the cheapest subscription by monthly price");
    eq(suggestedPlan({ ...PLANS, plans: PLANS.plans.map((p) => ({ ...p, suggested: p.code === "pro" })) })?.code, "pro", "the flagged plan");
    eq(suggestedPlan(PLANS), null, "no flag: no suggestion");
    eq(cheapestPlan({ ...PLANS, plans: [] }), null, "no plans: none");
    eq(cheapestPlan(null), null, "no data: none");
  });

  runTest("Platform home page: the mock-up's first screen, Denso POS, search words, example till", () => {
    const html = homePageHtml(P2, "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/">'), "home canonical");
    ok(html.includes("<title>Denso POS: POS, Online Shop and Books for Kenyan Businesses</title>"), "the title leads with POS, the online shop and books");
    ok(html.includes('<meta name="description" content="Sell in store and online from one app, with no extra website to build. Stock, books, customers, orders and adverts. Works offline. Try it free for 14 days.">'), "the online shop first, with the trial");
    ok(!/<meta name="description" content="[^"]*KSh/.test(html), "no price in the description (prices only on /plans)");
    ok(html.includes('class="brand"') && html.includes('src="/logo.png"'), "the platform's own logo");
    ok(html.includes("Your shop, in your pocket.") && html.includes("Sell in store and online. Know your stock. Know your money.") && html.includes("Today's till") && html.includes('class="types"'), "the selling words and the mock-up's parts");
    ok(html.includes("works on phone, tablet and computer. Even without internet."), "devices and offline");
    ok(html.includes('href="/features"') && html.includes("See how it works") && html.includes('href="/download"'), "See how it works goes to /features, and /download is linked");
    ok(html.includes(">EXAMPLE<") && html.includes("KSh 18,450.00") && html.includes("42 items, 28 sales"), "the till is a labelled example whose ways of paying add up");
    ok(html.includes("KSh 6,200.00") && html.includes("KSh 10,800.00") && html.includes("KSh 1,450.00"), "money with 2 decimals");
    for (const path of BUSINESS_PATHS) ok(html.includes(`href="${path}"`), `the home page links to ${path}`);
    ok(!/duka/i.test(html.replace(/type-duka/g, "")), "shops, not dukas (owner 2026-12-31)");
    ok(html.indexOf("Your online shop, no extra website") > 0 && html.indexOf("Your online shop, no extra website") < html.indexOf("Stock you can trust"), "the online shop comes first among the problems solved");
    ok(!html.includes("Most popular") && !html.includes("Made for Kenyan businesses"), "no badge and no unbacked claim");
    ok(!html.includes("Test 1") && !/double-entry/i.test(html), "no test names, no accounting words");
    ok(html.includes("No card needed"), "the trial needs no card");
    const none = homePageHtml({ ...P2, trial_enabled: false, app_url: null }, "https://denso.test", SITE);
    ok(!none.includes("Try it Free") && !none.includes("?plan=") && !none.includes("No card needed"), "no trial and no app address: no trial button, no trial promise, no broken link");
    ok(none.includes("Choose a plan"), "the button says Choose a plan");
    ok(none.includes('content="Sell in store and online from one app, with no extra website to build. Stock, books, customers, orders and adverts. Works offline.">'), "trial off: no trial in the description");
  });

  runTest("Platform questions page: answers from the data, structured data", () => {
    const html = helpPageHtml(P2, "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/help">') && html.includes("Questions? Answered."), "canonical and heading");
    ok(html.includes("KSh 3,000.00") && html.includes("monthly KRA file") && html.includes("7 day grace"), "prices, KRA and grace days from the data");
    ok(html.includes('"@type":"FAQPage"') && count(html, /"@type":"Question"/g) === 6, "six questions as structured data");
    ok(!html.includes("wa.me"), "no WhatsApp number: no WhatsApp link");
    ok(helpPageHtml(P2, "https://denso.test", { ...SITE, whatsapp: "0712 345 678" }).includes("wa.me/254712345678"), "a number: Chat on WhatsApp");
  });

  runTest("Platform online shop page", () => {
    const html = onlineShopPageHtml(P2, "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/online-shop">') && html.includes("Your shop,") && html.includes("Even after you close."), "canonical and heading");
    ok(html.includes("/platform/art/shop-phone.webp") && html.includes("Order lands in your till"), "the mock-up's pictures and steps");
  });

  runTest("Platform business pages: every kind of business, written for it, built for search", () => {
    for (const path of BUSINESS_PATHS) {
      const html = businessPageHtml(path, P2, "https://denso.test", SITE) ?? "";
      ok(html.includes(`<link rel="canonical" href="https://denso.test${path}">`) && html.includes("System in Kenya - Denso POS</title>"), `${path}: title and canonical`);
      ok(!/without the guessing|A day in your/.test(html), `${path}: no stock-phrase heading (owner, 2026-12-31)`);
      eq(count(html, /<h1[ >]/g), 1, `${path}: one h1`);
      ok(html.includes("Try it Free for 14 Days") && html.includes('href="/plans"'), `${path}: trial and plans`);
      ok(!/KSh/.test(html), `${path}: no prices outside /plans`);
      ok(!/class="(sv|card|hcard)/.test(html), `${path}: no boxed cards`);
      ok(html.includes('"@type":"FAQPage"') && html.includes('"@type":"BreadcrumbList"') && html.includes('href="/features"'), `${path}: questions, breadcrumb and a link to every feature`);
      const kinds = html.slice(html.indexOf('class="f-kinds"'), html.indexOf('class="f-qs"'));
      ok(kinds.includes("<li><a href=") && !kinds.includes(`href="${path}"`), `${path}: the other kinds of business, not itself`);
      ok(!/duka/i.test(html.replace(/duka-hero/g, "")), `${path}: shops, not dukas`);
    }
    for (const { path, sections } of BUSINESS_SECTIONS) {
      ok(sections.length >= 5, `${path}: at least five sections`);
      ok(sections.every((x) => x.text.length === 2 && x.text.join(" ").split(/\s+/).length >= 40 && x.points.length >= 3 && x.proof.length > 0), `${path}: every section explains itself and names its proof`);
      ok(sections.every((x) => existsSync(`website/public/platform/art/${x.pic}.webp`)), `${path}: every picture exists`);
      ok(sections.every((x) => !art(x.pic, "").includes('width="0"')), `${path}: every picture has its size in ART_TEXT`);
    }
    // Owner, 2026-12-31: each page is written for its own kind of business, so no title, label,
    // sentence, point or picture description is shared with another business page.
    // The space after a full stop, where one sentence ends: "Sell. Count." splits into "Sell." and
    // "Count."; "2.5 kg" does not split (no space after the dot). https://regex101.com/?regex=(%3F%3C%3D%5C.)%5Cs%2B&testString=Sell.%20Count.%202.5%20kg
    const SENTENCE_END = /(?<=\.)\s+/;
    const bitsOf = (x: (typeof BUSINESS_SECTIONS)[number]["sections"][number]) => [
      `title: ${x.title}`, `name: ${x.name}`, `alt: ${x.alt}`, ...x.points.map((t) => `point: ${t}`),
      ...x.text.flatMap((t) => t.split(SENTENCE_END)).map((t) => `sentence: ${t}`)];
    const where = BUSINESS_SECTIONS
      .flatMap(({ path, sections }) => sections.flatMap((x) => bitsOf(x).map((b) => [b, path] as const)))
      .reduce((m, [b, path]) => m.set(b, (m.get(b) ?? new Set<string>()).add(path)), new Map<string, Set<string>>());
    const shared = [...where].filter(([, pages]) => pages.size > 1).map(([b]) => b);
    eq(shared, [], "no words shared between business pages");
    // Every business except plain shops shows its own kind of shop on the hero (the f- pictures are grocery scenes).
    // The hero picture's name in its preload link: '<link rel="preload" as="image" href="/platform/art/beauty-hero.webp"'
    // gives "beauty-hero"; an <img> tag does not match. https://regex101.com/?regex=%3Clink%20rel%3D%22preload%22%20as%3D%22image%22%20href%3D%22%5C%2Fplatform%5C%2Fart%5C%2F(%5Ba-z0-9-%5D%2B)%5C.webp%22&testString=%3Clink%20rel%3D%22preload%22%20as%3D%22image%22%20href%3D%22%2Fplatform%2Fart%2Fbeauty-hero.webp%22
    const HERO_PRELOAD = /<link rel="preload" as="image" href="\/platform\/art\/([a-z0-9-]+)\.webp"/;
    BUSINESS_PATHS.filter((p) => p !== "/retail-shops").forEach((path) => {
      const hero = HERO_PRELOAD.exec(businessPageHtml(path, P2, "https://denso.test", SITE) ?? "")?.[1] ?? "";
      ok(hero !== "" && !hero.startsWith("f-"), `${path}: a hero picture of its own kind of shop (${hero})`);
    });
    const lead = (p: string) => (businessPageHtml(p, P2, "https://denso.test", SITE) ?? "").replace(/<span class="nw">([^<]*)<\/span>/g, "$1");
    ok(lead("/retail-shops").includes("Stop guessing stock. Know what sold, what is left, and who owes you."), "shops: the owner's words");
    eq(businessPageHtml("/dukas", P2, "https://denso.test", SITE), null, "/dukas is no page of its own (the Worker sends it to /retail-shops)");
    ok(lead("/milk-bars").includes("Litres sold, milk left, cash, M-Pesa and debts, in one closing report."), "milk bar: the owner's words");
    ok(lead("/chemists").includes("does not warn you before a date"), "chemist: shelf life recorded, no expiry alerts promised");
    ok(lead("/restaurants").includes("From morning prep to closing") && lead("/restaurants").includes("Not yet. Orders are rung up at the counter"), "restaurant: its lead, and no table plan promised");
    eq(businessPageHtml("/salons", P2, "https://denso.test", SITE), null, "an unknown kind of business: no page");
  });

  runTest("Platform brand, WhatsApp numbers and contact details", () => {
    eq(brandName("Denso"), "Denso POS", "Denso alone becomes Denso POS");
    eq(brandName("Denso POS"), "Denso POS", "a name with POS is kept");
    eq(waNumber("0712 345 678"), "254712345678", "a local number");
    eq(waNumber("+254 712 345 678"), "254712345678", "an international number");
    eq(waNumber("712345678"), "254712345678", "nine digits");
    eq(waNumber(""), null, "no number");
    eq(whatsappHref(SITE, "hi"), null, "no number: no link");
    const page = platformPage({ title: "t", description: "d", path: "/", siteUrl: "https://denso.test", site: { ...SITE, whatsapp: "0712 345 678", phone: "0700 111 222", email: "help@denso.test", location: "Nairobi" }, plans: PLANS, body: "" });
    ok(page.includes("WhatsApp 0712 345 678") && page.includes('href="tel:+254700111222"') && page.includes("mailto:help@denso.test") && page.includes("Nairobi"), "the footer shows every contact detail");
    ok(page.includes('"telephone":"+254700111222"') && page.includes('"addressCountry":"KE"'), "the business's contact details are structured data");
    ok(page.includes('href="/contact"') && page.includes('href="/restaurants"'), "the header and footer link to the new pages");
    ok(page.includes('rel="preload" href="/fonts/inter-regular.woff"') && !page.includes("fonts.googleapis.com"), "the typeface comes from the site, no stylesheet from another server");
    ok(readFileSync("website/public/fonts/inter-regular.woff").subarray(0, 4).toString() === "wOFF", "the font file is there");
  });

  runTest("Platform contact and restaurant pages", () => {
    const empty = contactPageHtml(PLANS, "https://denso.test", SITE);
    ok(empty.includes('<link rel="canonical" href="https://denso.test/contact">') && empty.includes("being added"), "no details yet: says so, no empty list");
    const full = contactPageHtml(PLANS, "https://denso.test", { ...SITE, whatsapp: "0712 345 678", email: "help@denso.test" });
    ok(full.includes('class="c-list"') && full.includes("wa.me/254712345678") && !full.includes("being added"), "details set: listed");
    ok(full.includes("About Denso POS"), "an about section");
    const r = restaurantPageHtml(P2, "https://denso.test", SITE);
    ok(r.includes("<title>Restaurant POS System in Kenya - Denso POS</title>") && r.includes('<link rel="canonical" href="https://denso.test/restaurants">'), "restaurant title and canonical");
    ok(r.includes("Every plate sold takes") && r.includes("id=\"restaurant-recipes\""), "the restaurant page leads with recipes");
  });

  runTest("Platform plans page: the mock-up's cards, suggested plan, trial buttons", () => {
    const html = plansPageHtml(P2, "monthly", "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/plans">') && html.includes("Simple pricing."), "canonical and heading");
    eq(count(html, /class="plan[ "]/g), 4, "three subscription cards and the one-off plan");
    eq(count(html, /class="plan is-suggested/g), 1, "one suggested card");
    ok(html.includes(">Suggested<") && !html.includes("Most popular"), "the tag says Suggested, never Most popular");
    ok(html.includes("Start free trial") && html.includes("?plan=trial"), "while the trial is on, each card starts the trial");
    ok(html.includes("KSh 3,000.00") && html.includes("per month") && html.includes("Billed monthly"), "prices with 2 decimals");
    ok(html.includes("Till, online shop and books in one app, on one bill.") && !/cheaper than|vs\.? /i.test(html), "the value line, no named rivals or unbacked comparisons");
    const off = plansPageHtml({ ...P2, trial_enabled: false }, "monthly", "https://denso.test", SITE);
    ok(off.includes("Choose Pro") && off.includes("?plan=pro") && !off.includes("Start free trial"), "no trial: each card chooses its plan");
    ok(plansPageHtml(P2, "annual", "https://denso.test", SITE).includes("per year"), "yearly prices");
    const noApp = plansPageHtml({ ...P2, app_url: null, trial_enabled: false }, "monthly", "https://denso.test", SITE);
    ok(!noApp.includes("?plan=") && noApp.includes("Sign-up opens soon"), "no app address: no sign-up links");
    const odd = plansPageHtml({ ...PLANS, plans: [{ ...PLANS.plans[0], name: 'S<i>"x' }] }, "monthly", "https://denso.test", SITE);
    ok(!odd.includes("S<i>"), "plan names are escaped");
    ok(html.includes("<title>POS System Prices in Kenya from KSh 3,000.00 - Denso POS</title>"), "plans title has the search words and the brand");
    const rows = featureRows(P2);
    eq(rows.slice(0, 7).every((r) => r.cells.every((c) => c === true)), true, "the first 7 rows are ticked on every plan");
    eq(rows.find((r) => r.label === "Deliveries and riders")?.cells, [false, true, true], "deliveries from Pro");
  });

  runTest("Platform directory: never a 404, polite when empty, out of the sitemap when off", () => {
    const empty = directoryPageHtml(SITE, [], "https://denso.test", PLANS);
    ok(empty.includes("No shops are listed yet") && empty.includes("Try it Free for 14 Days"), "an empty directory says so and still leads to the trial");
    ok(!empty.includes('content="noindex"'), "an open but empty directory may be listed");
    const off = directoryPageHtml({ ...SITE, directory: false }, [], "https://denso.test", PLANS);
    ok(off.includes('content="noindex"') && off.includes("not open yet"), "a switched-off directory says so and is noindex");
    const full = directoryPageHtml(SITE, [{ name: 'Milk <Co>', url: "https://milk.denso.test", industry: "food_grocery", town: "Nairobi" }], "https://denso.test", PLANS);
    ok(full.includes("Milk &lt;Co&gt;") && full.includes('href="https://milk.denso.test"'), "shops are escaped and link to their own address");
    ok(directoryPageHtml({ ...SITE, name: "Denso" }, [], "https://denso.test", PLANS).includes("<title>Shops on Denso POS</title>"), "the directory says Denso POS, never Denso alone");
    eq(platformPaths(SITE), ["/", "/features", "/plans", "/download", "/help", "/online-shop", "/retail-shops", "/supermarkets", "/beauty-shops", "/hardware-shops", "/fashion-shops", "/electronics-shops", "/milk-bars", "/restaurants", "/chemists", "/contact", "/shops"], "sitemap lists the selling pages, the business pages, contact and shops; no legal pages");
    eq(platformPaths({ ...SITE, directory: false }), ["/", "/features", "/plans", "/download", "/help", "/online-shop", "/retail-shops", "/supermarkets", "/beauty-shops", "/hardware-shops", "/fashion-shops", "/electronics-shops", "/milk-bars", "/restaurants", "/chemists", "/contact"], "no /shops in the sitemap while the directory is off");
    const entries = platformSitemap(SITE);
    eq(entries.map((e) => e.path), platformPaths(SITE), "the sitemap entries are the sitemap's pages");
    ok(entries.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.lastmod ?? "")), "every sitemap page has a date");
  });

  runTest("Legal pages: shared frame, section list, absolute links", () => {
    for (const page of LEGAL_PAGES) {
      const html = buildLegalPage(page.slug, readFileSync(page.file, "utf8"), "/legal");
      ok(html.includes('class="toc"') && /href="#s1"/.test(html), `${page.slug} has a list of its sections`);
      ok(/<h2 id="s1">/.test(html), `${page.slug} sections have ids the list points to`);
      ok(/\.toc ol\{[^}]*list-style:none/.test(html), `${page.slug} section list is not numbered twice (headings carry their numbers)`);
      ok(html.includes(`href="${LEGAL_SITE}/plans"`), `${page.slug} links to the platform's plans, whatever address it is shown on`);
      ok(html.includes(`<link rel="canonical" href="${LEGAL_SITE}/${page.slug}">`), `${page.slug} canonical`);
      ok(html.includes('<meta name="robots" content="noindex">'), `${page.slug} is kept out of search results`);
      ok(html.includes('aria-label="Legal"') && html.includes(`/${page.slug}"`), `${page.slug} stays linked in the footer`);
    }
  });

  runTest("Share pictures: every public page has its own 1200 x 630 PNG under 300 KB", () => {
    for (const path of platformPaths(SITE)) {
      const pic = SHARE_PICTURES[path];
      ok(pic, `${path} has a share picture`);
      const html = platformPage({ title: "T", description: "D", path, siteUrl: "https://denso.test", site: SITE, plans: PLANS, body: "" });
      ok(html.includes(`<meta property="og:image" content="https://denso.test/${pic.file}">`), `${path}: og:image is its own picture`);
      ok(html.includes(`<meta property="og:image:alt" content="${pic.words}">`), `${path}: the picture's words are its alt text`);
      const file = `website/public/${pic.file}`;
      ok(existsSync(file), `${file} exists (node scripts/platform-share-images.mjs)`);
      const png = readFileSync(file);
      ok(png.subarray(1, 4).toString() === "PNG", `${file} is a PNG`);
      eq([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], `${file} is 1200 x 630`);
      ok(statSync(file).size < 300 * 1024, `${file} is under 300 KB, so WhatsApp shows it`);
    }
    ok(!/Start free|free trial|Try it free/i.test(readFileSync("scripts/platform-share-images.ts", "utf8")), "the pictures promise no trial, which can be switched off");
    const legal = platformPage({ title: "T", description: "D", path: "/terms", siteUrl: "https://denso.test", site: SITE, plans: PLANS, body: "" });
    ok(legal.includes('content="https://denso.test/og-image.png"'), "a page without its own picture keeps the logo picture");
  });

  runTest("Features page: one section per selling point, proven by code, no prices, built for search", () => {
    const html = featuresPageHtml(P2, "https://denso.test", SITE);
    ok(html.includes("<title>POS Features in Kenya: M-Pesa, Stock, Books, Offline - Denso POS</title>"), "title names what people search for");
    ok(/<meta name="description" content="[^"]{80,170}">/.test(html), "description between 80 and 170 characters");
    ok(html.includes('<link rel="canonical" href="https://denso.test/features">'), "canonical");
    ok(html.includes("Everything your shop needs.") && html.includes("Nothing confusing."), "the owner's heading");
    eq(count(html, /<h1[ >]/g), 1, "one h1");
    eq(FEATURES[0].id, "point-of-sale", "the till comes first");
    ok(FEATURES.every((f) => f.text.length === 2 && f.text.join(" ").split(/\s+/).length >= 60), "every feature explains itself in two paragraphs, at least 60 words");
    ok(!FEATURES.some((f) => /guesswork|your rules|keep themselves|bring customers back/i.test(f.title)), "no stock-phrase headings");
    eq(count(html, /<section class="f-sec"/g), FEATURES.length, "one section per feature");
    ok(FEATURES.every((f) => html.includes(`id="${f.id}"`) && html.includes(`href="#${f.id}"`)), "every section has an anchor and a jump link");
    ok(FEATURES.every((f) => f.proof.length > 0 && f.points.length >= 3 && html.includes(escapeHtml(f.title))), "every feature names its proof, has its facts and is shown");
    ok(FEATURES.every((f) => f.alt.length > 20 && existsSync(`website/public/platform/art/${f.pic}.webp`)), "every picture exists and is described");
    eq(new Set(FEATURES.map((f) => f.pic)).size, FEATURES.length, "no picture used twice");
    ok(!/class="card/.test(html), "no boxed cards");
    ok(!/KSh/.test(html), "no prices outside /plans");
    ok(html.includes("Try it Free for 14 Days") && html.includes('id="close"'), "ends with the trial");
    ok(!/WhatsApp summary|sent by itself|batch|bulk message/i.test(html), "no promise the app can't keep");
    const kra = FEATURES.find((f) => /KRA|iTax/.test(f.name + f.points.join(" ")));
    ok(kra && !/Ready for KRA/.test(kra.title) && kra.proof.includes("src/services/kra/kraService.ts"), "KRA: the monthly file as it is, proven by its code");
    ok(!!kra && kra.points.some((p) => /eTIMS/.test(p) && /add-on/.test(p)), "eTIMS shown as the add-on it is (owner, 2026-12-31)");
    ok(!/Coming soon/.test(html), "no coming-soon list (owner, 2026-12-31)");
    ok(html.includes("body{background:#fbf8f0}"), "the same cream as the business pages");
    ok(html.includes('"@type":"FAQPage"') && QUESTIONS.every((q) => html.includes(escapeHtml(q.q))), "questions shown and in structured data");
    ok(html.includes('"@type":"BreadcrumbList"') && html.includes('"featureList"'), "breadcrumb and feature list structured data");
    ok(BUSINESS_PAGES.every((b) => html.includes(`href="${b.path}"`)), "links to every kind of business");
    ok(html.includes('src="/platform/art/f-hero.webp"') && /f-hero\.webp"[^>]*fetchpriority="high"/.test(html) && count(html, /loading="lazy"/g) >= FEATURES.length, "hero loads first, the rest lazily");
    const off = featuresPageHtml({ ...P2, trial_enabled: false }, "https://denso.test", SITE);
    ok(off.includes("Choose a plan") && !off.includes("Try it Free") && !off.includes("No card"), "trial off: Choose a plan");
  });

  runTest("Download page: newest files from the release list, never a broken button", () => {
    const R = "https://github.com/KIMGITO/denso-release/releases/download/v1.35.0/";
    const manifest = {
      version: "1.35.0", android: { url: `${R}Denso-1.35.0-android.apk` },
      platforms: { "windows-x86_64-msi": { url: `${R}Denso-1.35.0-windows-x64-setup.msi` }, "linux-x86_64-deb": { url: `${R}Denso-1.35.0-linux-amd64.deb` } },
    };
    const d = downloadsFrom(manifest);
    eq(d, { android: `${R}Denso-1.35.0-android.apk`, windows: `${R}Denso-1.35.0-windows-x64-setup.msi`, linux: `${R}Denso-1.35.0-linux-amd64.deb`, version: "1.35.0" }, "the three files and the version");
    const none = { android: null, windows: null, linux: null, version: null };
    eq(downloadsFrom(null), none, "no release list");
    eq(downloadsFrom({}), none, "an empty release list");
    eq(downloadsFrom({ ...manifest, android: { url: "https://evil.test/x.apk" } }).android, null, "only files from the release repository");
    eq(downloadsFrom({ version: "<b>", android: 5 }), none, "wrong shapes give nothing");

    const html = downloadPageHtml(P2, "https://denso.test", SITE, d);
    ok(html.includes("<title>Download Denso POS for Android, Windows and Web</title>"), "title");
    ok(html.includes('<link rel="canonical" href="https://denso.test/download">'), "canonical");
    ok(html.includes("Start in 5 minutes.") && html.includes("Get the app") && html.includes("Add your first 10 products") && html.includes("Sell your first item"), "the three steps");
    ok([d.android, d.windows, d.linux].every((u) => html.includes(`href="${u}"`)), "a button for each file");
    ok(html.includes('href="https://app.denso.co.ke"') && html.includes("Version 1.35.0"), "the browser button and the version");
    ok(!/KSh/.test(html) && !/WhatsApp summary/i.test(html), "no prices, no promise the app can't keep");
    const bare = downloadPageHtml(P2, "https://denso.test", SITE, none);
    ok(!/\.apk|\.msi|\.deb/.test(bare) && bare.includes('href="https://app.denso.co.ke"') && !bare.includes("Version"), "no release list: only the browser button");
    const off = downloadPageHtml({ ...P2, trial_enabled: false }, "https://denso.test", SITE, d);
    ok(off.includes("Choose a plan") && !off.includes("Try it Free"), "trial off: Choose a plan");
    ok(!/free account|for free/i.test(off), "trial off: no free account promised");
  });

  runTest("Platform IndexNow key file: served only at its own address", () => {
    const site = { ...SITE, indexnowKey: "0123456789abcdef0123456789abcdef" };
    eq(platformKeyFile(site, "/0123456789abcdef0123456789abcdef.txt"), "0123456789abcdef0123456789abcdef", "the key proves the site's owner sent the pages");
    eq(platformKeyFile(site, "/other.txt"), null, "any other .txt is not the key");
    eq(platformKeyFile({ ...SITE }, "/undefined.txt"), null, "no key set: nothing is served");
    eq(platformKeyFile(null, "/x.txt"), null, "no platform settings: nothing is served");
  });

  runTest("Platform pages: the free days are the ones set, and no trial words without a trial (owner, 2026-12-31)", () => {
    const all = (plans: PublicPlans) => [homePageHtml(plans, "https://denso.test", SITE), plansPageHtml(plans, "monthly", "https://denso.test", SITE),
      helpPageHtml(plans, "https://denso.test", SITE), onlineShopPageHtml(plans, "https://denso.test", SITE), contactPageHtml(plans, "https://denso.test", SITE),
      featuresPageHtml(plans, "https://denso.test", SITE), downloadPageHtml(plans, "https://denso.test", SITE, { android: null, windows: null, linux: null, version: null }),
      ...BUSINESS_PATHS.map((p) => businessPageHtml(p, plans, "https://denso.test", SITE) ?? "")];
    for (const html of all({ ...P2, trial_days: 4 })) ok(html.includes("Try it Free for 4 Days") && !/14 Days|for 14 days/i.test(html), "4 days set: every page says 4");
    for (const html of all({ ...P2, trial_days: 7 })) ok(html.includes("Try it Free for 7 Days") && !/14 Days/i.test(html), "7 days set: every page says 7");
    for (const html of all({ ...P2, trial_days: 1 })) ok(html.includes("Try it Free for 1 Day<") || html.includes("Try it Free for 1 Day "), "1 day: no plural");
    for (const off of [{ ...P2, trial_days: 0 }, { ...P2, trial_enabled: false }]) {
      for (const html of all(off)) ok(!/Try it Free|Try it free|Try free|free trial|No card/i.test(html), "no trial: no trial words anywhere");
    }
  });

  runTest("Platform pages: no long dashes, colour pictures instead of circled icons, the dark green footer", () => {
    const site = { ...SITE, whatsapp: "0712 345 678", phone: "0700 111 222", email: "help@denso.test", location: "Nairobi" };
    const pages: [string, string][] = [
      ["/", homePageHtml(P2, "https://denso.test", site)], ["/plans", plansPageHtml(P2, "monthly", "https://denso.test", site)],
      ["/help", helpPageHtml(P2, "https://denso.test", site)], ["/online-shop", onlineShopPageHtml(P2, "https://denso.test", site)],
      ["/contact", contactPageHtml(P2, "https://denso.test", site)], ["/features", featuresPageHtml(P2, "https://denso.test", site)], ["/download", downloadPageHtml(P2, "https://denso.test", site, { android: null, windows: null, linux: null, version: null })], ["/shops", directoryPageHtml(site, [], "https://denso.test", P2)],
      ...BUSINESS_PATHS.map((p): [string, string] => [p, businessPageHtml(p, P2, "https://denso.test", site) ?? ""]),
      ...LEGAL_PAGES.map((p): [string, string] => [`/${p.slug}`, buildLegalPage(p.slug, readFileSync(p.file === "LICENSE" ? "LICENSE" : p.file, "utf8"))]),
    ];
    for (const [path, html] of pages) {
      const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "");
      ok(!text.includes("\u2014") && !text.includes("\u2013"), `${path}: no long dashes`);
      ok(!/-ic\d\.webp|faq-bubble|os-(pay|match|stock|offline)\.webp/.test(html), `${path}: no circled pictures from the mock-ups`);
      ok(html.includes('<footer class="foot">') && html.includes('class="foot-in"') && html.includes('aria-label="Legal"'), `${path}: the dark green footer with its columns`);
      ok(!html.includes("00b7") && !/[\u00b7\u2022]/.test(text.replace(/<[^>]+>/g, "")), `${path}: no dot separators (owner, 2026-12-31)`);
    }
    ok(pages[2][1].includes('class="sp qi"') && !pages[2][1].includes("border-radius:11px;box-shadow"), "questions: colour pictures, no cards");
  });
}
