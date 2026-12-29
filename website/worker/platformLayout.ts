// The shared frame of the platform's public pages (denso.co.ke): header with the trial button,
// footer with the legal links, one stylesheet (light and dark), and the platform's head extras. Server-built HTML, no scripts. Every page leads to the free trial; when the trial is
// off the button says "Choose a plan" and goes to /plans (spec 2026-12-05).
import { escapeHtml } from '../src/render';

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

/** Every page of the platform's own sitemap (the legal slugs match LEGAL_PAGES in src/legalPages.ts; a test checks it). */
export function platformPaths(site: PlatformSite | null): string[] {
  return ['/', '/plans', '/restaurants', '/contact', ...(site?.directory ? ['/shops'] : []), '/terms', '/privacy', '/license'];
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

// No cards and no boxes: sections are set apart by space and by bands of colour. Amber is the
// brand (assets/brand: #FFA41B, ink #141414); it fills the top band and the main button only.
export const PLATFORM_CSS = `:root{--bg:#ffffff;--band:#ffb020;--band-text:#141414;--soft:#f3f2ef;--text:#141414;--muted:#55534e;--accent:#141414;--accent-text:#ffffff;--link:#9a4a00;--line:#e4e2dd;--card:#f3f2ef;--ok:#1d7a3e;--no:#b42318;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--band:#ffa41b;--soft:#1f1e1c;--text:#eeece7;--muted:#a9a59c;--accent:#ffa41b;--accent-text:#141414;--link:#ffb84d;--line:#2c2b28;--card:#1f1e1c;--ok:#5cc884;--no:#f08a7e;color-scheme:dark}}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.6 "Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--link);text-underline-offset:3px}.wrap{max-width:70rem;margin:0 auto;padding-inline:20px}
.top{background:var(--bg)}.top.on-band{background:var(--band);color:var(--band-text)}
.top .wrap{display:flex;align-items:center;gap:8px 24px;min-height:68px;flex-wrap:wrap;padding-block:10px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:1.2rem;letter-spacing:-.01em;color:inherit;text-decoration:none}.brand img{width:30px;height:30px;border-radius:8px}
.top nav{display:flex;gap:6px 22px;margin-left:auto;align-items:center;flex-wrap:wrap}.top nav a{color:inherit;text-decoration:none;font-size:15px;font-weight:500}
.top nav a:hover{text-decoration:underline}
.btn{display:inline-block;text-align:center;background:var(--accent);color:var(--accent-text)!important;font-weight:700;padding:13px 22px;border-radius:6px;text-decoration:none!important;font-size:16px}
.btn:hover{filter:brightness(1.15)}.btn.ghost{background:transparent;color:var(--text)!important;box-shadow:inset 0 0 0 2px currentColor}.btn.ghost:hover{background:var(--soft);filter:none}.top nav .btn{padding:9px 16px;font-size:15px}
.on-band .btn,.band .btn{background:#141414;color:#fff!important}
.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--link);outline-offset:3px}
main{padding-block:40px 72px}main.flush{padding-top:0}
h1{font-size:clamp(2.2rem,5.6vw,3.9rem);line-height:1.04;letter-spacing:-.025em;font-weight:800;margin:0 0 18px;text-wrap:balance}
h2{font-size:clamp(1.5rem,3.2vw,2.1rem);line-height:1.15;letter-spacing:-.015em;font-weight:800;margin:0 0 14px;text-wrap:balance}
h3{font-size:1.1rem;line-height:1.3;margin:0 0 4px;font-weight:700}
.lead{font-size:1.15rem;max-width:36rem;color:var(--muted)}.measure{max-width:40rem}
.small{font-size:14px;color:var(--muted)}
.sect{padding-block:56px 0}
footer.foot{background:var(--soft);padding:40px 0 48px;color:var(--muted);font-size:15px}
footer.foot .wrap{display:flex;flex-wrap:wrap;gap:16px 32px;justify-content:space-between}footer.foot nav{display:flex;gap:8px 22px;flex-wrap:wrap}footer.foot a{color:inherit}footer.foot b{color:var(--text)}
@media (max-width:560px){.top nav{margin-left:0;width:100%}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`;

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
  /** The header sits on the amber band (the home page, whose hero is that band). */
  onBand?: boolean;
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
<header class="top${o.onBand ? ' on-band' : ''}"><div class="wrap">
  <a class="brand" href="${escapeHtml(at('/'))}"><img src="${escapeHtml(at('/logo.png'))}" alt="" width="30" height="30">${escapeHtml(name)}</a>
  <nav aria-label="Main">
    ${link('/plans', 'Plans')}${link('/restaurants', 'Restaurants')}${o.site?.directory ? link('/shops', 'Shops') : ''}${link('/contact', 'Contact')}${signIn ? `<a href="${escapeHtml(signIn)}">Sign in</a>` : ''}
    <a class="btn small-btn" href="${escapeHtml(at(trialHref(o.plans)))}">${trialLabel(o.plans)}</a>
  </nav>
</div></header>
<main class="wrap${o.onBand ? ' flush' : ''}">
${o.body}
</main>
<footer class="foot"><div class="wrap">
  <div><b>${escapeHtml(name)}</b>${o.plans?.contact_text ? `<br>${escapeHtml(o.plans.contact_text)}` : ''}${contactLines(o.site)}</div>
  <nav aria-label="Footer">${link('/plans', 'Plans')}${link('/restaurants', 'Restaurants')}${link('/contact', 'Contact')}${o.site?.directory ? link('/shops', 'Shops') : ''}${link('/terms', 'Terms of Use')}${link('/privacy', 'Privacy Policy')}${link('/license', 'License Agreement')}</nav>
</div></footer>
</body>
</html>`;
}
