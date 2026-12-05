// The launch checks (is the live website reachable and readable by search engines?) and the
// IndexNow submission. Both read the website at its home address, the same as a crawler would.
import { type Db, FETCH_TIMEOUT_MS, HTTP_ACCEPTED, HTTP_FORBIDDEN, HTTP_OK, HTTP_REDIRECT_FIRST, HTTP_REDIRECT_LAST, HTTP_TOO_MANY, HTTP_UNPROCESSABLE } from "./shared.ts";

const INDEXNOW_API = "https://api.indexnow.org/indexnow";
/** IndexNow takes up to 10,000 addresses per call. */
const INDEXNOW_MAX = 10000;
/** Search engines read the first 2 MB of a page; so do the checks. */
const MAX_PAGE_BYTES = 2_000_000;

// The address in each <loc>. Matches "<loc>https://a.test/x</loc>" → "https://a.test/x"; rejects "<url>https://a.test/</url>".
// https://regex101.com/?flavor=javascript&regex=%3Cloc%3E(%5B%5E%3C%5D%2B)%3C%5C%2Floc%3E&flags=g&testString=%3Cloc%3Ehttps%3A%2F%2Fa.test%2Fx%3C%2Floc%3E%0A%3Curl%3Ehttps%3A%2F%2Fa.test%2F%3C%2Furl%3E
const LOC = /<loc>([^<]+)<\/loc>/g;
// An escaped ampersand in XML. Matches the "&amp;" in "a&amp;b"; nothing in "a&b".
// https://regex101.com/?flavor=javascript&regex=%26amp%3B&flags=g&testString=a%26amp%3Bb%0Aa%26b
const XML_AMP = /&amp;/g;
// The page's canonical address. Matches '<link rel="canonical" href="https://a.test/" />' → "https://a.test/"; rejects '<link rel="icon" href="/x.png" />'.
// https://regex101.com/?flavor=javascript&regex=%3Clink%20rel%3D%22canonical%22%20href%3D%22(%5B%5E%22%5D%2B)%22&flags=&testString=%3Clink%20rel%3D%22canonical%22%20href%3D%22https%3A%2F%2Fa.test%2F%22%20%2F%3E%0A%3Clink%20rel%3D%22icon%22%20href%3D%22%2Fx.png%22%20%2F%3E
const CANONICAL = /<link rel="canonical" href="([^"]+)"/;
// The robots meta tag's words. Matches '<meta name="robots" content="noindex, nofollow" />' → "noindex, nofollow"; rejects '<meta name="description" content="x" />'.
// https://regex101.com/?flavor=javascript&regex=%3Cmeta%20name%3D%22robots%22%20content%3D%22(%5B%5E%22%5D%2B)%22&flags=&testString=%3Cmeta%20name%3D%22robots%22%20content%3D%22noindex%2C%20nofollow%22%20%2F%3E%0A%3Cmeta%20name%3D%22description%22%20content%3D%22x%22%20%2F%3E
const ROBOTS_META = /<meta name="robots" content="([^"]+)"/;
// "Don't list this page". Matches "noindex, nofollow"; rejects "index, follow".
// https://regex101.com/?flavor=javascript&regex=noindex&flags=&testString=noindex%2C%20nofollow%0Aindex%2C%20follow
const NOINDEX = /noindex/;
// A sitemap that lists other sitemaps. Matches '<sitemapindex xmlns="x">'; rejects "<urlset>".
// https://regex101.com/?flavor=javascript&regex=%3Csitemapindex&flags=&testString=%3Csitemapindex%20xmlns%3D%22x%22%3E%0A%3Curlset%3E
const SITEMAP_INDEX = /<sitemapindex/;
// A robots.txt line that shuts the whole site. Matches "Disallow: /"; rejects "Disallow: /search".
// https://regex101.com/?flavor=javascript&regex=%5EDisallow%3A%20%5C%2F%5Cs*%24&flags=m&testString=Disallow%3A%20%2F%0ADisallow%3A%20%2Fsearch
const DISALLOW_ALL = /^Disallow: \/\s*$/m;

interface Probe {
  status: number;
  location: string | null;
  body: string;
  error?: string;
}

/** One fetch for the checks: never follows redirects, never throws. */
async function probe(url: string): Promise<Probe> {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { "User-Agent": "DensoLaunchCheck/1.0" } });
    const body = res.status === HTTP_OK ? (await res.text()).slice(0, MAX_PAGE_BYTES) : "";
    return { status: res.status, location: res.headers.get("location"), body };
  } catch (err) {
    return { status: 0, location: null, body: "", error: (err as Error).message };
  }
}

const answered = (p: Probe) => (p.status ? String(p.status) : p.error ?? "nothing");

/** Every <loc> in a sitemap. */
export const sitemapLocs = (xml: string) => Array.from(xml.matchAll(LOC), (m) => m[1].replace(XML_AMP, "&"));

/** Every page address of the website: its sitemap, or each file of a sitemap index. */
async function allPages(base: string, sitemap: Probe): Promise<string[]> {
  const locs = sitemapLocs(sitemap.body);
  if (!SITEMAP_INDEX.test(sitemap.body)) return locs;
  const files = await Promise.all(locs.filter((l) => l.startsWith(`${base}/`)).map((l) => probe(l)));
  return files.flatMap((f) => sitemapLocs(f.body));
}

export interface Check {
  id: "https" | "http_redirect" | "canonical" | "indexable" | "robots" | "sitemap";
  ok: boolean;
  detail: string;
}

function sitemapCheck(home: string, sitemap: Probe, locs: string[], foreign: string[]): Check {
  if (sitemap.status !== HTTP_OK) return { id: "sitemap", ok: false, detail: `sitemap.xml answered ${answered(sitemap)}.` };
  if (foreign.length) return { id: "sitemap", ok: false, detail: `${foreign.length} addresses in the sitemap are not on ${home}.` };
  return { id: "sitemap", ok: locs.length > 0, detail: `sitemap.xml lists ${locs.length} pages.` };
}

/**
 * The launch checks on the live website, at its home address. Each says pass or fail with what
 * was seen, so the owner and support see the same thing. Nothing is assumed.
 */
export async function launchCheck(home: string): Promise<Check[]> {
  const base = `https://${home}`;
  const [page, robots, sitemap, plain] = await Promise.all([
    probe(`${base}/`), probe(`${base}/robots.txt`), probe(`${base}/sitemap.xml`), probe(`http://${home}/`),
  ]);
  const canonical = CANONICAL.exec(page.body)?.[1] ?? null;
  const noindex = NOINDEX.test(ROBOTS_META.exec(page.body)?.[1] ?? "");
  const locs = await allPages(base, sitemap);
  const foreign = locs.filter((l) => !l.startsWith(`${base}/`));
  const redirected = plain.status >= HTTP_REDIRECT_FIRST && plain.status <= HTTP_REDIRECT_LAST;
  return [
    { id: "https", ok: page.status === HTTP_OK, detail: page.status === HTTP_OK ? `${base} opens over HTTPS.` : `${base} answered ${answered(page)}.` },
    {
      id: "http_redirect",
      ok: redirected && (plain.location ?? "").startsWith("https://"),
      detail: plain.location ? `http:// sends visitors to ${plain.location}.` : `http:// answered ${answered(plain)}.`,
    },
    {
      id: "canonical",
      ok: canonical === `${base}/`,
      detail: canonical ? `The home page names ${canonical} as its address.` : "The home page names no address (canonical).",
    },
    {
      id: "indexable",
      ok: page.status === HTTP_OK && !noindex,
      detail: noindex ? "The page asks search engines not to list it." : "Search engines may list the page.",
    },
    {
      id: "robots",
      ok: robots.status === HTTP_OK && robots.body.includes(`Sitemap: ${base}/sitemap.xml`) && !DISALLOW_ALL.test(robots.body),
      detail: robots.status === HTTP_OK ? "robots.txt allows search engines and names the sitemap." : `robots.txt answered ${answered(robots)}.`,
    },
    sitemapCheck(home, sitemap, locs, foreign),
  ];
}

const INDEXNOW_PROBLEMS: Record<number, string> = {
  [HTTP_FORBIDDEN]: "IndexNow could not read the key file on the website.",
  [HTTP_UNPROCESSABLE]: "IndexNow says some pages are not on this address.",
  [HTTP_TOO_MANY]: "Sent too often. Try again tomorrow.",
};

/** Posts the pages to IndexNow. 200 and 202 both mean received; anything else is an error with its reason. */
async function postIndexNow(home: string, key: string, urls: string[]): Promise<string | null> {
  try {
    const res = await fetch(INDEXNOW_API, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: home, key, keyLocation: `https://${home}/${key}.txt`, urlList: urls }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status === HTTP_OK || res.status === HTTP_ACCEPTED) return null;
    return INDEXNOW_PROBLEMS[res.status] ?? `IndexNow answered ${res.status}.`;
  } catch (err) {
    return `IndexNow could not be reached: ${(err as Error).message}`;
  }
}

export interface IndexNowResult {
  ok: boolean;
  detail: string;
  urls: number;
}

/** Reads the sitemap and posts its pages to IndexNow. `sent` is false when there was nothing to send. No record is kept here. */
async function sendSitemap(home: string, key: string): Promise<IndexNowResult & { sent: boolean }> {
  const base = `https://${home}`;
  const sitemap = await probe(`${base}/sitemap.xml`);
  if (sitemap.status !== HTTP_OK) return { ok: false, detail: "The sitemap could not be read. Run the launch checks first.", urls: 0, sent: false };
  const urls = (await allPages(base, sitemap)).filter((u) => u.startsWith(`${base}/`)).slice(0, INDEXNOW_MAX);
  if (!urls.length) return { ok: false, detail: "The sitemap lists no pages yet.", urls: 0, sent: false };
  const failure = await postIndexNow(home, key, urls);
  return { ok: !failure, detail: failure ?? `${urls.length} pages sent.`, urls: urls.length, sent: true };
}

/**
 * Sends the website's sitemap addresses to IndexNow (Bing, Yandex and others; Google does not
 * take IndexNow) and records the answer. "Submitted" only: it never says a page is listed.
 */
export async function indexNow(admin: Db, businessId: string, home: string, key: string): Promise<IndexNowResult> {
  const { sent, ...result } = await sendSitemap(home, key);
  if (!sent) return result;
  const { error } = await admin.from("website_search_status").upsert({
    business_id: businessId, hostname: home, engine: "indexnow", status: result.ok ? "submitted" : "error",
    detail: result.detail, urls: result.urls, updated_at: new Date().toISOString(),
  });
  if (error) console.error("[website-domain] indexnow status", error.message);
  return result;
}

/** The same for the platform's own address (Console > Settings > Get found); recorded in platform_search_status. */
export async function platformIndexNow(admin: Db, home: string, key: string): Promise<IndexNowResult> {
  const { sent, ...result } = await sendSitemap(home, key);
  if (!sent) return result;
  const { error } = await admin.from("platform_search_status").upsert({
    engine: "indexnow", status: result.ok ? "submitted" : "error", detail: result.detail, urls: result.urls, updated_at: new Date().toISOString(),
  });
  if (error) console.error("[website-domain] platform indexnow status", error.message);
  return result;
}
