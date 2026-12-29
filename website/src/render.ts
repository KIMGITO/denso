// Real HTML for a shop's public pages: title, description, canonical address, structured data and
// readable content, so search engines and link previews work without running JavaScript.
// Used by the website Worker for every shop (worker/index.ts) and by scripts/prerender.ts for the
// build's own shop. Plain data only: no browser, Vite or Node APIs.
import { buildTokens, tokensCss } from './engine/tokens';
import { hoursText } from './engine/brand';
import type { Storefront } from './api';
import { shopPictures } from './shopPictures';
import { branchPlaces, categoryPath, categoryPaths, LandingCampaign, metaForRoute, PageMeta, productPaths, RouteExtras } from './seo';
import { INFO_PAGES, infoPageText } from './infoPages';
import { Block, parseDocument, plainText } from './richFormat';
import { formatPrice } from './numbers';

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Page or guide text as plain HTML for crawlers: headings, paragraphs, list items and photos. */
const bodyHtml = (body: string) =>
  parseDocument(body)
    .map((block: Block) => {
      switch (block.type) {
        case 'hr':
          return '<hr>';
        case 'img':
          return `<figure><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}">${block.caption ? `<figcaption>${escapeHtml(plainText(block.caption))}</figcaption>` : ''}</figure>`;
        case 'ul':
        case 'ol':
          return `<${block.type}>${block.items.map((item) => `<li>${escapeHtml(plainText(item))}</li>`).join('')}</${block.type}>`;
        case 'h2':
        case 'h3':
          return `<${block.type}>${escapeHtml(plainText(block.text))}</${block.type}>`;
        default:
          return `<p>${escapeHtml(plainText(block.text))}</p>`;
      }
    })
    .join('');

/** JSON-LD sits inside a script tag, so "<" must not be able to close it. */
const safeJson = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');

/** What the Worker tells the page about the shop at this address (read by api.ts). */
export interface ShopTag {
  slug: string;
  poweredBy: boolean;
  ordersOpen: boolean;
  platformName: string | null;
  platformUrl: string | null;
}

export const SHOP_META_NAME = 'shop';

function headTags(meta: PageMeta, site: Storefront, siteUrl: string, indexable: boolean, shop?: ShopTag, shareImage?: RouteExtras['shareImage']): string {
  const url = siteUrl ? `${siteUrl}${meta.path}` : null;
  const logo = site.business.logoUrl;
  // The page's own picture, else the shop's logo, else one of its product photos; none rather than a stock photo.
  const picture = meta.image?.startsWith('http') ? meta.image : logo?.startsWith('http') ? logo : shopPictures(site.products, 1)[0]?.src;
  // Stored pictures are WebP, which WhatsApp won't show: the Worker hands out a 1200 x 630 JPEG copy.
  const shared = picture && siteUrl && shareImage ? shareImage(picture) : null;
  const image = shared ? `${siteUrl}${shared}` : picture;
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const socialTitle = escapeHtml(meta.socialTitle || meta.title);
  const socialDescription = escapeHtml(meta.socialDescription || meta.description);
  // The codes Search Console and Bing Webmaster Tools give the shop (checked by fn_valid_seo).
  const google = site.seo?.googleVerification;
  const bing = site.seo?.bingVerification;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="${meta.noindex || !indexable ? 'noindex, nofollow' : 'index, follow'}" />`,
    url && `<link rel="canonical" href="${escapeHtml(url)}" />`,
    google && `<meta name="google-site-verification" content="${escapeHtml(google)}" />`,
    bing && `<meta name="msvalidate.01" content="${escapeHtml(bing)}" />`,
    `<meta property="og:title" content="${socialTitle}" />`,
    `<meta property="og:description" content="${socialDescription}" />`,
    `<meta property="og:type" content="${meta.type === 'article' ? 'article' : 'website'}" />`,
    `<meta property="og:site_name" content="${escapeHtml(site.business.name)}" />`,
    `<meta property="og:locale" content="en_KE" />`,
    url && `<meta property="og:url" content="${escapeHtml(url)}" />`,
    image && `<meta property="og:image" content="${escapeHtml(image)}" />`,
    shared && '<meta property="og:image:type" content="image/jpeg" />',
    shared && '<meta property="og:image:width" content="1200" />',
    shared && '<meta property="og:image:height" content="630" />',
    image && `<meta property="og:image:alt" content="${socialTitle}" />`,
    image && `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    shop && `<meta name="${SHOP_META_NAME}" content="${escapeHtml(JSON.stringify(shop))}" />`,
    ...(meta.jsonLd ?? []).map((data) => `<script type="application/ld+json" data-seo="true">${safeJson(data)}</script>`),
  ].filter(Boolean).join('\n    ');
}

/**
 * The page template (the built index.html) with this page's head and readable content.
 * The shop's own logo replaces the platform's tab icon when it has one.
 */
export function pageHtml(
  template: string,
  meta: PageMeta,
  site: Storefront,
  siteUrl: string,
  content: string,
  opts: { indexable: boolean; shop?: ShopTag; shareImage?: RouteExtras['shareImage'] },
): string {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>\s*/, '')
    .replace(/<meta (name="description"|name="robots"|name="google-site-verification"|name="msvalidate\.01"|property="og:[^"]+"|name="twitter:card"|name="twitter:image")[^>]*>\s*/g, '')
    .replace('</head>', `  ${headTags(meta, site, siteUrl, opts.indexable, opts.shop, opts.shareImage)}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${content}</div>`);
  // The shop's design tokens and fonts, so the first paint is already in its colours.
  const tokens = buildTokens(site.business.primaryColor, site.brand);
  html = html
    .replace(/<link id="brand-fonts"[^>]*>/, `<link id="brand-fonts" href="${escapeHtml(tokens.fontHref)}" rel="stylesheet" />`)
    .replace(/<meta name="theme-color"[^>]*>/, `<meta name="theme-color" content="${escapeHtml(tokens.design.page)}" />`)
    .replace('</head>', `  <style id="brand-tokens">${tokensCss(tokens).replace(/</g, '')}</style>\n  </head>`);
  const icon = [site.brand?.faviconUrl, site.brand?.logoMarkUrl, site.business.logoUrl].find((u) => u && /^https:\/\//.test(u));
  if (opts.shop && icon) {
    html = html
      .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${escapeHtml(icon)}" />`)
      .replace(/<link rel="apple-touch-icon"[^>]*>/, `<link rel="apple-touch-icon" href="${escapeHtml(icon)}" />`);
  }
  return html;
}

const list = (items: string[]) => `<ul>${items.join('')}</ul>`;
const para = (text: string | null | undefined) => (text?.trim() ? `<p>${escapeHtml(text.trim())}</p>` : '');

/** The home page as plain HTML: who the shop is, what it sells, where and when to find it. */
export function homeHtml(site: Storefront, productLinks: string, articleLinks: string): string {
  const { business, brand, settings } = site;
  const hours = hoursText(brand?.openingHours) ?? settings.openingHours;
  return `<h1>${escapeHtml(business.name)}</h1>${para(brand?.tagline)}${para(brand?.mission)}${para(brand?.story || business.description)}`
    + `<h2>Products</h2>${productLinks}${guidesHtml(articleLinks)}`
    + (business.address || hours ? `<h2>Visit us</h2>${para(business.address)}${para(hours)}` : '')
    + branchesHtml(site);
}
/** Every branch's address and phone, when the shop has more than one place. */
function branchesHtml(site: Storefront): string {
  const places = branchPlaces(site);
  if (places.length < 2) return '';
  return `<h2>Our branches</h2>${list(places.map((b) => `<li><strong>${escapeHtml(b.name)}</strong>: ${escapeHtml(b.address)}${b.phone ? `, ${escapeHtml(b.phone)}` : ''}</li>`))}`;
}
const guidesHtml = (links: string) => (links === '<ul></ul>' ? '' : `<h2>Guides</h2>${links}`);

/** Every public page of a shop: [path parts, readable content]. */
export function shopPages(site: Storefront): [string[], string][] {
  const { business, products, articles } = site;
  const paths = productPaths(products);
  const categories = Array.from(categoryPaths(products));
  const productLink = (p: Storefront['products'][number]) => `<li><a href="${paths.get(p.id)}">${escapeHtml(p.name)}</a></li>`;
  const productLinks = list(products.map(productLink));
  const categoryLinks = list(categories.map(([path, name]) => `<li><a href="${path}">${escapeHtml(name)}</a></li>`));
  const articleLinks = list(articles.map((a) => `<li><a href="/articles/${a.slug}">${escapeHtml(a.title)}</a></li>`));
  return [
    [[], homeHtml(site, productLinks, articleLinks)],
    [['shop'], `<h1>Shop</h1>${categories.length > 1 ? `<h2>Categories</h2>${categoryLinks}` : ''}${productLinks}`],
    ...categories.map(([path, name]): [string[], string] => [
      path.split('/').filter(Boolean),
      `<h1>${escapeHtml(name)}</h1>${list(products.filter((p) => p.category === name).map(productLink))}`,
    ]),
    [['articles'], `<h1>Guides</h1>${articleLinks}`],
    [['contact'], `<h1>Contact ${escapeHtml(business.name)}</h1>${para(business.address)}${para(business.contactPhone)}${branchesHtml(site)}`],
    [['feedback'], `<h1>Share your feedback</h1>`],
    [['ideas'], `<h1>Vote & suggest products</h1>`],
    [['reviews'], `<h1>Customer reviews</h1>${list((site.reviews ?? []).slice(0, 30).map((r) => `<li>${'★'.repeat(r.rating)} ${escapeHtml(r.name)}: ${escapeHtml(r.body)}</li>`))}`],
    [['sitemap'], `<h1>Site map</h1>${productLinks}${list(INFO_PAGES.map((p) => `<li><a href="${p.path}">${escapeHtml(p.label)}</a></li>`))}${articleLinks}`],
    ...INFO_PAGES.map((page): [string[], string] => [
      [page.id],
      `<article><h1>${escapeHtml(page.title)}</h1>${bodyHtml(infoPageText(page.id, site))}</article>`,
    ]),
    ...products.map((p): [string[], string] => [
      (paths.get(p.id) as string).split('/').filter(Boolean),
      `<h1>${escapeHtml(p.name)}</h1>${p.image?.startsWith('https://') ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}">` : ''}<p>${escapeHtml(p.description ?? '')}</p><p>${escapeHtml(formatPrice(business.currency, p.price))} per ${escapeHtml(p.unit)}</p><p>${p.inStock ? 'In stock' : 'Out of stock'}</p><p><a href="${categoryPath(p.category)}">More ${escapeHtml(p.category)}</a></p>`,
    ]),
    ...articles.map((a): [string[], string] => [
      ['articles', a.slug],
      `<article><h1>${escapeHtml(a.title)}</h1><p>${escapeHtml(a.summary)}</p>${bodyHtml(a.body)}</article>`,
    ]),
  ];
}

/**
 * Only search results are blocked: every query is a new address. Account, cart and the other
 * private pages stay crawlable so search engines can read their noindex tag; a blocked page
 * they never read can still be listed from links to it. Scripts, styles and pictures are never
 * blocked (search engines need them to draw the page).
 *   indexable false: a build with no address yet; nothing is crawled.
 *   hidden: the shop asked not to be listed. Crawling stays open so every page's noindex is
 *   read (a blocked page can still be listed from links), and no sitemap is offered.
 */
export const robotsTxt = (siteUrl: string, indexable: boolean, hidden = false) => {
  if (!indexable) return 'User-agent: *\nDisallow: /\n';
  if (hidden) return 'User-agent: *\nAllow: /\n';
  return `User-agent: *\nAllow: /\nDisallow: /search\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
};

/** One sitemap address; lastmod (YYYY-MM-DD) only when the date is really known. */
export interface SitemapEntry {
  path: string;
  lastmod?: string | null;
}

const asEntry = (e: string | SitemapEntry): SitemapEntry => (typeof e === 'string' ? { path: e } : e);

export const sitemapXml = (siteUrl: string, entries: (string | SitemapEntry)[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(asEntry)
    .map(({ path, lastmod }) => `  <url><loc>${escapeHtml(`${siteUrl}${path}`)}</loc>${lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;

/** Search engines take up to 50,000 addresses per sitemap file; a shop above this gets an index. */
export const SITEMAP_PAGE_SIZE = 45_000;

/**
 * The sitemap file at `name` ("sitemap.xml" or "sitemap-<n>.xml"), or null when there is none.
 * Up to SITEMAP_PAGE_SIZE addresses: sitemap.xml lists them. More: sitemap.xml is an index of
 * sitemap-1.xml, sitemap-2.xml, ...
 */
export function sitemapFile(siteUrl: string, entries: SitemapEntry[], name: string): string | null {
  const pages = Math.ceil(entries.length / SITEMAP_PAGE_SIZE);
  if (name === 'sitemap.xml') {
    if (pages <= 1) return sitemapXml(siteUrl, entries);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Array.from(
      { length: pages },
      (_, i) => `  <sitemap><loc>${escapeHtml(`${siteUrl}/sitemap-${i + 1}.xml`)}</loc></sitemap>`,
    ).join('\n')}\n</sitemapindex>\n`;
  }
  // "sitemap-3.xml" → 3. Matches "sitemap-3.xml"; rejects "sitemap-0.xml" and "sitemap-x.xml".
  // https://regex101.com/?flavor=javascript&regex=%5Esitemap-(%5B1-9%5D%5Cd*)%5C.xml%24&flags=&testString=sitemap-3.xml%0Asitemap-0.xml%0Asitemap-x.xml
  const n = Number(/^sitemap-([1-9]\d*)\.xml$/.exec(name)?.[1] ?? 0);
  if (!n || pages <= 1 || n > pages) return null;
  return sitemapXml(siteUrl, entries.slice((n - 1) * SITEMAP_PAGE_SIZE, n * SITEMAP_PAGE_SIZE));
}

/** The id of the script tag that carries the shop's data into the page (read by api.ts). */
export const STOREFRONT_DATA_ID = 'storefront-data';

/**
 * Above this the data is left out and the page fetches it as before: search engines read only
 * the first 2 MB of a page, and the readable content and links must come first.
 */
const MAX_EMBEDDED = 600_000;

/**
 * One page for the Worker: the matching public page, or the app shell with the right head, and
 * the HTTP status (404 for an address with no page). The shop's data rides along in the page so
 * the app draws the shop at once instead of waiting for a second request.
 */
/**
 * The links every page ends with (as plain HTML, so crawlers find every section from any page),
 * and "Powered by" (always, whatever the plan). Its words and address are the platform's
 * (platform_settings); a shop can't change where it points.
 */
export function footerHtml(site: Storefront, shop?: ShopTag): string {
  const links: [string, string][] = [['/', 'Home'], ['/shop', 'Shop'], ['/articles', 'Guides'], ['/contact', 'Contact'], ['/sitemap', 'Site map']];
  // Always shown, whatever the plan (owner's rule, 2026-12-03).
  const powered = shop?.platformUrl?.startsWith('https://')
    ? `<p><a href="${escapeHtml(shop.platformUrl)}">Powered by ${escapeHtml(shop.platformName || shop.platformUrl.slice('https://'.length))}</a></p>`
    : '';
  return `<footer><nav aria-label="${escapeHtml(site.business.name)}">${list(links.map(([href, label]) => `<li><a href="${href}">${label}</a></li>`))}</nav>${powered}</footer>`;
}

export function renderRoute(template: string, site: Storefront, siteUrl: string, pathname: string, shop: ShopTag, extras: RouteExtras = {}): { html: string; status: number } {
  let parts: string[];
  try {
    parts = pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  } catch {
    // A broken address such as /%E0 is no page, not a server error.
    parts = ['%'];
  }
  const key = parts.join('/');
  const page = shopPages(site).find(([p]) => p.join('/') === key);
  const meta = metaForRoute(parts, site, siteUrl, extras);
  const content = `${page?.[1] ?? ''}${footerHtml(site, shop)}`;
  let html = pageHtml(template, meta, site, siteUrl, content, { indexable: !site.seo?.hideFromSearch, shop, shareImage: extras.shareImage });
  const data = safeJson(site);
  if (data.length <= MAX_EMBEDDED) {
    html = html.replace('</body>', `<script id="${STOREFRONT_DATA_ID}" type="application/json">${data}</script>\n  </body>`);
  }
  return { html, status: meta.notFound ? 404 : 200 };
}

/**
 * Every page search engines may list, for sitemap.xml: the public pages (none with noindex),
 * plus each running campaign's own page. Guides carry their publish date; other pages have no
 * date the shop keeps, so none is made up.
 */
export function publicPaths(site: Storefront, siteUrl: string, campaigns: LandingCampaign[] = []): SitemapEntry[] {
  if (site.seo?.hideFromSearch) return [];
  const dates = new Map(site.articles.map((a) => [`/articles/${a.slug}`, a.publishedAt?.slice(0, 10) ?? null]));
  const pages = shopPages(site)
    .map(([parts]) => metaForRoute(parts, site, siteUrl))
    .filter((m) => !m.noindex && !m.notFound)
    .map((m) => ({ path: m.path, lastmod: dates.get(m.path) ?? null }));
  const offers = campaigns
    .filter((c) => c.landing)
    .map((c) => ({ path: `/promotions/${c.landing}` }));
  return [...pages, ...offers];
}
