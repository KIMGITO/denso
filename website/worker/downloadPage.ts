// denso.co.ke/download: "Start in 5 minutes", three steps, and the newest installers. The links come
// from the release list the installed apps update from (latest.json in KIMGITO/denso-release,
// src/core/native/updateManifest.ts), read by the Worker through its cache; a file the list does not
// have gets no button, and the browser button is always there. No prices, no scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, brandName, closingBand, hasTrial, platformPage, trialHref, trialLabel } from './platformLayout';
import { icon } from './platformArt';
import { spot } from './platformSpots';

/** Where the release list lives; GitHub sends this to the newest release's own latest.json. */
export const RELEASE_LIST_URL = 'https://github.com/KIMGITO/denso-release/releases/latest/download/latest.json';
/** Only files of the release repository get a button. */
const RELEASE_FILES = 'https://github.com/KIMGITO/denso-release/releases/download/';
// A version like "1.35.0": matches "1.35.0", rejects "1.35" and "<b>".
// https://regex101.com/?regex=%5E%5Cd%2B%5C.%5Cd%2B%5C.%5Cd%2B%24&testString=1.35.0
const VERSION = /^\d+\.\d+\.\d+$/;

export interface Downloads { android: string | null; windows: string | null; linux: string | null; version: string | null }

const NONE: Downloads = { android: null, windows: null, linux: null, version: null };

/** obj[key] when obj is an object, else undefined. */
const field = (obj: unknown, key: string): unknown => (obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined);
/** The url of one entry, if it is a file of the release repository. */
const fileUrl = (entry: unknown): string | null => {
  const url = field(entry, 'url');
  return typeof url === 'string' && url.startsWith(RELEASE_FILES) ? url : null;
};

/** The installers in a release list (anything else, or nothing, gives no buttons). */
export function downloadsFrom(manifest: unknown): Downloads {
  if (!manifest || typeof manifest !== 'object') return NONE;
  const platforms = field(manifest, 'platforms');
  const version = field(manifest, 'version');
  return {
    android: fileUrl(field(manifest, 'android')),
    windows: fileUrl(field(platforms, 'windows-x86_64-msi')),
    linux: fileUrl(field(platforms, 'linux-x86_64-deb')),
    version: typeof version === 'string' && VERSION.test(version) ? version : null,
  };
}

/** Size of each step's picture, in pixels. */
const SPOT_PX = 52;

const CSS = `
.dl{max-width:1000px;margin:0 auto;padding:56px 24px 24px}
.dl h1{margin:0;color:var(--head);font-size:44px;line-height:1.12;font-weight:800;letter-spacing:-.5px}
.dl .lead{margin:14px 0 0;color:var(--muted);font-size:18px;line-height:28px;max-width:620px}
.steps{list-style:none;margin:36px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
.steps li{display:flex;gap:14px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px}
.steps b{display:block;color:var(--head);font-size:18px;line-height:24px}.steps span{color:var(--muted);font-size:15px;line-height:22px}
.gets{display:flex;flex-wrap:wrap;gap:12px;margin-top:32px}
.gets a{display:inline-flex;align-items:center;gap:8px;padding:13px 20px;border-radius:10px;font-weight:700;text-decoration:none;color:var(--head);border:1px solid var(--line);background:var(--card)}
.gets a.web{background:#13803f;color:#fff;border-color:#13803f}
.ver{margin:12px 0 0;color:var(--muted);font-size:14px}
@media (max-width:760px){.steps{grid-template-columns:1fr}.dl h1{font-size:32px}.dl{padding:32px 18px 8px}.gets a{flex:1 1 100%;justify-content:center}}`;

export function downloadPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null, d: Downloads): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const days = hasTrial(plans) ? plans.trial_days : 0;
  const web = plans.app_url?.startsWith('https://') ? plans.app_url : null;
  const description = `Get ${name} on Android, Windows or Linux, or open it in your browser. Add your products and make your first sale in minutes.${days ? ` Try it free for ${days} days.` : ''}`;
  const steps = [
    { n: '1. Get the app', t: 'Android, Windows, or open it in your browser.', s: 'devices' as const },
    { n: '2. Add your first 10 products', t: 'Name, price and how many you have.', s: 'stock' as const },
    { n: '3. Sell your first item', t: 'Tap it, take cash or M-Pesa, done.', s: 'rush' as const },
  ];
  const gets = [
    web && `<a class="web" href="${escapeHtml(web)}">Open in your browser ${icon('arrow', 'md')}</a>`,
    d.android && `<a href="${escapeHtml(d.android)}">Android (phone or tablet)</a>`,
    d.windows && `<a href="${escapeHtml(d.windows)}">Windows computer</a>`,
    d.linux && `<a href="${escapeHtml(d.linux)}">Linux computer</a>`,
  ].filter(Boolean).join('');
  const body = `
<section class="dl" aria-labelledby="top">
  <h1 id="top">Start in 5 minutes.</h1>
  <p class="lead">${escapeHtml(name)} runs on the phone, tablet or computer you already have. ${days ? 'Start your free account' : 'Choose a plan'}, then sign in on any of them.</p>
  <ol class="steps">${steps.map((x) => `<li>${spot(x.s, SPOT_PX)}<div><b>${escapeHtml(x.n)}</b><span>${escapeHtml(x.t)}</span></div></li>`).join('')}</ol>
  <div class="gets">${gets}</div>
  ${d.version ? `<p class="ver">Version ${escapeHtml(d.version)}</p>` : ''}
  <p class="ver">No account yet? <a href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a></p>
</section>
${closingBand(plans, 'Your first sale today', 'Set up takes minutes. Keep selling even when the internet drops.')}`;
  return platformPage({
    title: `Download ${name} for Android, Windows and Web`, description, path: '/download', siteUrl, site, plans,
    body, extraHead: `<style>${CSS}</style>`,
  });
}
