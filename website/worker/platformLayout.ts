// The shared frame of the platform's public pages (denso.co.ke): header with the free-trial
// button, footer with the legal links, one stylesheet (light and dark), and the platform's head
// extras. Server-built HTML, no scripts. Every page leads to the free trial; when the trial is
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
}

/** JSON-LD sits inside a script tag, so "<" must not be able to close it. */
const ldJson = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/** The platform's head extras: search verification codes and who the platform is. */
export function platformHead(site: PlatformSite | null, siteUrl: string, name: string, description: string): string {
  return [
    site?.googleVerification && `<meta name="google-site-verification" content="${escapeHtml(site.googleVerification)}">`,
    site?.bingVerification && `<meta name="msvalidate.01" content="${escapeHtml(site.bingVerification)}">`,
    `<meta property="og:site_name" content="${escapeHtml(name)}">`,
    ldJson({ '@context': 'https://schema.org', '@type': 'Organization', name, url: `${siteUrl}/`, logo: `${siteUrl}/favicon.png` }),
    ldJson({ '@context': 'https://schema.org', '@type': 'WebSite', name, url: `${siteUrl}/` }),
    ldJson({
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name, description,
      applicationCategory: 'BusinessApplication', operatingSystem: 'Android, Windows, Linux, Web',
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
  return ['/', '/plans', ...(site?.directory ? ['/shops'] : []), '/terms', '/privacy', '/license'];
}

/** The IndexNow key when the request is for its file (/<key>.txt), else null. */
export function platformKeyFile(site: PlatformSite | null, pathname: string): string | null {
  return site?.indexnowKey && pathname === `/${site.indexnowKey}.txt` ? site.indexnowKey : null;
}

export const trialLabel = (plans: PublicPlans | null): string => (plans?.trial_enabled && trialHref(plans) !== '/plans' ? 'Start free trial' : 'Choose a plan');

export const PLATFORM_CSS = `:root{--bg:#fffdf9;--card:#fff;--text:#1f2937;--muted:#6b7280;--line:#e5e7eb;--accent:#f59e0b;--accent-text:#0f172a;--link:#b45309;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#0f172a;--card:#111c33;--text:#e5e7eb;--muted:#9ca3af;--line:#233150;--link:#fbbf24;color-scheme:dark}}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
a{color:var(--link)}.wrap{max-width:72rem;margin:0 auto;padding:0 16px}
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;gap:16px;min-height:60px;flex-wrap:wrap;padding-block:8px}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:1.15rem;color:var(--text);text-decoration:none}.brand img{width:30px;height:30px;border-radius:8px}
.top nav{display:flex;gap:4px;margin-left:auto;align-items:center;flex-wrap:wrap}.top nav a{padding:6px 12px;border-radius:9px;color:var(--text);text-decoration:none;font-size:14px;font-weight:600}
.top nav a:hover{background:var(--card)}
.btn{display:inline-block;text-align:center;background:var(--accent);color:var(--accent-text)!important;font-weight:700;padding:11px 20px;border-radius:12px;text-decoration:none}
.btn.ghost{background:transparent;border:1px solid var(--line);color:var(--text)!important}.btn.small-btn{padding:7px 14px;font-size:14px}
.btn:focus-visible,a:focus-visible{outline:2px solid var(--text);outline-offset:2px}
main{padding-block:32px 56px}h1{font-size:clamp(1.8rem,5vw,2.8rem);line-height:1.15;margin:0 0 12px}h2{font-size:clamp(1.3rem,3vw,1.7rem);margin:40px 0 12px}
.lead{color:var(--muted);font-size:1.1rem;max-width:44rem}.center{text-align:center}.center .lead{margin-inline:auto}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:20px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));margin-top:20px}
.small{font-size:13px;color:var(--muted)}
footer.foot{border-top:1px solid var(--line);padding:28px 0 40px;color:var(--muted);font-size:14px}
footer.foot .wrap{display:flex;flex-wrap:wrap;gap:12px 24px;justify-content:space-between}footer.foot nav{display:flex;gap:16px;flex-wrap:wrap}footer.foot a{color:inherit}
@media (max-width:560px){.top nav{margin-left:0;width:100%}}`;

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
  /** Put in front of every link, so the page works on any address (legal pages shown on shop addresses). Default: none. */
  linkBase?: string;
}

/** One whole platform page: head, header, body, footer. */
export function platformPage(o: PlatformPageOptions): string {
  const name = o.plans?.platform_name || o.site?.name || 'Denso';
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
${o.extraHead ?? ''}
<style>${PLATFORM_CSS}</style>
</head>
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="${escapeHtml(at('/'))}"><img src="${escapeHtml(at('/logo.png'))}" alt="" width="30" height="30">${escapeHtml(name)}</a>
  <nav aria-label="Main">
    ${link('/plans', 'Plans')}${o.site?.directory ? link('/shops', 'Shops') : ''}${signIn ? `<a href="${escapeHtml(signIn)}">Sign in</a>` : ''}
    <a class="btn small-btn" href="${escapeHtml(at(trialHref(o.plans)))}">${trialLabel(o.plans)}</a>
  </nav>
</div></header>
<main class="wrap">
${o.body}
</main>
<footer class="foot"><div class="wrap">
  <div><b>${escapeHtml(name)}</b>${o.plans?.contact_text ? `<br>${escapeHtml(o.plans.contact_text)}` : ''}</div>
  <nav aria-label="Footer">${link('/plans', 'Plans')}${o.site?.directory ? link('/shops', 'Shops') : ''}${link('/terms', 'Terms of Use')}${link('/privacy', 'Privacy Policy')}${link('/license', 'License Agreement')}</nav>
</div></footer>
</body>
</html>`;
}
