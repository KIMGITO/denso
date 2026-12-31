// The shared frame of the platform's public pages (denso.co.ke): header with the trial button and
// the "For business" list, footer with the legal links, one light stylesheet in the owner's green
// and cream (mock-ups of 2026-12-30), and the platform's head extras. Server-built HTML, no scripts.
// Every page leads to the free trial; when the trial is off the button says "Choose a plan" and goes
// to /plans (spec 2026-12-05).
import { escapeHtml, SitemapEntry } from '../src/render';
import { icon } from './platformArt';

export interface PublicPlan {
  code: string;
  name: string;
  kind: 'subscription' | 'perpetual' | string;
  description: string | null;
  monthly_price: number | null;
  annual_price: number | null;
  one_time_price: number | null;
  setup_fee: number | null;
  max_branches: number;
  max_staff: number;
  storage_mb: number;
  ai_daily_cap: number;
  addons_allowed: boolean;
  show_powered_by: boolean;
  /** The plan the pages mark "Suggested" (20261231017); missing in data cached before it. */
  suggested?: boolean;
  modules: string[];
}

export interface PublicModule {
  key: string;
  name: string;
  tier: string;
  addable: boolean;
  addon_monthly_price: number | null;
  addon_annual_price: number | null;
}

export interface PublicPlans {
  platform_name: string | null;
  app_url: string | null;
  trial_enabled: boolean;
  trial_days: number;
  /** Days a late company keeps working, then days it stays read-only (20261231017). */
  grace_days?: number;
  read_only_days?: number;
  vat_percent: number;
  terms_url: string | null;
  contact_text: string | null;
  plans: PublicPlan[];
  modules: PublicModule[];
}

export type Cycle = 'monthly' | 'annual';

/** The sign-up address for a plan, or null when the app's address isn't set yet. */
export function signupLink(appUrl: string | null, plan: string, cycle: Cycle): string | null {
  if (!appUrl || !/^https:\/\//.test(appUrl)) return null;
  const u = new URL(appUrl);
  u.searchParams.set('plan', plan);
  if (plan !== 'trial') u.searchParams.set('cycle', cycle);
  return u.toString();
}

/** get_platform_site (20261226001): the platform's own public settings. */
export interface PlatformSite {
  name: string;
  domain: string | null;
  appUrl: string | null;
  googleVerification: string | null;
  bingVerification: string | null;
  directory: boolean;
  /** IndexNow's proof of ownership, served at /<key>.txt (20261231002). */
  indexnowKey?: string;
  /** Public contact details, set in the Console (20261231073); missing in data cached before it. */
  whatsapp?: string | null;
  phone?: string | null;
  email?: string | null;
  location?: string | null;
}

/**
 * The name the public pages use: "Denso POS", never "Denso POS" alone, which search engines mix up
 * with the car-parts maker (website review 2026-12-29). A name that already says POS is kept.
 */
export function brandName(name: string): string {
  return /\bPOS\b/i.test(name) ? name : `${name} POS`;
}

/** A Kenyan number in the form WhatsApp links need: 0712 345 678 or +254 712... becomes 254712345678. */
export function waNumber(phone: string | null | undefined): string | null {
  const d = (phone ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('254')) return d;
  if (d.startsWith('0')) return `254${d.slice(1)}`;
  return d.length === 9 ? `254${d}` : d;
}

/** A WhatsApp chat link with an opening message, or null when no number is set. */
export function whatsappHref(site: PlatformSite | null, text: string): string | null {
  const n = waNumber(site?.whatsapp);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}

/** A phone number as a tel: link (+254...). */
export function telHref(phone: string): string {
  return `tel:+${waNumber(phone)}`;
}

/** JSON-LD sits inside a script tag, so "<" must not be able to close it. */
const ldJson = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/** The platform's head extras: search verification codes and who the platform is. */
export function platformHead(site: PlatformSite | null, siteUrl: string, name: string, description: string, featureList?: string[]): string {
  return [
    site?.googleVerification && `<meta name="google-site-verification" content="${escapeHtml(site.googleVerification)}">`,
    site?.bingVerification && `<meta name="msvalidate.01" content="${escapeHtml(site.bingVerification)}">`,
    `<meta property="og:site_name" content="${escapeHtml(name)}">`,
    ldJson({
      '@context': 'https://schema.org', '@type': 'Organization', name, url: `${siteUrl}/`, logo: `${siteUrl}/favicon.png`,
      ...(site?.email ? { email: site.email } : {}),
      ...(site?.phone || site?.whatsapp ? { telephone: `+${waNumber(site.phone || site.whatsapp)}` } : {}),
      ...(site?.location ? { address: { '@type': 'PostalAddress', addressLocality: site.location, addressCountry: 'KE' } } : {}),
    }),
    ldJson({ '@context': 'https://schema.org', '@type': 'WebSite', name, url: `${siteUrl}/` }),
    ldJson({
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name, description,
      applicationCategory: 'BusinessApplication', operatingSystem: 'Android, Windows, Linux, Web',
      areaServed: 'KE', ...(featureList?.length ? { featureList } : {}),
    }),
  ].filter(Boolean).join('\n');
}


/** Where the main button goes: the trial sign-up, or the plans page when there is no trial or app address. */
export function trialHref(plans: PublicPlans | null): string {
  if (!plans?.trial_enabled || !(Number(plans.trial_days) > 0)) return '/plans';
  return signupLink(plans.app_url, 'trial', 'monthly') ?? '/plans';
}

/** The pages for one kind of business, in the order the "For Business" lists show them. */
export const BUSINESS_PAGES: { path: string; label: string }[] = [
  { path: '/retail-shops', label: 'Shops and mini-marts' },
  { path: '/supermarkets', label: 'Supermarkets' },
  { path: '/beauty-shops', label: 'Beauty and cosmetics' },
  { path: '/hardware-shops', label: 'Hardware' },
  { path: '/fashion-shops', label: 'Clothes and shoes' },
  { path: '/electronics-shops', label: 'Phones and electronics' },
  { path: '/milk-bars', label: 'Milk bars' },
  { path: '/restaurants', label: 'Restaurants' },
  { path: '/chemists', label: 'Chemists' },
];

/** The pages about what the app does, for the "Features" and "Product" lists. */
export const FEATURE_PAGES: { path: string; label: string }[] = [
  { path: '/features', label: 'All features' },
  { path: '/online-shop', label: 'Online shop' },
  { path: '/restaurants', label: 'A day with Denso POS' },
  { path: '/plans', label: 'Pricing' },
  { path: '/help', label: 'Questions' },
];

/** Every page of the platform's own sitemap. The legal pages are left out: they are noindex, so
 * search engines show a selling page for the platform's name, not the License Agreement. */
export function platformPaths(site: PlatformSite | null): string[] {
  return ['/', '/features', '/plans', '/download', '/help', '/online-shop', ...BUSINESS_PAGES.map((b) => b.path), '/contact', ...(site?.directory ? ['/shops'] : [])];
}

/** When each page's words last changed (YYYY-MM-DD), for <lastmod>. Change a page: change its date. */
export const PAGE_UPDATED: Record<string, string> = {
  '/': '2026-12-31', '/features': '2026-12-31', '/download': '2026-12-31',
  '/retail-shops': '2026-12-31', '/supermarkets': '2026-12-31', '/beauty-shops': '2026-12-31', '/hardware-shops': '2026-12-31',
  '/fashion-shops': '2026-12-31', '/electronics-shops': '2026-12-31', '/milk-bars': '2026-12-31', '/restaurants': '2026-12-31', '/chemists': '2026-12-31',
  '/plans': '2026-12-31', '/help': '2026-12-30', '/online-shop': '2026-12-30', '/contact': '2026-12-30', '/shops': '2026-12-30',
};

/** The platform's sitemap entries: every page of platformPaths with its date. */
export function platformSitemap(site: PlatformSite | null): SitemapEntry[] {
  return platformPaths(site).map((path) => ({ path, lastmod: PAGE_UPDATED[path] }));
}

/** Each public page's link-preview picture (website/public/share/, made by scripts/platform-share-images.mjs):
 * the page's words, the DS mark and one of its own pictures. Change the words: run the script again. */
export const SHARE_PICTURES: Record<string, { file: string; words: string; art: string }> = {
  '/': { file: 'share/home.png', words: 'Your shop, in your pocket', art: 'os-tab-scene' },
  '/features': { file: 'share/features.png', words: 'Everything your shop needs', art: 'f-hero' },
  '/plans': { file: 'share/plans.png', words: 'Plans for Kenyan shops', art: 'stall' },
  '/download': { file: 'share/download.png', words: 'Start in 5 minutes', art: 'online-phone' },
  '/help': { file: 'share/help.png', words: 'Questions, answered', art: 'stall-vendor' },
  '/online-shop': { file: 'share/online-shop.png', words: 'Your own online shop', art: 'os-m-scene' },
  '/retail-shops': { file: 'share/retail-shops.png', words: 'POS for shops', art: 'duka-hero' },
  '/supermarkets': { file: 'share/supermarkets.png', words: 'POS for supermarkets', art: 'scene-stall' },
  '/beauty-shops': { file: 'share/beauty-shops.png', words: 'POS for beauty shops', art: 'stall' },
  '/hardware-shops': { file: 'share/hardware-shops.png', words: 'POS for hardware shops', art: 'stall' },
  '/fashion-shops': { file: 'share/fashion-shops.png', words: 'POS for clothes and shoes', art: 'stall' },
  '/electronics-shops': { file: 'share/electronics-shops.png', words: 'POS for electronics shops', art: 'stall' },
  '/milk-bars': { file: 'share/milk-bars.png', words: 'POS for milk bars', art: 'milk-hero' },
  '/restaurants': { file: 'share/restaurants.png', words: 'POS for restaurants', art: 'r-kiosk' },
  '/chemists': { file: 'share/chemists.png', words: 'POS for chemists', art: 'chem-hero' },
  '/contact': { file: 'share/contact.png', words: 'Talk to us', art: 'waiter' },
  '/shops': { file: 'share/shops.png', words: 'Shops on Denso POS', art: 'scene-stall' },
};

/** Every page the Worker draws on the platform's address (the legal pages and /shops have their own routes). */
export const PLATFORM_ROUTES: string[] = ['/', '/features', '/plans', '/download', '/contact', '/help', '/online-shop', ...BUSINESS_PAGES.map((b) => b.path)];

/** The IndexNow key when the request is for its file (/<key>.txt), else null. */
export function platformKeyFile(site: PlatformSite | null, pathname: string): string | null {
  return site?.indexnowKey && pathname === `/${site.indexnowKey}.txt` ? site.indexnowKey : null;
}

/** True while the free trial is on, lasts at least a day and has a sign-up address. */
export const hasTrial = (plans: PublicPlans | null): boolean => !!plans?.trial_enabled && trialHref(plans) !== '/plans';

/** The free days the Console set (owner, 2026-12-31: 4 shows 4, 7 shows 7), or 0 when there is no trial. */
export const trialDays = (plans: PublicPlans | null): number => (hasTrial(plans) ? Number(plans?.trial_days) : 0);

/** "1 day", "7 days". */
const dayCount = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The main button's words, as the mock-ups write them: the trial and its length, or "Choose a plan". */
export const trialLabel = (plans: PublicPlans | null): string => {
  const n = trialDays(plans);
  return n ? `Try it Free for ${dayCount(n, 'Day')}` : 'Choose a plan';
};

/** The trial in a page description (" Try it free for 4 days."), or '' when there is none. */
export const trialSentence = (plans: PublicPlans | null): string => {
  const n = trialDays(plans);
  return n ? ` Try it free for ${dayCount(n, 'day')}.` : '';
};

/** Subscription plans, cheapest first (a plan without a monthly price goes last). */
export function subsByPrice(plans: PublicPlans | null): PublicPlan[] {
  return (plans?.plans ?? []).filter((p) => p.kind === 'subscription')
    .sort((a, b) => Number(a.monthly_price ?? Infinity) - Number(b.monthly_price ?? Infinity));
}

/** The cheapest subscription plan with a monthly price, or null. */
export function cheapestPlan(plans: PublicPlans | null): PublicPlan | null {
  return subsByPrice(plans).find((p) => p.monthly_price != null) ?? null;
}

/** The subscription plan marked suggested in the Console, or null (no fallback). */
export function suggestedPlan(plans: PublicPlans | null): PublicPlan | null {
  return (plans?.plans ?? []).find((p) => p.kind === 'subscription' && p.suggested === true) ?? null;
}

/** The cheapest public subscription plan that includes a module, by name, or null when none does. */
export function planWith(plans: PublicPlans | null, module: string): string | null {
  return subsByPrice(plans).find((p) => p.modules.includes(module))?.name ?? null;
}

/** The typeface (Inter, SIL Open Font License), served from the site: website/public/fonts. */
export const PLATFORM_FONT_FILE = '/fonts/inter-regular.woff';
const FONT_WEIGHTS: [string, string][] = [['400', 'regular'], ['500', 'medium'], ['600', 'semibold'], ['700', 'bold'], ['800', 'extrabold']];

/** Inter, declared inline so no stylesheet from another server holds up the first screen. */
export const PLATFORM_FONTS = `<link rel="preload" href="${PLATFORM_FONT_FILE}" as="font" type="font/woff" crossorigin>
<link rel="preload" href="/fonts/inter-semibold.woff" as="font" type="font/woff" crossorigin>
<style>${FONT_WEIGHTS.map(([w, f]) => `@font-face{font-family:Inter;font-style:normal;font-weight:${w};font-display:swap;src:url(/fonts/inter-${f}.woff) format("woff")}`).join('')}</style>`;

// The frame every public page shares, from the owner's mock-ups (2026-12-30). Each page draws the
// rest itself, to its own mock-up. --bg, --text, --muted, --soft, --line, --link and --card are kept
// for the legal pages. Phones below 700 px, tablets 700-1199 px, computers from 1200 px.
export const PLATFORM_CSS = `:root{--bg:#fdf6ec;--soft:#f4eee2;--card:#fffdf8;--text:#16261c;--head:#0f2418;--muted:#46544b;--line:#e6ddcb;--link:#13803f;
--green:#08502f;--deep:#08502f;--btn:#1fa543;--mint:#e3f0dc;--ok:#1d7a3e;--no:#b42318;color-scheme:light}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--link);text-underline-offset:3px}img{max-width:100%;height:auto;display:block}.ic{flex:0 0 auto;display:block}
h1,h2,h3,p{margin:0}
.wrap{max-width:1100px;margin:0 auto;padding-inline:20px}
.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #1fa543;outline-offset:3px}
.top{position:sticky;top:0;z-index:20;transition:transform .35s ease,box-shadow .35s ease}.top.hide{transform:translateY(-100%)}.top.green.scrolled{box-shadow:0 2px 10px rgba(0,0,0,.18)}.top.white.scrolled{box-shadow:0 2px 12px rgba(23,39,29,.1)}.top.green{background:#08502f;color:#fff}.top.white{background:#fff;color:#17271d;box-shadow:0 1px 0 #efe9dc}
.top-in{display:flex;align-items:center;height:62px;max-width:1216px;margin:0 auto;padding-inline:20px}
.brand{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none;white-space:nowrap}.brand img{width:38px;height:38px;border-radius:9px}
.brand b{font-size:28px;font-weight:600;letter-spacing:-.02em}.brand b span{font-weight:400}
.top.white .top-in{height:92px;max-width:1440px;padding-inline:43px}.top.white .nav{gap:34px;font-size:18px}.top.white .nav a,.top.white .nav summary{font-size:18px;color:#17271d}.top.white .acts{gap:32px}.top.white .acts .login{font-size:18px}
.top.white .brand{gap:8px}.top.white .brand img{width:44px;height:44px}.top.white .brand b{display:flex;flex-direction:column;line-height:.95;font-size:38px;font-weight:700;color:#0c5a33;letter-spacing:-.03em}.top.white .brand b span{font-size:18px;letter-spacing:.32em;font-weight:500;color:#2f9a4c;margin-top:3px}
.nav{display:flex;align-items:center;gap:34px;margin-left:auto;margin-right:auto}.nav a,.nav summary{color:inherit;text-decoration:none;font-size:16px;font-weight:500;cursor:pointer;display:flex;align-items:center;gap:6px}
.nav a:hover,.nav summary:hover{text-decoration:underline}.drop{position:relative}.drop>summary{list-style:none}.drop>summary::-webkit-details-marker{display:none}
.drop-list{position:absolute;top:calc(100% + 14px);left:-14px;min-width:220px;background:#fff;color:#17271d;border:1px solid #e9e2d3;border-radius:12px;box-shadow:0 14px 34px -16px rgba(0,0,0,.35);padding:6px;display:flex;flex-direction:column}
.drop-list a{color:#17271d;padding:9px 12px;border-radius:8px;font-weight:500}.drop-list a:hover{background:#eef6ea;text-decoration:none}
.acts{display:flex;align-items:center;gap:32px}.acts .login{color:inherit;text-decoration:none;font-size:17px;font-weight:500}
.cta{display:inline-flex;align-items:center;gap:10px;text-decoration:none;font-weight:500;font-size:17px;color:#fff;background:#1fa543;border-radius:10px;padding:0 18px;height:41px;white-space:nowrap}.cta:hover{background:#17923a}
.cta.pill{border-radius:999px;background:#0e6b3a;height:48px;padding:0 26px;font-size:18px;font-weight:600}.cta.pill:hover{background:#0a5a30}
.outline{display:inline-flex;align-items:center;height:44px;padding:0 24px;border-radius:999px;border:1.5px solid #0e6b3a;color:#0e6b3a;text-decoration:none;font-weight:600;font-size:18px}
.top.green .outline{border-color:rgba(255,255,255,.85);color:#fff;border-radius:8px;height:32px;padding:0 12px;font-size:16px;font-weight:500}
.burger{display:none;margin-left:auto}.burger>summary{list-style:none;cursor:pointer;padding:6px;display:flex}.burger>summary::-webkit-details-marker{display:none}
.burger-panel{position:absolute;left:0;right:0;top:100%;background:#fff;color:#17271d;box-shadow:0 18px 30px -18px rgba(0,0,0,.4);padding:8px 20px 20px;display:flex;flex-direction:column}
.burger-panel a{color:#17271d;text-decoration:none;font-weight:500;padding:12px 0;border-bottom:1px solid #eee7d9}.burger-panel .cta{justify-content:center;margin-top:14px;border:0;color:#fff}
.tab-nav{display:none}
@media (max-width:1199px){.nav,.acts{display:none}.tab-nav{display:flex;align-items:center;gap:32px;margin-left:auto}.tab-nav a{color:inherit;text-decoration:none;font-size:16px;font-weight:500}
  .top-in{height:57px;padding-inline:33px}.top.green .brand img{width:40px;height:40px}.top.green .brand b{font-size:32px}}
@media (max-width:699px){.tab-nav{display:none}.burger{display:block}.top-in{height:62px;padding-inline:24px}.top.green .brand img{width:30px;height:30px;border-radius:7px}.top.green .brand b{font-size:23px}
  .top.white .top-in{justify-content:center}.top.white .burger{position:absolute;right:20px}.top.white .brand img{width:40px;height:40px}.top.white .brand b{font-size:26px}.top.white .brand b span{font-size:13px}}
.foot{background:#08502f;color:#d7e8dc;font-size:15px;line-height:1.5;margin-top:0}
.foot-in{max-width:1216px;margin:0 auto;padding:56px 32px 0;display:grid;grid-template-columns:minmax(0,1.5fr) repeat(4,minmax(0,1fr));gap:36px 40px}
.foot a{color:#d7e8dc;text-decoration:none}.foot a:hover{color:#fff;text-decoration:underline}
.foot .f-brand{display:flex;align-items:center;gap:10px;color:#fff;font-size:24px;font-weight:700;letter-spacing:-.02em}.foot .f-brand img{width:36px;height:36px;border-radius:8px}
.foot .f-about{margin-top:14px;max-width:320px;color:#b9d3c1}.foot .f-contact{list-style:none;padding:0;margin:16px 0 0;display:grid;gap:6px}
.foot h2{font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#8fd19e;margin:4px 0 14px}
.foot ul.f-links{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.foot-bar{max-width:1216px;margin:44px auto 0;padding:18px 32px 24px;border-top:1px solid rgba(255,255,255,.14);display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;font-size:14px;color:#a9c7b2}
@media (max-width:1199px){.foot-in{grid-template-columns:repeat(3,minmax(0,1fr));padding:44px 33px 0}.foot .f-col1{grid-column:1/-1}.foot .f-about{max-width:520px}}
@media (max-width:699px){.foot-in{grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 20px;padding:36px 24px 0}.foot-bar{padding:16px 24px 22px;margin-top:32px}}
/* Pages without a mock-up of their own (contact, shops, legal): the same cream, type and green. */
.pg{max-width:1100px;margin:0 auto;padding:60px 20px 72px}
.pg h1{font-size:52px;line-height:58px;font-weight:700;letter-spacing:-.025em;color:#121f17}
.pg .lead{margin-top:14px;font-size:19px;line-height:28px;color:#26332b;max-width:640px}
.pg h2{font-size:26px;line-height:32px;font-weight:700;letter-spacing:-.015em;color:#121f17}
.pg p{line-height:1.65}
.close-band{margin-top:64px;padding:36px 44px;border-radius:24px;background:radial-gradient(400px 300px at 95% 30%,#1a6d3f,transparent 70%),linear-gradient(110deg,#0a5a33,#0b4f2d);color:#fff;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px 40px;align-items:center}
.close-band h2{color:#fff;font-size:32px;line-height:38px}.close-band p{color:#e0ece3;margin-top:10px;font-size:17px;max-width:460px}
.close-band .go-b{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.close-band .try{display:inline-flex;align-items:center;gap:16px;height:54px;padding:0 28px;border-radius:999px;background:linear-gradient(#2db354,#1d9c46);color:#fff;text-decoration:none;font-size:19px;font-weight:500;white-space:nowrap}
.close-band .see{display:inline-flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-size:18px;font-weight:500}
@media (max-width:699px){.pg{padding:32px 20px 48px}.pg h1{font-size:34px;line-height:40px}.pg .lead{font-size:16px;line-height:24px}.pg h2{font-size:22px;line-height:28px}
  .close-band{grid-template-columns:1fr;padding:26px 22px;margin-top:44px}.close-band h2{font-size:24px;line-height:30px}.close-band .go-b{flex-direction:column;align-items:stretch;gap:12px}.close-band .try{justify-content:center;height:auto;min-height:48px;padding:10px 20px;font-size:17px;white-space:normal;text-align:center}.close-band .see{justify-content:center}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.top{transition:none}}`;

export interface NavItem { label: string; href?: string; list?: { path: string; label: string }[]; caret?: boolean }

/** A page's header, as its mock-up draws it on a computer; tablets and phones follow from it. */
export interface HeaderSpec {
  theme: 'green' | 'white';
  nav: NavItem[];
  /** Right side on a computer: "Log in" and the trial button, "Sign In" and "Get Started", or one of them. */
  acts: 'login-try' | 'signin-getstarted' | 'outline-getstarted' | 'outline' | 'getstarted';
  /** The links a tablet shows beside the logo (the green pages: Features, Pricing, Help, Sign in). */
  tablet?: boolean;
}

export const GREEN_HEADER: HeaderSpec = {
  theme: 'green', acts: 'login-try', tablet: true,
  nav: [{ label: 'Features', list: FEATURE_PAGES, caret: true }, { label: 'How it works', href: '/restaurants' }, { label: 'Pricing', href: '/plans' }, { label: 'For Business', list: BUSINESS_PAGES }, { label: 'Help', href: '/help' }],
};

export const WHITE_HEADER: HeaderSpec = {
  theme: 'white', acts: 'signin-getstarted',
  nav: [{ label: 'Product', list: FEATURE_PAGES, caret: true }, { label: 'Features', href: '/features' }, { label: 'Pricing', href: '/plans' }, { label: 'For Restaurants', list: BUSINESS_PAGES, caret: true }, { label: 'Support', href: '/help' }],
};

export interface PlatformPageOptions {
  title: string;
  description: string;
  /** The page's own path, e.g. "/plans"; the canonical address is siteUrl + path. */
  path: string;
  siteUrl: string;
  site: PlatformSite | null;
  plans: PublicPlans | null;
  /** The page's HTML between header and footer (already escaped by the caller). */
  body: string;
  /** More tags for the head (JSON-LD, extra styles). */
  extraHead?: string;
  /** noindex pages (a directory that is switched off). */
  noindex?: boolean;
  /** The header; the green one by default. */
  header?: HeaderSpec;
  /** The app's features, for the SoftwareApplication structured data (the features page). */
  featureList?: string[];
  /** Put in front of every link, so the page works on any address (legal pages shown on shop addresses). Default: none. */
  linkBase?: string;
}

/** WhatsApp, phone, email and place, each after a line break; '' when none is set. */
export function contactLines(site: PlatformSite | null): string {
  // Each line starts with <br>, so callers can split them or keep them in one block.
  const wa = whatsappHref(site, `Hello, I have a question about ${brandName(site?.name || 'Denso POS')}.`);
  return [
    wa && site?.whatsapp ? `<a href="${escapeHtml(wa)}">WhatsApp ${escapeHtml(site.whatsapp)}</a>` : '',
    site?.phone ? `<a href="${escapeHtml(telHref(site.phone))}">Call ${escapeHtml(site.phone)}</a>` : '',
    site?.email ? `<a href="mailto:${escapeHtml(site.email)}">${escapeHtml(site.email)}</a>` : '',
    site?.location ? escapeHtml(site.location) : '',
  ].filter(Boolean).map((l) => `<br>${l}`).join('');
}

/** The dark green band that ends a page: a heading, a line, the main button and the plans link. */
export function closingBand(plans: PublicPlans | null, heading: string, text: string, id = 'close'): string {
  return `<section class="close-band" aria-labelledby="${id}"><div><h2 id="${id}">${escapeHtml(heading)}</h2><p>${escapeHtml(text)}</p></div>
  <div class="go-b"><a class="try" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'md')}</a><a class="see" href="/plans">See Plans ${icon('chevronRight', 'sm')}</a></div></section>`;
}

/** One whole platform page: head, header, body, and the dark green footer. */
export function platformPage(o: PlatformPageOptions): string {
  const name = brandName(o.plans?.platform_name || o.site?.name || 'Denso POS');
  const canonical = `${o.siteUrl}${o.path}`;
  const share = SHARE_PICTURES[o.path];
  const signIn = o.plans?.app_url && /^https:\/\//.test(o.plans.app_url) ? o.plans.app_url : null;
  const base = o.linkBase ?? '';
  const at = (href: string) => (href.startsWith('/') ? `${base}${href}` : href);
  const link = (href: string, label: string, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${escapeHtml(at(href))}">${escapeHtml(label)}</a>`;
  const h = o.header ?? GREEN_HEADER;
  const trial = at(trialHref(o.plans));
  const navItem = (n: NavItem) => (n.list
    ? `<details class="drop"><summary>${escapeHtml(n.label)}${n.caret ? icon('chevron', 'xs') : ''}</summary><div class="drop-list">${n.list.map((l) => link(l.path, l.label)).join('')}</div></details>`
    : link(n.href ?? '/', n.label));
  const signInLink = (label: string, cls: string) => (signIn ? `<a class="${cls}" href="${escapeHtml(signIn)}">${label}</a>` : '');
  const acts = {
    'login-try': `${signInLink('Log in', 'login')}<a class="cta" href="${escapeHtml(trial)}">${trialLabel(o.plans)}</a>`,
    'signin-getstarted': `${signInLink('Sign In', 'login')}<a class="cta pill" href="${escapeHtml(trial)}">Get Started ${icon('arrow', 'md')}</a>`,
    'outline-getstarted': `${signInLink('Sign In', 'outline')}<a class="cta pill" href="${escapeHtml(trial)}">Get Started</a>`,
    outline: signInLink('Sign In', 'outline'),
    getstarted: `<a class="cta pill" href="${escapeHtml(trial)}">Get Started ${icon('arrow', 'md')}</a>`,
  }[h.acts];
  const brandWords = h.theme === 'white' ? `<b>Denso<span>POS</span></b>` : `<b>Denso <span>POS</span></b>`;
  const brandText = /^Denso POS$/.test(name) ? brandWords : `<b>${escapeHtml(name)}</b>`;
  const footCol = (title: string, links: string[][]) => `<nav aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2><ul class="f-links">${links.map(([href, label]) => `<li>${link(href, label)}</li>`).join('')}</ul></nav>`;
  const allLinks = [...FEATURE_PAGES, ...BUSINESS_PAGES.filter((b) => !FEATURE_PAGES.some((f) => f.path === b.path)), { path: '/contact', label: 'Contact' }];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(o.title)}</title>
<meta name="description" content="${escapeHtml(o.description)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
${o.noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta property="og:title" content="${escapeHtml(o.title)}">
<meta property="og:description" content="${escapeHtml(o.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:image" content="${escapeHtml(`${o.siteUrl}/${share?.file ?? 'og-image.png'}`)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(share?.words ?? `${name} logo`)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="512x512" href="${escapeHtml(`${o.siteUrl}/favicon.png`)}">
<link rel="apple-touch-icon" href="${escapeHtml(`${o.siteUrl}/logo.png`)}">
${platformHead(o.site, o.siteUrl, name, o.description, o.featureList)}
${PLATFORM_FONTS}
<style>${PLATFORM_CSS}</style>
${o.extraHead ?? ''}
<script src="${escapeHtml(at('/platform/header.js'))}" defer></script>
</head>
<body>
<header class="top ${h.theme}"><div class="top-in">
  <a class="brand" href="${escapeHtml(at('/'))}" aria-label="${escapeHtml(name)}"><img src="${escapeHtml(at('/logo.png'))}" alt="" width="38" height="38">${brandText}</a>
  <nav class="nav" aria-label="Main">${h.nav.map(navItem).join('')}</nav>
  <div class="acts">${acts}</div>
  ${h.tablet ? `<nav class="tab-nav" aria-label="Main">${link('/features', 'Features')}${link('/plans', 'Pricing')}${link('/help', 'Help')}${signInLink('Sign in', 'outline')}</nav>` : ''}
  <details class="burger"><summary aria-label="Menu">${icon('menu', 'lg')}</summary><div class="burger-panel">
    ${allLinks.map((l) => link(l.path, l.label)).join('')}${o.site?.directory ? link('/shops', 'Shops online') : ''}
    ${signInLink('Log in', '')}<a class="cta" href="${escapeHtml(trial)}">${trialLabel(o.plans)}</a>
  </div></details>
</div></header>
<main>
${o.body}
</main>
<footer class="foot">
  <div class="foot-in">
    <div class="f-col1"><a class="f-brand" href="${escapeHtml(at('/'))}"><img src="${escapeHtml(at('/logo.png'))}" alt="" width="36" height="36" loading="lazy">${escapeHtml(name)}</a>
      <p class="f-about">${o.plans?.contact_text ? escapeHtml(o.plans.contact_text) : 'Till, online shop, stock and books in one app, for every kind of Kenyan business.'}</p>
      ${contactLines(o.site) ? `<ul class="f-contact">${contactLines(o.site).split('<br>').filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}</div>
    ${footCol('Product', [['/features', 'Features'], ['/plans', 'Pricing'], ['/download', 'Download'], ['/online-shop', 'Online shop'], ['/restaurants', 'A day with Denso POS'], ['/help', 'Questions']])}
    ${footCol('For business', BUSINESS_PAGES.map((b) => [b.path, b.label]))}
    ${footCol('Company', [['/contact', 'Contact'], ...(o.site?.directory ? [['/shops', 'Shops']] : []), ...(signIn ? [[signIn, 'Log in']] : [])])}
    ${footCol('Legal', [['/terms', 'Terms of Use'], ['/privacy', 'Privacy Policy'], ['/license', 'License Agreement']])}
  </div>
  <div class="foot-bar"><span>&copy; ${new Date().getFullYear()} ${escapeHtml(name)}</span><span>Made in Kenya</span></div>
</footer>
</body>
</html>`;
}
