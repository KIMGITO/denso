// The website Worker: one Worker serves every business's shop, chosen by the address
// (SaaS step 6, 20261204004).
//
//   <website name>.<platform domain>   a shop's own subdomain (never a path)
//   shop.example.co.ke                 a shop's own domain (Cloudflare for SaaS sends it here)
//   *.workers.dev, localhost,          the build's own shop, exactly as before: the pages
//   SINGLE_SHOP_HOSTS                  prerendered at build time (scripts/prerender.ts)
//
// For a shop address the Worker asks the database which shop it is (resolve_website_host,
// cached a minute), sends old names and subdomains on to the shop's home address, and builds
// each page's head and readable content from that shop's storefront (cached five minutes).
// The page then runs the same app, which reads the shop from <meta name="shop">.
// Unknown addresses get a plain "nothing here" page that names no business.
import type { Storefront } from '../src/api';
import { productPathForId, type LandingCampaign } from '../src/seo';
import { escapeHtml, publicPaths, renderRoute, robotsTxt, ShopTag, sitemapFile, sitemapXml } from '../src/render';
import { cleanHost, HostAnswer, isAppHost, isFilePath, isSingleShopHost, needsHttps, redirectTo, rpcCacheKey, sitemapName, withoutTrailingSlash } from './hosts';
import { PlatformSite, plansPageHtml, PublicPlans } from './plansPage';
import { PLATFORM_ROUTES, platformKeyFile, platformSitemap } from './platformLayout';
import { homePageHtml } from './homePage';
import { businessPageHtml, BUSINESS_PATHS } from './businessPages';
import { helpPageHtml } from './helpPage';
import { onlineShopPageHtml } from './onlineShopPage';
import { contactPageHtml } from './contactPage';
import { featuresPageHtml } from './featuresPage';
import { downloadPageHtml, downloadsFrom, RELEASE_LIST_URL } from './downloadPage';
import { directoryPageHtml, DirectoryShop } from './directoryPage';
import { isLegalSlug, legalPageHtml } from '../src/legalPages';
import { SHARE_IMAGE_PREFIX, shareImagePath, shareImageResponse } from './shareImage';

interface Env {
  ASSETS: { fetch(request: Request | string): Promise<Response> };
  /** The staff app Worker: <business>-app.<domain> is served by it. */
  APP?: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SINGLE_SHOP_HOSTS?: string;
  /** "1" on the test website (wrangler.test.jsonc): search engines are told to list nothing. */
  NOINDEX?: string;
  /** KV namespace holding the maintenance status copy (docs/TO_FINISH.md: created by the owner). */
  STATUS?: KvStore;
  /** Secret the database sends with each status copy (Vault status_push_key). */
  STATUS_PUSH_KEY?: string;
}

interface KvStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

// Same rules as website/public/_headers, set here because pages the Worker builds don't get them.
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https: wss://*.supabase.co; frame-src 'self' blob: https://accounts.google.com/gsi/; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'Strict-Transport-Security': 'max-age=63072000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self), payment=(self), usb=(), interest-cohort=()',
};

const cache = () => (globalThis as unknown as { caches: { default: Cache } }).caches.default;

function withHeaders(res: Response, extra: Record<string, string> = {}): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, ...extra })) {
    if (!out.headers.has(k)) out.headers.set(k, v);
  }
  return out;
}

function plainPage(title: string, text: string, status: number): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;background:#fffdf9;color:#1f2937;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px}main{max-width:28rem;text-align:center}h1{font-size:1.25rem}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></main></body></html>`;
  return withHeaders(new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }));
}

/**
 * The one place that reads and fills the edge cache: the text for `key`, loaded by `load` when it is
 * not there and kept `ttl` seconds. Every key carries what makes the answer differ (rpcCacheKey puts in
 * the shop's name or address), so one shop's answer is never served to another.
 */
async function edgeCached(ctx: Ctx, key: string, ttl: number, load: () => Promise<string>): Promise<string> {
  const req = new Request(key);
  const hit = await cache().match(req);
  if (hit) return hit.text();
  const text = await load();
  ctx.waitUntil(cache().put(req, new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttl}` } })));
  return text;
}

/** A database call through the public REST endpoint, cached at the edge for `ttl` seconds. */
async function cachedRpc<T>(env: Env, ctx: Ctx, fn: string, args: Record<string, string>, ttl: number): Promise<T | null> {
  const text = await edgeCached(ctx, rpcCacheKey(fn, args), ttl, async () => {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${fn} answered ${res.status}`);
    return res.text();
  });
  return JSON.parse(text) as T | null;
}

/** How long the release list is kept at the edge, and how long one read of it may take. */
const RELEASE_LIST_TTL = 300;
const RELEASE_LIST_TIMEOUT_MS = 4000;
/** The release list is the same for every address, so its key names only itself. */
const RELEASE_LIST_KEY = 'https://release-list.cache.invalid/latest.json';

/** The installers' release list (latest.json), cached at the edge; null when GitHub can't be read. */
async function releaseList(ctx: Ctx): Promise<unknown> {
  try {
    return JSON.parse(await edgeCached(ctx, RELEASE_LIST_KEY, RELEASE_LIST_TTL, async () => {
      const res = await fetch(RELEASE_LIST_URL, { signal: AbortSignal.timeout(RELEASE_LIST_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`release list answered ${res.status}`);
      return res.text();
    }));
  } catch {
    return null;
  }
}

/**
 * A legal page (Terms of Use, Privacy Policy, License Agreement), prerendered at build time into
 * legal/<slug>/index.html (scripts/prerender.ts, src/legalPages.ts).
 */
async function legalPage(url: URL, env: Env, ctx: Ctx, slug: string): Promise<Response> {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' };
  // The text is drawn on the live header (trial button, plans) when the pieces are there; else the page built with the site.
  const [site, plans, docRes] = await Promise.all([
    cachedRpc<PlatformSite>(env, ctx, 'get_platform_site', {}, 300).catch(() => null),
    cachedRpc<PublicPlans>(env, ctx, 'get_public_plans', {}, 300).catch(() => null),
    env.ASSETS.fetch(new Request(`${url.origin}/legal/${slug}/doc.json`)),
  ]);
  if (docRes.ok && isLegalSlug(slug)) {
    try {
      const doc = await docRes.json() as { title: string; version: string; bodyHtml: string };
      return withHeaders(new Response(legalPageHtml(slug, doc, url.pathname.startsWith('/legal/') ? '/legal' : '', { site, plans }), { headers }));
    } catch {
      // Falls back to the page built with the site.
    }
  }
  const res = await env.ASSETS.fetch(new Request(`${url.origin}/legal/${slug}`));
  if (!res.ok) return plainPage('Please try again', 'This page could not be shown just now.', 503);
  return withHeaders(new Response(res.body, { headers }));
}

/**
 * The platform's own address (bare domain and www): the public plans page. Customers see the
 * plans here and "Choose" opens the app's sign-up with that plan picked.
 */
async function platformPage(url: URL, env: Env, ctx: Ctx): Promise<Response> {
  // One address for the platform: www forwards to the bare domain, so search engines see one site.
  const host = cleanHost(url.host);
  if (host.startsWith('www.')) return Response.redirect(redirectTo(url, host.slice('www.'.length)), 301);
  const siteUrl = `https://${host}`;
  const site = await cachedRpc<PlatformSite>(env, ctx, 'get_platform_site', {}, 300).catch(() => null);
  if (url.pathname === '/robots.txt') {
    return withHeaders(new Response(`User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
  }
  const key = platformKeyFile(site, url.pathname);
  if (key) return withHeaders(new Response(key, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } }));
  if (url.pathname === '/sitemap.xml') {
    return withHeaders(new Response(sitemapXml(siteUrl, platformSitemap(site)), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }));
  }
  if (url.pathname === '/shops') {
    const plans = await cachedRpc<PublicPlans>(env, ctx, 'get_public_plans', {}, 300).catch(() => null);
    const shops = site?.directory ? await cachedRpc<DirectoryShop[]>(env, ctx, 'get_public_directory', {}, 300).catch(() => null) : [];
    if (!site || !shops) return plainPage('Please try again', 'The shop list could not be loaded.', 503);
    return withHeaders(new Response(directoryPageHtml(site, shops, siteUrl, plans), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    }));
  }
  // Slashes at either end of the path. Matches both in "/terms/"; rejects the middle one of "/a/b".
  // https://regex101.com/?regex=%5E%5C%2F%2B%7C%5C%2F%2B%24&testString=%2Fterms%2F
  const legal = url.pathname.replace(/^\/+|\/+$/g, '');
  if (isLegalSlug(legal)) return legalPage(url, env, ctx, legal);
  if (url.pathname === '/pricing') return Response.redirect(`${siteUrl}/plans${url.search}`, 301);
  // The duka page became the general shops page (owner 2026-12-31: "shops", not "dukas").
  if (url.pathname === '/dukas') return Response.redirect(`${siteUrl}/retail-shops${url.search}`, 301);
  // The pages' own pictures (header logo, favicon, the og-image.png link preview), same as on shop addresses.
  if (isFilePath(url.pathname)) return withHeaders(await env.ASSETS.fetch(new Request(url.toString())));
  if (!PLATFORM_ROUTES.includes(url.pathname)) {
    return plainPage('Nothing here', 'This page does not exist.', 404);
  }
  let data: PublicPlans | null;
  try {
    data = await cachedRpc<PublicPlans>(env, ctx, 'get_public_plans', {}, 300);
  } catch {
    return plainPage('Please try again', 'The plans could not be loaded. Try again shortly.', 503);
  }
  if (!data) return plainPage('Coming soon', 'This page is being set up.', 200);
  const cycle = url.searchParams.get('cycle') === 'annual' ? 'annual' : 'monthly';
  const html = url.pathname === '/' ? homePageHtml(data, siteUrl, site)
    : BUSINESS_PATHS.includes(url.pathname) ? businessPageHtml(url.pathname, data, siteUrl, site) ?? ''
    : url.pathname === '/contact' ? contactPageHtml(data, siteUrl, site)
    : url.pathname === '/help' ? helpPageHtml(data, siteUrl, site)
    : url.pathname === '/online-shop' ? onlineShopPageHtml(data, siteUrl, site)
    : url.pathname === '/features' ? featuresPageHtml(data, siteUrl, site)
    : url.pathname === '/download' ? downloadPageHtml(data, siteUrl, site, downloadsFrom(await releaseList(ctx)))
    : plansPageHtml(data, cycle, siteUrl, site);
  return withHeaders(
    new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
    }),
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    if (env.NOINDEX !== '1') return serve(request, env, ctx);
    // The test website (interlockingblockbuilders.co.ke) must never compete with live shops in search.
    if (new URL(request.url).pathname === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    const res = await serve(request, env, ctx);
    const out = new Response(res.body, res);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return out;
  },
};

async function serve(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const host = cleanHost(url.host);

    // The maintenance status copy, on every address, so the app and shops can show a notice even
    // when the database can't be reached (20261231026).
    if (url.pathname === '/status.json') return statusResponse(request, env);

    if (isSingleShopHost(host, env.SINGLE_SHOP_HOSTS)) {
      return env.ASSETS.fetch(request);
    }
    // Every page over https only, on every address (shops' own domains included).
    if (needsHttps(url)) {
      return Response.redirect(`https://${host}${url.pathname}${url.search}`, 301);
    }

    // Link-preview pictures as JPEG (WhatsApp shows no WebP), on every shop address.
    if (url.pathname.startsWith(SHARE_IMAGE_PREFIX)) {
      return shareImageResponse(url.pathname, env.SUPABASE_URL);
    }

    // <business>-app.<domain> is that business's staff app, not a shop (website names may not
    // end in -app, 20261209002).
    if (isAppHost(host)) {
      return env.APP ? env.APP.fetch(request) : plainPage('Please try again', 'The app could not be reached just now.', 503);
    }

    // The platform's legal pages, on every address (the app links to them from any shop).
    // Captures the page in "/legal/terms" or "/legal/terms/"; rejects "/legal" and "/legal/a/b".
    // https://regex101.com/?regex=%5E%5C%2Flegal%5C%2F%28%5Ba-z%5D%2B%29%5C%2F%3F%24&testString=%2Flegal%2Fterms%2F
    const legalPath = /^\/legal\/([a-z]+)\/?$/.exec(url.pathname);
    if (legalPath && isLegalSlug(legalPath[1])) {
      // On the platform's own address the page lives at /terms, not /legal/terms: one address for search engines.
      const own = await cachedRpc<HostAnswer>(env, ctx, 'resolve_website_host', { p_host: host }, 60).catch(() => null);
      if (own?.kind === 'platform') return Response.redirect(`https://${host}/${legalPath[1]}`, 301);
      return legalPage(url, env, ctx, legalPath[1]);
    }

    // One address per page: "/plans/" and "/shop/" forward to "/plans" and "/shop" (the home
    // page "/" stays). Files and the legal pages above are left alone.
    const trimmed = withoutTrailingSlash(url.pathname);
    if (trimmed && !isFilePath(url.pathname)) return Response.redirect(`https://${host}${trimmed}${url.search}`, 301);

    let answer: HostAnswer | null;
    try {
      answer = await cachedRpc<HostAnswer>(env, ctx, 'resolve_website_host', { p_host: host }, 60);
    } catch {
      return plainPage('Please try again', 'The shop could not be reached. Try again shortly.', 503);
    }

    switch (answer?.kind) {
      case 'redirect':
        return Response.redirect(redirectTo(url, answer.host, answer.store), 301);
      case 'closed':
        return plainPage(answer.name, 'This shop is not open online right now.', 404);
      case 'platform':
        return platformPage(url, env, ctx);
      case 'shop':
        break;
      default:
        return plainPage('Nothing here', 'There is no shop at this address.', 404);
    }

    // IndexNow's proof that the shop sent its pages: the key, at /<key>.txt on its home address.
    if (answer.indexnow_key && url.pathname === `/${answer.indexnow_key}.txt`) {
      return withHeaders(new Response(answer.indexnow_key, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } }));
    }
    const sitemap = sitemapName(url.pathname);
    // Files (scripts, styles, pictures) are the same for every shop.
    if (isFilePath(url.pathname) && url.pathname !== '/robots.txt' && !sitemap) {
      return withHeaders(await env.ASSETS.fetch(request));
    }

    const siteUrl = `https://${answer.host}`;
    let site: Storefront | null;
    try {
      site = await cachedRpc<Storefront>(env, ctx, 'get_public_storefront', { p_slug: answer.slug }, 300);
    } catch {
      return plainPage('Please try again', 'The shop could not be reached. Try again shortly.', 503);
    }
    if (!site) return plainPage('Nothing here', 'There is no shop at this address.', 404);

    // An email's /products/<id> link goes on to the product's readable address. 302, not 301:
    // renaming the product changes that address.
    const productPath = productPathForId(site.products, url.pathname);
    if (productPath) return withHeaders(Response.redirect(`${siteUrl}${productPath}${url.search}`, 302));
    const hidden = !!site.seo?.hideFromSearch;
    // A shop that asked not to be listed: every answer says so, pages and files alike.
    const robotsHeader: Record<string, string> = hidden ? { 'X-Robots-Tag': 'noindex' } : {};
    if (url.pathname === '/robots.txt') {
      return withHeaders(new Response(robotsTxt(siteUrl, true, hidden), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    // Running campaigns have their own pages: needed for the sitemap and for those pages only.
    // A campaign page path. Matches "/promotions/june-deals" and "/promotions/june-deals/"; rejects "/promotions" and "/promotions/a/b".
    // https://regex101.com/?flavor=javascript&regex=%5E%5C%2Fpromotions%5C%2F%5B%5E%2F%5D%2B%5C%2F%3F%24&flags=&testString=%2Fpromotions%2Fjune-deals%0A%2Fpromotions%2Fjune-deals%2F%0A%2Fpromotions%0A%2Fpromotions%2Fa%2Fb
    const needsCampaigns = !!sitemap || /^\/promotions\/[^/]+\/?$/.test(url.pathname);
    // Unknown (not asked, or the database didn't answer): a campaign page then loads as before,
    // unlisted, rather than a 404 for an offer that may well be running.
    const campaigns = needsCampaigns
      ? (await cachedRpc<{ campaigns?: LandingCampaign[] } | null>(env, ctx, 'get_public_campaigns', { p_slug: answer.slug }, 300).catch(() => null))?.campaigns
      : undefined;
    if (sitemap) {
      const xml = sitemapFile(siteUrl, publicPaths(site, siteUrl, campaigns ?? []), sitemap);
      if (!xml) return plainPage('Nothing here', 'This page does not exist.', 404);
      return withHeaders(new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...robotsHeader } }));
    }

    const shell = await env.ASSETS.fetch(new Request(`${url.origin}/shell.tpl`));
    if (!shell.ok) return plainPage('Please try again', 'The shop could not be shown just now.', 503);
    const shop: ShopTag = {
      slug: answer.slug,
      poweredBy: answer.powered_by,
      ordersOpen: answer.orders_open,
      platformName: answer.platform_name,
      platformUrl: answer.platform_url,
    };
    const { html, status } = renderRoute(await shell.text(), site, siteUrl, url.pathname, shop, {
      campaigns,
      shareImage: (picture) => shareImagePath(picture, env.SUPABASE_URL),
    });
    // A preview link (?preview=, from the app): the page itself is the live one (the draft is
    // fetched by the browser with the secret), but it is never stored or indexed.
    const preview = url.searchParams.has('preview');
    return withHeaders(
      new Response(html, {
        status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': preview ? 'no-store' : 'public, max-age=0, must-revalidate',
          ...robotsHeader,
          ...(preview ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
        },
      }),
    );
}

const STATUS_DEFAULT = '{"platform":{"mode":"open"},"companies":{},"incident":null}';
const STATUS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'public, max-age=30',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-status-key',
  'X-Robots-Tag': 'noindex',
};

/** GET: the last copy the database sent (or "open"). POST: the database sends a new copy. */
export async function statusResponse(request: Request, env: Pick<Env, 'STATUS' | 'STATUS_PUSH_KEY'>): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: STATUS_HEADERS });
  if (request.method === 'POST') {
    const key = request.headers.get('x-status-key') ?? '';
    if (!env.STATUS_PUSH_KEY || key.length < 32 || key !== env.STATUS_PUSH_KEY) {
      return new Response('{"error":"not allowed"}', { status: 403, headers: STATUS_HEADERS });
    }
    if (!env.STATUS) return new Response('{"error":"status store not set up"}', { status: 503, headers: STATUS_HEADERS });
    const body = await request.text();
    if (body.length > 64_000) return new Response('{"error":"too large"}', { status: 413, headers: STATUS_HEADERS });
    try {
      const parsed = JSON.parse(body) as { platform?: unknown };
      if (!parsed || typeof parsed !== 'object' || !parsed.platform) throw new Error('shape');
    } catch {
      return new Response('{"error":"bad status"}', { status: 400, headers: STATUS_HEADERS });
    }
    await env.STATUS.put('status', JSON.stringify({ ...JSON.parse(body), sent_at: new Date().toISOString() }));
    return new Response('{"ok":true}', { headers: STATUS_HEADERS });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: STATUS_HEADERS });
  let value: string | null = null;
  try {
    value = env.STATUS ? await env.STATUS.get('status') : null;
  } catch {
    value = null;
  }
  return new Response(request.method === 'HEAD' ? null : (value ?? STATUS_DEFAULT), { headers: STATUS_HEADERS });
}
