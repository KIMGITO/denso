// Plain facts about a typed web address, for the address and email screens (no network).

/** Two-part endings where the domain a person buys has three parts (kitchen.co.ke). */
const TWO_PART_ENDINGS = new Set([
  'co.ke', 'or.ke', 'ac.ke', 'go.ke', 'ne.ke', 'sc.ke', 'me.ke', 'info.ke', 'mobi.ke',
  'co.ug', 'or.ug', 'co.tz', 'or.tz', 'co.rw', 'co.za', 'org.za', 'com.ng', 'com.gh',
  'co.uk', 'org.uk', 'com.au', 'co.in', 'co.nz',
]);

// A typed address down to its host. Matches the "https://" in "https://shop.co.ke/x"; nothing in "shop.co.ke".
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z%5D%2B%3A%5C%2F%5C%2F&flags=i&testString=https%3A%2F%2Fshop.co.ke%2Fx%0Ashop.co.ke
const SCHEME = /^[a-z]+:\/\//i;
// A trailing dot (a fully written DNS name). Matches the "." at the end of "shop.co.ke."; nothing in "shop.co.ke".
// https://regex101.com/?flavor=javascript&regex=%5C.%24&flags=&testString=shop.co.ke.%0Ashop.co.ke
const TRAILING_DOT = /\.$/;
/** Parts in a bought domain: "kitchen.com" has 2; "kitchen.co.ke" has 3. */
const PLAIN_DOMAIN_PARTS = 2;
const TWO_PART_ENDING_DOMAIN_PARTS = 3;

/** "HTTPS://Shop.Example.co.ke/home" → "shop.example.co.ke" (the database cleans it the same way). */
export function cleanHostname(typed: string): string {
  return typed.trim().toLowerCase().replace(SCHEME, '').split('/')[0].split(':')[0].replace(TRAILING_DOT, '');
}

/** The domain the person bought: "shop.kitchen.co.ke" → "kitchen.co.ke", "www.kitchen.com" → "kitchen.com". */
export function registeredDomain(hostname: string): string {
  const parts = cleanHostname(hostname).split('.').filter(Boolean);
  const lastTwo = parts.slice(-PLAIN_DOMAIN_PARTS).join('.');
  return parts.slice(-(TWO_PART_ENDINGS.has(lastTwo) ? TWO_PART_ENDING_DOMAIN_PARTS : PLAIN_DOMAIN_PARTS)).join('.');
}

/**
 * The bare domain itself (kitchen.com, kitchen.co.ke), not a name under it. Many domain companies
 * can't point a bare domain with a CNAME record: it needs "CNAME flattening", ALIAS or ANAME.
 */
export const isApexHost = (hostname: string) => {
  const clean = cleanHostname(hostname);
  return clean !== '' && clean === registeredDomain(clean);
};

/** The usual pair: www.<domain> for a bare domain, the bare domain for www.<domain>. */
export function partnerHost(hostname: string): string | null {
  const clean = cleanHostname(hostname);
  if (isApexHost(clean)) return `www.${clean}`;
  if (clean.startsWith('www.') && isApexHost(clean.slice('www.'.length))) return clean.slice('www.'.length);
  return null;
}

/**
 * A DNS name as most domain companies want it typed: without the domain, which they add themselves.
 * "www.kitchen.co.ke" in kitchen.co.ke → "www"; the domain itself → "@"; a name outside it stays whole.
 */
export function shortName(name: string, domain: string): string {
  const n = cleanHostname(name);
  const d = cleanHostname(domain);
  if (!d || n === d) return '@';
  return n.endsWith(`.${d}`) ? n.slice(0, -(d.length + 1)) : n;
}

/**
 * A non-main branch lives inside the company's website (20261231001). Its link is the company
 * address with the branch picked; null for the main branch (it is the address itself) or when the
 * branch has no store key or the company has no address yet.
 */
export function branchLink(info: { is_main?: boolean; company_home?: string | null; store_key?: string | null }): string | null {
  if (info.is_main !== false || !info.company_home || !info.store_key) return null;
  return `https://${info.company_home}/?store=${info.store_key}`;
}
