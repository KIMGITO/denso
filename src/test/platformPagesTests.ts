// The platform's public pages (docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md):
// shared layout, trial link, home, plans, directory, sitemap.
import { platformPage, trialHref, trialLabel } from "../../website/worker/platformLayout";
import type { PublicPlans } from "../../website/worker/platformLayout";
import { homePageHtml } from "../../website/worker/homePage";
import { plansPageHtml } from "../../website/worker/plansPage";
import { featureRows } from "../../website/worker/planCards";
import { cheapestPlan, platformKeyFile, platformPaths, suggestedPlan } from "../../website/worker/platformLayout";
import { directoryPageHtml } from "../../website/worker/directoryPage";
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
  platform_name: "Denso", app_url: "https://app.denso.co.ke", trial_enabled: true, trial_days: 14, vat_percent: 0,
  terms_url: null, contact_text: "Call 0700 000 000", modules: [],
  plans: [
    { code: "starter", name: "Starter", kind: "subscription", description: "One shop", monthly_price: 3000, annual_price: 30000, one_time_price: null, setup_fee: null, max_branches: 1, max_staff: 3, storage_mb: 100, ai_daily_cap: 0, addons_allowed: false, show_powered_by: true, modules: [] },
    { code: "pro", name: "Pro", kind: "subscription", description: "Growing", monthly_price: 6000, annual_price: 60000, one_time_price: null, setup_fee: null, max_branches: 3, max_staff: 10, storage_mb: 500, ai_daily_cap: 20, addons_allowed: true, show_powered_by: true, modules: [] },
    { code: "pro_plus", name: "Pro Plus", kind: "subscription", description: "Chains", monthly_price: 12000, annual_price: 120000, one_time_price: null, setup_fee: null, max_branches: 10, max_staff: 40, storage_mb: 2000, ai_daily_cap: 100, addons_allowed: true, show_powered_by: false, modules: ["own_domain"] },
  ],
};
export const SITE = { name: "Denso", domain: "denso.co.ke", appUrl: "https://app.denso.co.ke", googleVerification: null, bingVerification: null, directory: true };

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

  runTest("Platform home page: price, store first, a day with Denso, questions", () => {
    const html = homePageHtml(P2, "https://denso.test", SITE);
    ok(html.includes('<link rel="canonical" href="https://denso.test/">'), "home canonical");
    ok(html.includes("Plans from KSh 3,000.00 a month"), "the cheapest plan's price, from the data");
    const order = ["Try it free for 14 days", "Your shop, open online", "A day with Denso", 'id="plans"', "Questions owners ask"].map((t) => html.indexOf(t));
    ok(order.every((v, i) => v > -1 && (i === 0 || v > order[i - 1])), `sections in order: ${order.join(",")}`);
    ok(html.includes("Mama Ciku&#39;s Kitchen") || html.includes("Mama Ciku's Kitchen"), "the receipt is a restaurant");
    ok(html.includes("Zimmerman, Nairobi") && html.includes("KSh 970.00") && !html.includes("Points earned"), "in Zimmerman, total from its lines, no points");
    ok(html.includes("/platform/store-desktop.webp") && html.includes("wanjiru.denso.co.ke"), "the store picture with the platform's address");
    ok(html.includes("Included in Pro Plus") && html.includes("Any other plan can add it for KSh 1,000.00 a month"), "what the website costs, from the data");
    const noAddon = homePageHtml({ ...P2, modules: P2.modules.map((m) => (m.key === "online_store" ? { ...m, addon_monthly_price: null } : m)) }, "https://denso.test", SITE);
    ok(!noAddon.includes("Any other plan can add it"), "no add-on price: no add-on sentence");
    const noDomain = homePageHtml(P2, "https://denso.test", { ...SITE, domain: null });
    const site = noDomain.slice(noDomain.indexOf("Your shop, open online"), noDomain.indexOf("A day with"));
    ok(!site.includes("wanjiru.") && !site.includes("null"), "no platform domain: no made-up address");
    eq(count(html, /<dt>/g), 6, "six parts of the day");
    eq(count(html, /<details/g), 7, "seven questions");
    ok(html.includes('"@type":"FAQPage"') && count(html, /"@type":"Question"/g) === 7, "the questions are also structured data");
    ok(html.includes("7 days") && html.includes("30 more days"), "late payment days come from the settings");
    eq(count(html, /class="plan[ "]/g), 3, "three compact plan cards");
    ok(!html.includes('class="plan-once"') && !html.includes('class="ticks"'), "no one-off plan or ticked lists on the home page");
    ok(!html.includes('class="card'), "no old card classes");
    const none = homePageHtml({ ...P2, trial_enabled: false, app_url: null }, "https://denso.test", SITE);
    ok(!none.includes("Try it free") && !none.includes("?plan="), "no trial and no app address: no trial button and no broken link");
    ok(none.includes("Choose a plan"), "the button says Choose a plan");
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
    eq(platformPaths(SITE), ["/", "/plans", "/shops", "/terms", "/privacy", "/license"], "sitemap lists plans, shops and the legal pages");
    eq(platformPaths({ ...SITE, directory: false }), ["/", "/plans", "/terms", "/privacy", "/license"], "no /shops in the sitemap while the directory is off");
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
