// The platform's public pages (docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md):
// shared layout, trial link, home, plans, directory, sitemap.
import { platformPage, trialHref, trialLabel } from "../../website/worker/platformLayout";
import type { PublicPlans } from "../../website/worker/platformLayout";
import { homePageHtml } from "../../website/worker/homePage";
import { plansPageHtml } from "../../website/worker/plansPage";
import { featureRows } from "../../website/worker/planCards";
import { businessPageHtml, BUSINESS_PATHS } from "../../website/worker/businessPages";
import { cheapestPlan, platformKeyFile, platformPaths, suggestedPlan } from "../../website/worker/platformLayout";
import { directoryPageHtml } from "../../website/worker/directoryPage";
import { restaurantPageHtml } from "../../website/worker/restaurantPage";
import { contactPageHtml } from "../../website/worker/contactPage";
import { brandName, waNumber, whatsappHref } from "../../website/worker/platformLayout";
import { buildLegalPage, LEGAL_PAGES, LEGAL_SITE } from "../../website/src/legalPages";
import { readFileSync } from "node:fs";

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
    ok(html.includes("Try it free for 14 days") && html.includes("https://app.denso.co.ke/?plan=trial"), "the header leads to the free trial");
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

  runTest("Platform home page: Denso POS, search words, the mock-up sections in order, invitation", () => {
    const html = homePageHtml(P2, "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/">'), "home canonical");
    ok(html.includes("<title>Denso POS: M-Pesa &amp; eTIMS Till for Kenyan Shops</title>"), "the title has POS, M-Pesa and eTIMS");
    ok(html.includes("From KSh 3,000.00 a month. Try it free for 14 days."), "the description has the price and trial");
    ok(html.includes('class="brand"') && html.includes("Denso POS</a>") && html.includes('src="/logo.png"'), "the header says Denso POS with the platform's own logo");
    ok(html.includes("Plans from KSh 3,000.00 a month"), "the cheapest plan's price, from the data");
    const order = ["At closing time, you know exactly what you sold", "Today's till", 'class="types"', "A day in your restaurant", "Your shop, open online. Even after you close.", 'id="plans"', "Questions? Answered.", "Close today knowing your numbers."].map((t) => html.indexOf(t));
    ok(order.every((v, i) => v > -1 && (i === 0 || v > order[i - 1])), `sections in order: ${order.join(",")}`);
    ok(html.includes(">Example<") && html.includes("KSh 18,450.00") && html.includes("28 sales"), "the till is a labelled example whose ways of paying add up");
    ok(html.includes("KSh 6,200.00") && html.includes("KSh 10,800.00") && html.includes("KSh 1,450.00"), "money with 2 decimals");
    for (const path of ["/dukas", "/milk-bars", "/restaurants", "/chemists"]) ok(html.includes(`href="${path}"`), `the home page links to ${path}`);
    eq(count(html, /<li><span class="day-ic">/g), 4, "four moments of the day");
    ok(count(html, /src="\/platform\/art\/[a-z-]+\.webp"/g) >= 10, "the pictures cut from the mock-ups");
    ok(!html.includes("Most popular") && !html.includes("No card needed") && !html.includes("thousands"), "no claims the app cannot back");
    ok(!/near expiry/i.test(html), "no expiry alerts");
    ok(!html.includes("Test 1"), "no Test 1 on the page");
    ok(!/double-entry/i.test(html), "no accounting words");
    ok(!html.includes("Pro and up"), "no plan claims that disagree with add-ons on any plan");
    const noDomain = homePageHtml(P2, "https://denso.test", { ...SITE, domain: null });
    const site = noDomain.slice(noDomain.indexOf("Your shop, open online"), noDomain.indexOf('id="plans"'));
    ok(!site.includes("yourshop.") && !site.includes("null"), "no platform domain: no made-up address");
    eq(count(html.slice(html.indexOf('class="qs"')), /<li><span class="chip-ic">/g), 7, "seven questions");
    ok(html.includes("monthly KRA file") && !html.includes("adds no VAT"), "the KRA answer matches the app");
    ok(html.includes('"@type":"FAQPage"') && count(html, /"@type":"Question"/g) === 7, "the questions are also structured data");
    ok(html.includes("7 days") && html.includes("30 more days"), "late payment days come from the settings");
    eq(count(html, /class="plan[ "]/g), 3, "three plan cards, no one-off plan");
    ok(!html.includes('class="plan-once"'), "no one-off plan on the home page");
    ok(!html.includes("wa.me") && html.includes("Start free trial"), "no WhatsApp number: no WhatsApp buttons, the invitation still has the trial");
    const wa = homePageHtml(P2, "https://denso.test", { ...SITE, whatsapp: "0712 345 678" });
    ok(wa.includes("https://wa.me/254712345678?text=") && count(wa, /Ask us on WhatsApp/g) === 2, "a WhatsApp number: in the questions and the invitation");
    const none = homePageHtml({ ...P2, trial_enabled: false, app_url: null }, "https://denso.test", SITE);
    ok(!none.includes("Try it free") && !none.includes("?plan=") && !none.includes("Start free trial") && !none.includes("Nothing to pay during the trial"), "no trial and no app address: no trial button, no trial promise, no broken link");
    ok(none.includes("Choose a plan"), "the button says Choose a plan");
  });

  runTest("Platform business pages: dukas, milk bars, chemists say what the app does and does not do", () => {
    for (const path of BUSINESS_PATHS) {
      const html = businessPageHtml(path, P2, "https://denso.test", SITE) ?? "";
      ok(html.includes(`<link rel="canonical" href="https://denso.test${path}">`) && html.includes("System in Kenya - Denso POS</title>"), `${path}: title and canonical`);
      ok(html.includes('class="top light"') && html.includes("without the guessing.") && count(html, /<li><span class="day-ic">/g) === 4, `${path}: light header, headline, four moments`);
      ok(html.includes("Plans start at KSh 3,000.00 a month") && html.includes("monthly KRA file"), `${path}: price and KRA from the data`);
    }
    eq(businessPageHtml("/salons", P2, "https://denso.test", SITE), null, "an unknown kind of business: no page");
    const chem = businessPageHtml("/chemists", P2, "https://denso.test", SITE) ?? "";
    ok(chem.includes("shelf life in days") && chem.includes("does not warn you before stock expires"), "chemists: shelf life is recorded, expiry alerts are said not to exist");
    const milk = businessPageHtml("/milk-bars", P2, "https://denso.test", SITE) ?? "";
    ok(milk.includes("litres and millilitres") && milk.includes("one decimal") && milk.includes("farmer is owed"), "milk bars: litres, one decimal, no farmer payouts");
    const duka = businessPageHtml("/dukas", P2, "https://denso.test", SITE) ?? "";
    ok(duka.includes("barcode") && duka.includes("credit"), "dukas: barcodes and credit");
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
    ok(page.includes('rel="preload" href="/fonts/schibsted-grotesk-latin.woff2"') && !page.includes("fonts.googleapis.com"), "the typeface comes from the site, no stylesheet from another server");
    ok(readFileSync("website/public/fonts/schibsted-grotesk-latin.woff2").subarray(0, 4).toString() === "wOF2", "the font file is there");
  });

  runTest("Platform contact and restaurant pages", () => {
    const empty = contactPageHtml(PLANS, "https://denso.test", SITE);
    ok(empty.includes('<link rel="canonical" href="https://denso.test/contact">') && empty.includes("being added"), "no details yet: says so, no empty list");
    const full = contactPageHtml(PLANS, "https://denso.test", { ...SITE, whatsapp: "0712 345 678", email: "help@denso.test" });
    ok(full.includes('class="c-list"') && full.includes("wa.me/254712345678") && !full.includes("being added"), "details set: listed");
    ok(full.includes("About Denso POS"), "an about section");
    const r = restaurantPageHtml(P2, "https://denso.test", SITE);
    ok(r.includes("<title>Restaurant POS System in Kenya - Denso POS</title>") && r.includes('<link rel="canonical" href="https://denso.test/restaurants">'), "restaurant title and canonical");
    ok(r.includes("A day in your restaurant, without the guessing.") && r.includes("no table numbers") && r.includes("several orders can be held"), "says plainly what it does and does not do");
    ok(r.includes("Included in Pro and up.") && r.includes("Included in Pro Plus and up."), "plan names come from the data");
    ok(r.includes("Plans start at KSh 3,000.00 a month"), "price from the data");
  });

  runTest("Platform plans page: cards, suggested plan, add-ons, staircase table", () => {
    const html = plansPageHtml(P2, "monthly", "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/plans">'), "plans canonical is /plans");
    eq(count(html, /class="plan[ "]/g), 4, "three subscription cards and the one-off plan");
    eq(count(html, /class="plan is-suggested/g), 1, "one suggested card");
    const at = html.indexOf('class="plan is-suggested');
    const sug = html.slice(at, html.indexOf("</article>", at));
    ok(sug.includes("Choose Pro") && !sug.includes("Choose Pro Plus"), "the suggested card is Pro, with its button");
    eq(count(html, /class="tag"/g), 1, "one Suggested tag");
    ok(html.includes(">Suggested<"), "the tag says Suggested");
    ok(html.indexOf('class="plan-once"') > html.lastIndexOf("Choose Pro Plus"), "the one-off plan comes straight after the grid");
    ok(html.indexOf('class="plan-once"') < html.indexOf("Add one part"), "and before the add-ons");
    ok(html.includes("Add one part to any plan"), "add-ons are for any plan");
    ok(!html.includes("Pro and up") && !/only on Pro/i.test(html) && !html.includes("Single parts of the app can be added"), "no Pro-only add-on claims");
    eq(count(html, /class="addon"/g), 2, "an add-on without a price has no card");
    const store = html.slice(html.indexOf('class="addon"'), html.indexOf("</li>", html.indexOf('class="addon"')));
    ok(store.includes("Online store") && store.includes("Included in Pro Plus"), "the add-on says which plan includes it");
    const rows = featureRows(P2);
    const labels = rows.map((r) => r.label);
    eq(labels.slice(0, 7).every((_, i) => rows[i].cells.every((c) => c === true)), true, "the first 7 rows are ticked on every plan");
    ok(labels.indexOf("Deliveries and riders") > 6 && labels.indexOf("Deliveries and riders") < labels.indexOf("Online store"), "Pro's additions before Pro Plus's");
    eq(rows.find((r) => r.label === "Deliveries and riders")?.cells, [false, true, true], "deliveries from Pro");
    const own = labels.indexOf("Own branch name");
    eq(rows[own].cells, [false, false, false], "a module no plan includes is crosses everywhere");
    const kra = { ...P2, modules: [...P2.modules, MOD("kra_auto", "KRA eTIMS automatic", 500)] };
    eq(featureRows(kra).find((r) => r.label === "KRA eTIMS automatic")?.cells, ["Add-on", "Add-on", "Add-on"], "a priced add-on in no plan says Add-on, not crosses");
    const kraPage = plansPageHtml(kra, "monthly", "https://denso.test", SITE);
    ok(kraPage.includes("<title>POS System Prices in Kenya from KSh 3,000.00 - Denso POS</title>"), "plans title has the search words and the brand");
    ok(kraPage.includes("KRA and eTIMS") && kraPage.includes("monthly KRA file") && kraPage.includes("through DigiTax"), "the KRA position is stated");
    ok(!plansPageHtml(P2, "monthly", "https://denso.test", SITE).includes("DigiTax"), "no KRA add-on sold: no add-on sentence");
    ok(!kraPage.includes("once you connect eTIMS"), "no old eTIMS wording");
    const askPlans = { ...P2, plans: P2.plans.map((p) => (p.code === "lifetime" ? { ...p, one_time_price: null } : p)) };
    const ask = plansPageHtml(askPlans, "monthly", "https://denso.test", { ...SITE, whatsapp: "0712345678" });
    ok(ask.includes("Ask us on WhatsApp") && ask.includes("wa.me/254712345678"), "an Ask us price leads to WhatsApp");
    ok(!plansPageHtml(askPlans, "monthly", "https://denso.test", SITE).includes("Ask us on WhatsApp"), "no WhatsApp number: the sign-up button stays");
    ok(own > labels.indexOf("Online store") && own < labels.indexOf("Branches"), "and is the last module row, before the limits");
    ok(labels.indexOf("Branches") > labels.indexOf("Online store"), "limits after the modules");
    ok(html.includes('class="yes"') && html.includes('class="no"') && html.includes(">Included<") && html.includes(">Not included<"), "ticks and crosses with words for screen readers");
    ok(html.includes("keeps working for 7 days, then is read-only for 30 more days"), "late payment days come from the settings");
    const none = plansPageHtml({ ...P2, plans: P2.plans.map((p) => ({ ...p, suggested: false })) }, "monthly", "https://denso.test", SITE);
    ok(!none.includes('class="plan is-suggested') && !none.includes('class="tag"'), "no suggested plan: no marked card");
    eq(count(none, /class="btn ghost"/g), 3, "every subscription button is outlined");
    ok(none.includes('class="tag tag-once"') && none.includes("Or pay once"), "the one-off plan is marked as a plan to choose");
    const noOnce = plansPageHtml({ ...P2, plans: P2.plans.filter((p) => p.kind !== "perpetual") }, "monthly", "https://denso.test", SITE);
    ok(!noOnce.includes('class="plan-once"'), "no one-off plan: no empty block");
    const old = plansPageHtml(PLANS, "monthly", "https://denso.test", SITE);
    ok(!old.includes('class="plan is-suggested') && old.includes("Choose Starter"), "data cached before 20261231017 still renders");
    const yearly = plansPageHtml(P2, "annual", "https://denso.test", SITE);
    ok(yearly.includes("a year") && yearly.includes("cycle=annual"), "yearly prices and the switch");
    const noApp = plansPageHtml({ ...P2, app_url: null }, "monthly", "https://denso.test", SITE);
    ok(!noApp.includes("?plan=") && noApp.includes("Sign-up opens soon"), "no app address: no sign-up links");
    const odd = plansPageHtml({ ...PLANS, plans: [{ ...PLANS.plans[0], name: 'S<i>"x' }] }, "monthly", "https://denso.test", SITE);
    ok(!odd.includes("S<i>"), "plan names are escaped");
  });

  runTest("Platform directory: never a 404, polite when empty, out of the sitemap when off", () => {
    const empty = directoryPageHtml(SITE, [], "https://denso.test", PLANS);
    ok(empty.includes("No shops are listed yet") && empty.includes("Try it free for 14 days"), "an empty directory says so and still leads to the trial");
    ok(!empty.includes('content="noindex"'), "an open but empty directory may be listed");
    const off = directoryPageHtml({ ...SITE, directory: false }, [], "https://denso.test", PLANS);
    ok(off.includes('content="noindex"') && off.includes("not open yet"), "a switched-off directory says so and is noindex");
    const full = directoryPageHtml(SITE, [{ name: 'Milk <Co>', url: "https://milk.denso.test", industry: "food_grocery", town: "Nairobi" }], "https://denso.test", PLANS);
    ok(full.includes("Milk &lt;Co&gt;") && full.includes('href="https://milk.denso.test"'), "shops are escaped and link to their own address");
    ok(directoryPageHtml({ ...SITE, name: "Denso" }, [], "https://denso.test", PLANS).includes("<title>Shops on Denso POS</title>"), "the directory says Denso POS, never Denso alone");
    eq(platformPaths(SITE), ["/", "/plans", "/dukas", "/milk-bars", "/restaurants", "/chemists", "/contact", "/shops", "/terms", "/privacy", "/license"], "sitemap lists plans, the business pages, contact, shops and the legal pages");
    eq(platformPaths({ ...SITE, directory: false }), ["/", "/plans", "/dukas", "/milk-bars", "/restaurants", "/chemists", "/contact", "/terms", "/privacy", "/license"], "no /shops in the sitemap while the directory is off");
  });

  runTest("Legal pages: shared frame, section list, absolute links", () => {
    for (const page of LEGAL_PAGES) {
      const html = buildLegalPage(page.slug, readFileSync(page.file, "utf8"), "/legal");
      ok(html.includes('class="toc"') && /href="#s1"/.test(html), `${page.slug} has a list of its sections`);
      ok(/<h2 id="s1">/.test(html), `${page.slug} sections have ids the list points to`);
      ok(/\.toc ol\{[^}]*list-style:none/.test(html), `${page.slug} section list is not numbered twice (headings carry their numbers)`);
      ok(html.includes(`href="${LEGAL_SITE}/plans"`), `${page.slug} links to the platform's plans, whatever address it is shown on`);
      ok(html.includes(`<link rel="canonical" href="${LEGAL_SITE}/${page.slug}">`), `${page.slug} canonical`);
    }
  });

  runTest("Platform IndexNow key file: served only at its own address", () => {
    const site = { ...SITE, indexnowKey: "0123456789abcdef0123456789abcdef" };
    eq(platformKeyFile(site, "/0123456789abcdef0123456789abcdef.txt"), "0123456789abcdef0123456789abcdef", "the key proves the site's owner sent the pages");
    eq(platformKeyFile(site, "/other.txt"), null, "any other .txt is not the key");
    eq(platformKeyFile({ ...SITE }, "/undefined.txt"), null, "no key set: nothing is served");
    eq(platformKeyFile(null, "/x.txt"), null, "no platform settings: nothing is served");
  });
}
