// The platform's public pages (docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md):
// shared layout, trial link, home, plans, directory, sitemap.
import { platformPage, trialHref, trialLabel } from "../../website/worker/platformLayout";
import type { PublicPlans } from "../../website/worker/platformLayout";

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

export function runPlatformPagesTests(runTest: Run) {
  runTest("Platform layout: trial button, escaping, canonical", () => {
    const html = platformPage({ title: "T", description: "D", path: "/plans", siteUrl: "https://denso.test", site: SITE, plans: PLANS, body: "<p>x</p>" });
    ok(html.includes('<link rel="canonical" href="https://denso.test/plans">'), "canonical is the page's own address");
    ok(html.includes("Start free trial") && html.includes("https://app.denso.co.ke/?plan=trial"), "the header leads to the free trial");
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
}
