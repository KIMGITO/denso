// Link-preview pictures. Every picture a shop uploads is stored as WebP, and WhatsApp (and some
// other apps) show no picture at all for a WebP og:image. So a page's og:image points at
// /share-image/<bucket>/<path> on the shop's own address, and this route fetches that public
// storage file and has Cloudflare turn it into a 1200 x 630 JPEG.
//
// The conversion needs Image Transformations switched on for the zone (Cloudflare dashboard >
// Images > Transformations). Without it Cloudflare returns the original file, so the preview is
// no worse than before. Only public buckets of the shop's own storage are served, so the
// route can't be used to fetch anything else.

/** Public storage buckets whose pictures may be shared. */
const SHARE_BUCKETS = new Set(['product-images', 'business-logos', 'website-media']);

export const SHARE_IMAGE_PREFIX = '/share-image/';
export const SHARE_IMAGE_WIDTH = 1200;
export const SHARE_IMAGE_HEIGHT = 630;
const JPEG_QUALITY = 82;
const ONE_DAY_SECONDS = 86400;
/** A bucket and at least one path part. */
const MIN_PARTS = 2;
const NOT_FOUND = 404;
const BAD_GATEWAY = 502;

const PUBLIC_PATH = '/storage/v1/object/public/';

// Trailing slashes on the storage address: "https://x.supabase.co//" -> "https://x.supabase.co"; "https://x.supabase.co" is left as is.
// https://regex101.com/?regex=%5C%2F%2B%24&testString=https%3A%2F%2Fx.supabase.co%2F%2F
const TRAILING_SLASHES = /\/+$/;
// Where a query or fragment starts: splits "a/b.webp?x=1" at "?"; "a/b.webp" has no match.
// https://regex101.com/?regex=%5B%3F%23%5D&testString=a%2Fb.webp%3Fx%3D1
const QUERY_START = /[?#]/;
// One path part of letters, digits and . _ ~ % -: matches "1796_IMG-01.webp", rejects "a b" and "x?y".
// https://regex101.com/?regex=%5E%5BA-Za-z0-9._~%25-%5D%2B%24&testString=1796_IMG-01.webp
const PATH_PART = /^[A-Za-z0-9._~%-]+$/;

const storageBase = (supabaseUrl: string) => `${supabaseUrl.replace(TRAILING_SLASHES, '')}${PUBLIC_PATH}`;

/** "<bucket>/<path>" in a shareable bucket: no empty parts, no "." or "..", only path characters. */
function shareable(rest: string): boolean {
  const parts = rest.split('/');
  return SHARE_BUCKETS.has(parts[0])
    && parts.length >= MIN_PARTS
    && parts.every((p) => p !== '.' && p !== '..' && PATH_PART.test(p));
}

/**
 * The share address for a picture, or null when it isn't a public storage picture this route
 * serves (a picture elsewhere is used as it is).
 */
export function shareImagePath(imageUrl: string, supabaseUrl: string): string | null {
  if (!supabaseUrl) return null;
  const base = storageBase(supabaseUrl);
  if (!imageUrl.startsWith(base)) return null;
  const rest = imageUrl.slice(base.length).split(QUERY_START)[0];
  return shareable(rest) ? `${SHARE_IMAGE_PREFIX}${rest}` : null;
}

interface ImageFetchInit {
  cf: { image: Record<string, string | number>; cacheEverything: boolean; cacheTtl: number };
}

/** Serves /share-image/<bucket>/<path>: the stored picture as a 1200 x 630 JPEG. */
export async function shareImageResponse(pathname: string, supabaseUrl: string): Promise<Response> {
  const rest = pathname.slice(SHARE_IMAGE_PREFIX.length);
  if (!supabaseUrl || !shareable(rest)) return new Response('Not found', { status: NOT_FOUND });
  const init: ImageFetchInit = {
    cf: {
      image: { format: 'jpeg', width: SHARE_IMAGE_WIDTH, height: SHARE_IMAGE_HEIGHT, fit: 'cover', quality: JPEG_QUALITY },
      cacheEverything: true,
      cacheTtl: ONE_DAY_SECONDS,
    },
  };
  let res: Response;
  try {
    res = await fetch(`${storageBase(supabaseUrl)}${rest}`, init as unknown as RequestInit);
  } catch {
    return new Response('Picture not reachable', { status: BAD_GATEWAY });
  }
  if (!res.ok) return new Response('Not found', { status: NOT_FOUND });
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', `public, max-age=${ONE_DAY_SECONDS}`);
  out.headers.set('X-Content-Type-Options', 'nosniff');
  out.headers.delete('Set-Cookie');
  return out;
}
