// Which shop an address belongs to: the parts of the Worker that are plain logic, so the app's
// tests can check them (src/test/runTests.ts).

/** What the database says about an address (resolve_website_host, 20261204004). */
export type HostAnswer =
  | { kind: 'none' }
  | { kind: 'platform' }
  | { kind: 'redirect'; host: string; /** A branch's store key: the page opens with that branch picked (20261231001). */ store?: string }
  | { kind: 'closed'; name: string }
  | {
      kind: 'shop';
      slug: string;
      host: string;
      powered_by: boolean;
      orders_open: boolean;
      platform_name: string | null;
      platform_url: string | null;
      /** The key file IndexNow reads at /<key>.txt (20261226001; missing on an older database). */
      indexnow_key?: string;
    };

/** "Shop.Example.com:8787" -> "shop.example.com". */
export const cleanHost = (host: string) => host.toLowerCase().split(':')[0].replace(/\.$/, '');

/**
 * Addresses that serve the build's own shop as before (one shop, pages made at build time):
 * workers.dev and preview addresses, localhost, and any listed in SINGLE_SHOP_HOSTS.
 */
export function isSingleShopHost(host: string, listed: string | undefined): boolean {
  const h = cleanHost(host);
  if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.workers.dev')) return true;
  return (listed ?? '')
    .split(',')
    .map((x) => cleanHost(x.trim()))
    .filter(Boolean)
    .includes(h);
}

/**
 * "app.<domain>" and "<business>-app.<domain>": the staff app, served by the app Worker. Plain
 * "app" must be here too: the shops' wildcard route catches it before its custom domain does.
 * ("app" is a reserved website name, so no shop can own it.)
 */
export const isAppHost = (host: string) =>
  /^([a-z0-9]([a-z0-9-]*[a-z0-9])?-)?app\.[^.]+\.[^.]/.test(cleanHost(host));

/** Paths that are files of the built site (scripts, pictures, icons), not pages. */
export const isFilePath = (pathname: string) =>
  pathname.startsWith('/assets/') || pathname.startsWith('/.well-known/') || /\.[a-z0-9]{2,5}$/i.test(pathname.split('/').pop() ?? '');

/** The same page at the shop's home address (keeps the path and query; `store` picks a branch). */
export function redirectTo(url: URL, host: string, store?: string): string {
  const query = new URLSearchParams(url.search);
  if (store && /^[a-z0-9-]{1,60}$/.test(store)) query.set('store', store);
  const search = query.toString();
  return `https://${host}${url.pathname}${search ? `?${search}` : ''}`;
}

/**
 * The edge-cache key for a database answer. Everything the answer depends on (the function and
 * every argument: the shop's web name or the address) is in the key, so one shop's answer can
 * never be served for another. Arguments are sorted so the same call always has the same key.
 */
export function rpcCacheKey(fn: string, args: Record<string, string>): string {
  const params = new URLSearchParams(Object.entries(args).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return `https://rpc.cache/${encodeURIComponent(fn)}?${params}`;
}

/**
 * Addresses that may stay on plain http: local ones only. Everything else is sent to https
 * (Cloudflare's own "Always use HTTPS" does the same for the platform zone; own domains on
 * Cloudflare for SaaS rely on this).
 */
export const needsHttps = (url: URL) =>
  url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(cleanHost(url.host));

/**
 * The sitemap files a shop serves: "sitemap.xml", or "sitemap-<n>.xml" when it is split.
 * Matches "/sitemap.xml" and "/sitemap-2.xml"; rejects "/sitemap" and "/a/sitemap.xml".
 * https://regex101.com/?flavor=javascript&regex=%5E%5C%2F(sitemap(-%5B1-9%5D%5Cd*)%3F%5C.xml)%24&flags=&testString=%2Fsitemap.xml%0A%2Fsitemap-2.xml%0A%2Fsitemap%0A%2Fa%2Fsitemap.xml
 */
export const sitemapName = (pathname: string) => /^\/(sitemap(-[1-9]\d*)?\.xml)$/.exec(pathname)?.[1] ?? null;

/**
 * The path without its slashes at the end, or null when there are none to drop (or it is "/").
 * "/plans/" -> "/plans", "/products/milk//" -> "/products/milk", "/" -> null, "/shop" -> null.
 */
export function withoutTrailingSlash(pathname: string): string | null {
  if (pathname === '/' || !pathname.endsWith('/')) return null;
  return pathname.replace(/\/+$/, '') || '/';
}
