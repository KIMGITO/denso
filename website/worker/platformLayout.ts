// The shared frame of the platform's public pages (denso.co.ke): header with the trial button and
// the "For business" list, footer with the legal links, one light stylesheet in the owner's green
// and cream (mock-ups of 2026-12-30), and the platform's head extras. Server-built HTML, no scripts.
// Every page leads to the free trial; when the trial is off the button says "Choose a plan" and goes
// to /plans (spec 2026-12-05).
import { escapeHtml } from '../src/render';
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
export function platformHead(site: PlatformSite | null, siteUrl: string, name: string, description: string): string {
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
      areaServed: 'KE',
    }),
  ].filter(Boolean).join('\n');
}


/** Where the main button goes: the trial sign-up, or the plans page when there is no trial or app address. */
export function trialHref(plans: PublicPlans | null): string {
  if (!plans?.trial_enabled) return '/plans';
  return signupLink(plans.app_url, 'trial', 'monthly') ?? '/plans';
}

/** The pages for one kind of business, in the order the header's "For business" list shows them. */
export const BUSINESS_PAGES: { path: string; label: string }[] = [
  { path: '/dukas', label: 'Dukas and mini-marts' },
  { path: '/milk-bars', label: 'Milk bars' },
  { path: '/restaurants', label: 'Restaurants' },
  { path: '/chemists', label: 'Chemists' },
];

/** Every page of the platform's own sitemap (the legal slugs match LEGAL_PAGES in src/legalPages.ts; a test checks it). */
export function platformPaths(site: PlatformSite | null): string[] {
  return ['/', '/plans', ...BUSINESS_PAGES.map((b) => b.path), '/contact', ...(site?.directory ? ['/shops'] : []), '/terms', '/privacy', '/license'];
}

/** The IndexNow key when the request is for its file (/<key>.txt), else null. */
export function platformKeyFile(site: PlatformSite | null, pathname: string): string | null {
  return site?.indexnowKey && pathname === `/${site.indexnowKey}.txt` ? site.indexnowKey : null;
}

/** The main button's words, the same everywhere: the trial and its length, or "Choose a plan". */
export const trialLabel = (plans: PublicPlans | null): string =>
  plans?.trial_enabled && trialHref(plans) !== '/plans' ? `Try it free for ${plans.trial_days} days` : 'Choose a plan';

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

/** The typeface's file, served from the site itself (website/public/fonts, SIL Open Font License). */
export const PLATFORM_FONT_FILE = '/fonts/schibsted-grotesk-latin.woff2';

/**
 * One typeface (Schibsted Grotesk, one variable file for every weight) for everything; the system
 * font stands in until it loads. It is served from the site and declared inline, so no stylesheet
 * from another server holds up the first screen (website review 2026-12-29: about 0.75 s).
 */
export const PLATFORM_FONTS = `<link rel="preload" href="${PLATFORM_FONT_FILE}" as="font" type="font/woff2" crossorigin>
<style>@font-face{font-family:"Schibsted Grotesk";font-style:normal;font-weight:400 800;font-display:swap;src:url(${PLATFORM_FONT_FILE}) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}</style>`;

// Green and cream, from the owner's mock-ups (2026-12-30): a dark green header and bands, a cream
// page, white cards with soft borders, bright green buttons. Light only, like the mock-ups. The names
// --bg, --text, --muted, --soft, --line, --link and --card are kept: the legal pages use them.
export const PLATFORM_CSS = `:root{--bg:#faf6ee;--soft:#f2ede1;--card:#fffdf8;--text:#10241a;--head:#0c2a1a;--muted:#4f5c54;--line:#e6dfcf;--link:#0b7a3e;
--green:#0b5d34;--deep:#084a29;--btn:#1f9d4c;--btn-h:#188a41;--mint:#e4f1e3;--mint-line:#cfe5cd;--yellow:#fbe49a;--orange:#f0a33a;--red:#d64532;
--band:#084a29;--band-text:#ffffff;--accent:#1f9d4c;--accent-text:#ffffff;--ok:#1d7a3e;--no:#b42318;--r:18px;--shadow:0 1px 2px rgba(16,36,26,.05),0 10px 30px -18px rgba(16,36,26,.25);color-scheme:light}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.6 "Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--link);text-underline-offset:3px}.wrap{max-width:76rem;margin:0 auto;padding-inline:20px}
img{max-width:100%;height:auto}.ic{flex:0 0 auto;vertical-align:middle}
.bleed{margin-inline:calc(50% - 50vw);padding-inline:calc(50vw - 50%)}
.top{position:relative;z-index:5;background:var(--deep);color:#fff}.top.light{background:var(--card);color:var(--text);box-shadow:0 1px 0 var(--line)}
.top .wrap{display:flex;align-items:center;gap:12px 28px;min-height:72px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:1.3rem;letter-spacing:-.01em;color:inherit;text-decoration:none;white-space:nowrap}.brand img{width:34px;height:34px;border-radius:9px}
.nav{display:flex;gap:4px 26px;margin-left:auto;align-items:center}.nav>a,.drop>summary{color:inherit;text-decoration:none;font-size:16px;font-weight:500;cursor:pointer;opacity:.95}
.nav>a:hover,.drop>summary:hover{opacity:1;text-decoration:underline}
.drop{position:relative}.drop>summary{list-style:none;display:flex;align-items:center;gap:4px}.drop>summary::-webkit-details-marker{display:none}
.drop-list{position:absolute;top:calc(100% + 14px);left:-14px;min-width:15rem;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);padding:8px;display:flex;flex-direction:column}
.drop-list a{color:var(--text);text-decoration:none;padding:9px 12px;border-radius:9px;font-weight:600}.drop-list a:hover{background:var(--mint)}
.top-act{display:flex;align-items:center;gap:22px}.top-act>a:not(.btn){color:inherit;text-decoration:none;font-weight:600}
.burger{display:none;margin-left:auto}.burger>summary{list-style:none;cursor:pointer;padding:8px;border-radius:10px;display:flex}.burger>summary::-webkit-details-marker{display:none}
.burger-panel{position:absolute;left:0;right:0;top:100%;background:var(--card);color:var(--text);box-shadow:var(--shadow);padding:12px 20px 22px;display:flex;flex-direction:column;border-top:1px solid var(--line)}
.burger-panel a:not(.btn){color:var(--text);text-decoration:none;font-weight:600;padding:11px 0;border-bottom:1px solid var(--line)}.burger-panel .sub{font-size:14px;color:var(--muted);margin:14px 0 2px;font-weight:600}.burger-panel .btn{margin-top:16px}
@media (max-width:63.99rem){.nav{display:none}.burger{display:block;margin-left:0}.top-act{margin-left:auto}}@media (max-width:47.99rem){.top-act{display:none}.burger{margin-left:auto}}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;text-align:center;background:var(--btn);color:#fff!important;font-weight:700;padding:14px 26px;border-radius:12px;text-decoration:none!important;font-size:17px;line-height:1.2;box-shadow:0 8px 18px -10px rgba(16,90,45,.7);transition:background-color .15s ease,transform .15s ease}
.btn:hover{background:var(--btn-h)}.btn:active{transform:translateY(1px)}.btn.big{padding:18px 34px;font-size:1.2rem;border-radius:14px}
.btn.dark{background:var(--green)}.btn.dark:hover{background:var(--deep)}
.btn.ghost{background:transparent;color:var(--green)!important;box-shadow:inset 0 0 0 2px var(--green)}.btn.ghost:hover{background:var(--mint)}
.top .btn{padding:11px 20px;font-size:16px}.top.light .btn{background:var(--green);border-radius:999px}.top.light .btn:hover{background:var(--deep)}
.link-arrow{display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--green);text-decoration:none;font-size:1.1rem}.link-arrow:hover{text-decoration:underline}
.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--btn);outline-offset:3px}
main{padding-block:44px 80px}main.flush{padding-top:0}
h1,h2,h3{color:var(--head)}
h1{font-size:clamp(2.2rem,5.4vw,3.6rem);line-height:1.06;letter-spacing:-.025em;font-weight:800;margin:0 0 18px;text-wrap:balance}
h2{font-size:clamp(1.7rem,3.6vw,2.6rem);line-height:1.12;letter-spacing:-.02em;font-weight:800;margin:0 0 14px;text-wrap:balance}
h3{font-size:1.15rem;line-height:1.3;margin:0 0 4px;font-weight:700}
.lead{font-size:1.18rem;max-width:38rem;color:var(--muted)}.measure{max-width:40rem}
.small{font-size:14px;color:var(--muted)}
.sect{padding-block:64px 0}
.checks{display:flex;flex-wrap:wrap;gap:8px 26px;list-style:none;padding:0;margin:20px 0 0;color:var(--muted);font-size:16px}.checks li{display:flex;align-items:center;gap:8px}
.checks .ic{color:var(--btn)}
.chip-ic{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:var(--mint);color:var(--green);flex:0 0 auto}
footer.foot{background:var(--deep);color:#d6e6da;padding:52px 0 40px;font-size:15px}
footer.foot .wrap{display:grid;gap:28px 40px;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}
footer.foot h2{font-size:15px;color:#fff;margin:0 0 10px;letter-spacing:0}footer.foot nav{display:flex;flex-direction:column;gap:6px}
footer.foot a{color:#d6e6da;text-decoration:none}footer.foot a:hover{color:#fff;text-decoration:underline}footer.foot b{color:#fff;font-size:1.15rem}
footer.foot .fine{grid-column:1/-1;border-top:1px solid rgba(255,255,255,.14);padding-top:20px;font-size:14px;color:#a9c4b2}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn{transition:none}}`;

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
  /** The header's look: dark green (default) or light, as the mock-ups of the business pages have it. */
  header?: 'dark' | 'light';
  /** The page draws its own full-width sections, so main has no padding at top and bottom. */
  flush?: boolean;
  /** Put in front of every link, so the page works on any address (legal pages shown on shop addresses). Default: none. */
  linkBase?: string;
}

/** WhatsApp, phone, email and place for the footer, each on its own line; '' when none is set. */
export function contactLines(site: PlatformSite | null): string {
  const wa = whatsappHref(site, `Hello, I have a question about ${brandName(site?.name || 'Denso POS')}.`);
  return [
    wa && site?.whatsapp ? `<a href="${escapeHtml(wa)}">WhatsApp ${escapeHtml(site.whatsapp)}</a>` : '',
    site?.phone ? `<a href="${escapeHtml(telHref(site.phone))}">Call ${escapeHtml(site.phone)}</a>` : '',
    site?.email ? `<a href="mailto:${escapeHtml(site.email)}">${escapeHtml(site.email)}</a>` : '',
    site?.location ? escapeHtml(site.location) : '',
  ].filter(Boolean).map((l) => `<br>${l}`).join('');
}

/** One whole platform page: head, header, body, footer. */
export function platformPage(o: PlatformPageOptions): string {
  const name = brandName(o.plans?.platform_name || o.site?.name || 'Denso POS');
  const canonical = `${o.siteUrl}${o.path}`;
  const signIn = o.plans?.app_url && /^https:\/\//.test(o.plans.app_url) ? o.plans.app_url : null;
  const base = o.linkBase ?? '';
  const at = (href: string) => (href.startsWith('/') ? `${base}${href}` : href);
  const link = (href: string, label: string) => `<a href="${escapeHtml(at(href))}">${escapeHtml(label)}</a>`;
  const business = BUSINESS_PAGES.map((b) => link(b.path, b.label)).join('');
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
<meta property="og:image" content="${escapeHtml(`${o.siteUrl}/og-image.png`)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(name)} logo">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="512x512" href="${escapeHtml(`${o.siteUrl}/favicon.png`)}">
<link rel="apple-touch-icon" href="${escapeHtml(`${o.siteUrl}/logo.png`)}">
${platformHead(o.site, o.siteUrl, name, o.description)}
${PLATFORM_FONTS}
${o.extraHead ?? ''}
<style>${PLATFORM_CSS}</style>
</head>
<body>
<header class="top${o.header === 'light' ? ' light' : ''}"><div class="wrap">
  <a class="brand" href="${escapeHtml(at('/'))}"><img src="${escapeHtml(at('/logo.png'))}" alt="" width="34" height="34">${escapeHtml(name)}</a>
  <nav class="nav" aria-label="Main">
    ${link('/#day', 'How it works')}${link('/#online', 'Online shop')}${link('/plans', 'Pricing')}
    <details class="drop"><summary>For business ${icon('chevron', 'xs')}</summary><div class="drop-list">${business}</div></details>
    ${link('/contact', 'Help')}
  </nav>
  <div class="top-act">${signIn ? `<a href="${escapeHtml(signIn)}">Log in</a>` : ''}<a class="btn" href="${escapeHtml(at(trialHref(o.plans)))}">${trialLabel(o.plans)}</a></div>
  <details class="burger"><summary aria-label="Menu">${icon('menu', 'xl')}</summary><div class="burger-panel">
    ${link('/#day', 'How it works')}${link('/#online', 'Online shop')}${link('/plans', 'Pricing')}${link('/contact', 'Help')}
    <p class="sub">For business</p>${business}${o.site?.directory ? link('/shops', 'Shops online') : ''}
    ${signIn ? `<a href="${escapeHtml(signIn)}">Log in</a>` : ''}<a class="btn" href="${escapeHtml(at(trialHref(o.plans)))}">${trialLabel(o.plans)}</a>
  </div></details>
</div></header>
<main class="wrap${o.flush ? ' flush' : ''}">
${o.body}
</main>
<footer class="foot"><div class="wrap">
  <div><b>${escapeHtml(name)}</b>${o.plans?.contact_text ? `<br>${escapeHtml(o.plans.contact_text)}` : ''}${contactLines(o.site)}</div>
  <div><h2>Product</h2><nav aria-label="Product">${link('/plans', 'Plans')}${link('/#online', 'Online shop')}${link('/contact', 'Contact')}${o.site?.directory ? link('/shops', 'Shops') : ''}</nav></div>
  <div><h2>For business</h2><nav aria-label="For business">${business}</nav></div>
  <div><h2>Legal</h2><nav aria-label="Footer">${link('/terms', 'Terms of Use')}${link('/privacy', 'Privacy Policy')}${link('/license', 'License Agreement')}</nav></div>
  <p class="fine">${escapeHtml(name)}, the till for Kenyan shops and restaurants.</p>
</div></footer>
</body>
</html>`;
}
