// Website > Search engines: how the shop shows on Google and when its link is shared. Saved in the
// draft like every other part, and checked by the database (fn_valid_seo, 20261226001).
//   Home page: title, description, sharing picture, and separate sharing words.
//   Each page: its own title and description (else made from product, category and page names,
//   website/src/seo.ts). Private pages (cart, account) never take one.
//   Who can find it: hide from search engines; be listed in the platform's shop directory.
//   Verification codes from Google Search Console and Bing Webmaster Tools.
//   Keywords: a note for whoever writes the words; search engines don't read a keyword tag.
// Below it, Get found (SearchDiscovery) works on the live website.
import { useEffect, useMemo, useState } from 'react';
import { Save, Trash2, Undo2 } from 'lucide-react';
import UnifiedUploader from '../../components/shared/UnifiedUploader';
import SearchableDropdown from '../../components/SearchableDropdown';
import { Field, TextInput } from '../../components/shared/Input';
import { Switch } from '../../components/shared/Switch';
import { Checkbox } from '../../components/shared/Checkbox';
import { getSupabase } from '../../services/supabaseClient';
import type { ShopSeo, Storefront } from '../../../website/src/api';
import { categoryPaths, productPaths } from '../../../website/src/seo';
import { INFO_PAGES } from '../../../website/src/infoPages';
import { cardClass, hintClass, inputClass, labelClass, primaryClass, ScreenHeading, secondaryClass, useLocalPart, useSaveToDraft } from './ui';
import { useWebsiteDraft } from './useWebsiteDraft';
import { useBusinessStore } from '../../stores/businessStore';
import SearchDiscovery from './SearchDiscovery';

// The longest each may be (the database refuses longer, fn_valid_seo).
const TITLE_MAX = 70;
const DESCRIPTION_MAX = 170;
const SOCIAL_DESCRIPTION_MAX = 200;
const KEYWORDS_MAX = 300;
const LIMITS = { title: TITLE_MAX, description: DESCRIPTION_MAX, socialDescription: SOCIAL_DESCRIPTION_MAX, keywords: KEYWORDS_MAX };
// Search results show about this much before cutting off.
const TITLE_SHOWN = 60;
const DESCRIPTION_SHOWN = 155;
const SHOWN = { title: TITLE_SHOWN, description: DESCRIPTION_SHOWN };
const DESCRIPTION_ROWS = 3;
const SHARE_ASPECT = 1.91;
const SHARE_WIDTH = 1200;

// The code in a pasted Google tag. Matches '<meta name="google-site-verification" content="abc_123" />' → "abc_123"; rejects "abc_123" (already bare).
// https://regex101.com/?flavor=javascript&regex=content%3D%22(%5B%5E%22%5D%2B)%22&flags=&testString=%3Cmeta%20name%3D%22google-site-verification%22%20content%3D%22abc_123%22%20%2F%3E%0Aabc_123
const TAG_CONTENT = /content="([^"]+)"/;
// A Google code: letters, digits, _ and -. Matches "abcDEF123_-xyz"; rejects "abc def".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9_-%5D%7B10%2C100%7D%24&flags=&testString=abcDEF123_-xyz%0Aabc%20def
const GOOGLE_CODE = /^[A-Za-z0-9_-]{10,100}$/;
// A Bing code: 32 hex digits. Matches "0123456789ABCDEF0123456789ABCDEF"; rejects "xyz".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Fa-f0-9%5D%7B32%7D%24&flags=&testString=0123456789ABCDEF0123456789ABCDEF%0Axyz
const BING_CODE = /^[A-Fa-f0-9]{32}$/;

/** People paste the whole tag; keep only the code. */
const codeOf = (pasted: string) => (TAG_CONTENT.exec(pasted)?.[1] ?? pasted).trim();

const cut = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** Every public page that can have its own words, from the live shop (the same addresses search engines see). */
function usePublicPages(businessId: string | null): { id: string; label: string; sublabel: string }[] {
  const [site, setSite] = useState<Storefront | null>(null);
  useEffect(() => {
    if (!businessId) return;
    let alive = true;
    (async () => {
      const { data } = await getSupabase().from('businesses').select('website_slug').eq('id', businessId).maybeSingle();
      if (!data?.website_slug) return;
      const { data: shop } = await getSupabase().rpc('get_public_storefront', { p_slug: data.website_slug });
      if (alive) setSite((shop as Storefront | null) ?? null);
    })();
    return () => { alive = false; };
  }, [businessId]);
  return useMemo(() => {
    const fixed = [
      { id: '/shop', label: 'Shop', sublabel: '/shop' },
      { id: '/articles', label: 'Guides', sublabel: '/articles' },
      { id: '/contact', label: 'Contact', sublabel: '/contact' },
      { id: '/reviews', label: 'Reviews', sublabel: '/reviews' },
      ...INFO_PAGES.map((p) => ({ id: p.path, label: p.label, sublabel: p.path })),
    ];
    if (!site) return fixed;
    const products = Array.from(productPaths(site.products)).map(([id, path]) => ({
      id: path, label: site.products.find((p) => p.id === id)?.name ?? path, sublabel: path,
    }));
    const categories = Array.from(categoryPaths(site.products)).map(([path, name]) => ({ id: path, label: `${name} (category)`, sublabel: path }));
    const articles = site.articles.map((a) => ({ id: `/articles/${a.slug}`, label: `${a.title} (guide)`, sublabel: `/articles/${a.slug}` }));
    return [...fixed, ...categories, ...products, ...articles];
  }, [site]);
}

/** Drops empty words so the saved settings hold only what the owner typed. */
function tidy(seo: ShopSeo): ShopSeo | null {
  const out: ShopSeo = {};
  const textKeys = ['title', 'description', 'socialTitle', 'socialDescription', 'keywords'] as const;
  textKeys.forEach((k) => {
    const v = seo[k]?.trim();
    if (v) out[k] = v;
  });
  if (seo.shareImage) out.shareImage = seo.shareImage;
  if (seo.hideFromSearch) out.hideFromSearch = true;
  if (seo.listInDirectory) out.listInDirectory = true;
  const google = codeOf(seo.googleVerification ?? '');
  const bing = codeOf(seo.bingVerification ?? '');
  if (google) out.googleVerification = google;
  if (bing) out.bingVerification = bing;
  const pages = Object.fromEntries(Object.entries(seo.pages ?? {})
    .map(([path, p]) => [path, Object.fromEntries(Object.entries(p).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v!.trim()]))])
    .filter(([, p]) => Object.keys(p as object).length));
  if (Object.keys(pages).length) out.pages = pages;
  return Object.keys(out).length ? out : null;
}

export default function SeoScreen() {
  const part = useLocalPart('seo');
  const brand = useWebsiteDraft((s) => s.draft!.document.brand);
  const busy = useWebsiteDraft((s) => s.busy);
  const businessId = useWebsiteDraft((s) => s.businessId);
  const liveHidden = useWebsiteDraft((s) => !!s.draft?.document.seo?.hideFromSearch);
  const name = useBusinessStore((s) => s.businesses.find((b) => b.id === s.activeBusinessId)?.name ?? 'Your shop');
  const save = useSaveToDraft();
  const seo: ShopSeo = part.value ?? {};
  const set = (patch: Partial<ShopSeo>) => part.setValue({ ...seo, ...patch });
  const pages = usePublicPages(businessId);
  const [pagePath, setPagePath] = useState('');

  // The same fallbacks as website/src/seo.ts homeMeta.
  const autoTitle = `${name} | Order online`;
  const autoDescription = brand.description || brand.tagline || `Order from ${name} online. Pay with M-Pesa and get delivery or pick up in store.`;
  const title = seo.title?.trim() || autoTitle;
  const description = seo.description?.trim() || autoDescription;
  const google = codeOf(seo.googleVerification ?? '');
  const bing = codeOf(seo.bingVerification ?? '');
  const codesOk = (!google || GOOGLE_CODE.test(google)) && (!bing || BING_CODE.test(bing));
  const ownPages = Object.entries(seo.pages ?? {});
  const setPage = (path: string, patch: { title?: string; description?: string }) =>
    set({ pages: { ...(seo.pages ?? {}), [path]: { ...(seo.pages?.[path] ?? {}), ...patch } } });
  const dropPage = (path: string) => {
    const { [path]: _gone, ...rest } = seo.pages ?? {};
    set({ pages: rest });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={async (e) => { e.preventDefault(); if (codesOk) await save({ seo: tidy(seo) }, 'Search engine settings'); }} className="space-y-4">
        <ScreenHeading
          title="Search engines"
          actions={part.dirty && (
            <>
              <button type="button" className={secondaryClass} onClick={part.reset}><Undo2 size={15} /> Undo changes</button>
              <button type="submit" className={primaryClass} disabled={busy !== null || !codesOk}><Save size={16} /> Save to draft</button>
            </>
          )}
        >
          How your website appears on Google and when its link is shared. Every page gets a title and description from its name; change any of them here.
        </ScreenHeading>

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <section className={`${cardClass} space-y-3`}>
            <h3 className="font-semibold text-app-text">Home page</h3>
            <Field label="Title" hint={`Name the business and what it offers. Empty uses "${autoTitle}". ${seo.title?.length ?? 0} of ${LIMITS.title} letters${(seo.title?.length ?? 0) > SHOWN.title ? '; search results may cut the end off' : ''}.`}>
              <TextInput maxLength={LIMITS.title} value={seo.title ?? ''} placeholder={autoTitle} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <label className={labelClass}>
              Description
              <span className={hintClass}>One or two sentences: what you sell, where, and why order from you. {seo.description?.length ?? 0} of {LIMITS.description} letters.</span>
              <textarea rows={DESCRIPTION_ROWS} maxLength={LIMITS.description} value={seo.description ?? ''} placeholder={autoDescription} onChange={(e) => set({ description: e.target.value })} className={`${inputClass} mt-1`} />
            </label>
            <div className="flex items-center gap-3">
              <div className="aspect-[1.91/1] w-32 shrink-0 overflow-hidden rounded-lg border border-app-border bg-app-bg">
                {seo.shareImage && <img src={seo.shareImage} alt="" className="size-full object-cover" />}
              </div>
              <div>
                <p className="text-sm font-medium text-app-text">Sharing picture</p>
                <p className="text-xs text-app-text-muted">Shown when the link is shared on WhatsApp or social media. Wide, about 1200 by 630. Without one, your logo is used.</p>
                <div className="mt-1.5 flex gap-2">
                  <UnifiedUploader allowedTypes={['image']} bucketName="business-logos" cropAspect={SHARE_ASPECT} outputWidth={SHARE_WIDTH} title="Sharing picture" buttonText={seo.shareImage ? 'Change' : 'Upload'} onUploadSuccess={(url) => set({ shareImage: url })} />
                  {seo.shareImage && <button type="button" className={secondaryClass} onClick={() => set({ shareImage: undefined })}>Remove</button>}
                </div>
              </div>
            </div>
            <Field label="Sharing title" hint="Used when the link is shared, if different from the search title.">
              <TextInput maxLength={LIMITS.title} value={seo.socialTitle ?? ''} placeholder={title} onChange={(e) => set({ socialTitle: e.target.value })} />
            </Field>
            <Field label="Sharing words" hint="One line shown under the shared link.">
              <TextInput maxLength={LIMITS.socialDescription} value={seo.socialDescription ?? ''} placeholder={description} onChange={(e) => set({ socialDescription: e.target.value })} />
            </Field>
            <Field label="Words customers search for (a note)" hint="For whoever writes your page text: use these words in titles, descriptions and product text. Search engines don't read a keyword list.">
              <TextInput maxLength={LIMITS.keywords} value={seo.keywords ?? ''} placeholder="e.g. fresh milk Thika, farm eggs delivery" onChange={(e) => set({ keywords: e.target.value })} />
            </Field>
          </section>

          <div className="space-y-4">
            <section className={`${cardClass} space-y-1`} aria-label="How it may look in search results">
              <p className="text-xs text-app-text-muted">How it may look in search results</p>
              <p className="text-lg leading-snug text-blue-700 dark:text-blue-400">{cut(title, SHOWN.title)}</p>
              <p className="text-sm text-app-text-muted">{cut(description, SHOWN.description)}</p>
            </section>

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold text-app-text">Who can find it</h3>
              <Switch
                checked={!seo.hideFromSearch}
                onChange={(on) => set({ hideFromSearch: !on })}
                label="Show on Google and other search engines"
                description="Off: every page asks search engines not to list it, and the sitemap is empty. Customers with the link can still order."
              />
              <Checkbox
                checked={!!seo.listInDirectory}
                onChange={(v) => set({ listInDirectory: v })}
                label="List my shop in the platform's shop directory"
                description="Your name, what you sell and your town, with a link to your website. Your website is found on its own either way."
              />
            </section>

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold text-app-text">Verification codes</h3>
              <p className="text-xs text-app-text-muted">From Google Search Console or Bing Webmaster Tools, choose the "HTML tag" method and paste the tag or just its code. Publish, then press Verify there.</p>
              <Field label="Google" error={google && !GOOGLE_CODE.test(google) ? 'That is not a Google code.' : undefined}>
                <TextInput value={seo.googleVerification ?? ''} placeholder='<meta name="google-site-verification" content="...">' onChange={(e) => set({ googleVerification: e.target.value })} />
              </Field>
              <Field label="Bing" error={bing && !BING_CODE.test(bing) ? 'A Bing code is 32 letters and numbers (0-9, A-F).' : undefined}>
                <TextInput value={seo.bingVerification ?? ''} placeholder='<meta name="msvalidate.01" content="...">' onChange={(e) => set({ bingVerification: e.target.value })} />
              </Field>
            </section>
          </div>
        </div>

        <section className={`${cardClass} space-y-3`}>
          <h3 className="font-semibold text-app-text">Each page</h3>
          <p className="text-sm text-app-text-muted">Pages not listed here use their names, e.g. "Fresh Milk | {name}". Give a page its own words when the automatic ones don't say enough.</p>
          <div className="max-w-md">
            <SearchableDropdown
              items={pages.filter((p) => !seo.pages?.[p.id])}
              selectedValue={pagePath}
              onChange={(path) => { setPage(path, {}); setPagePath(''); }}
              placeholder="Choose a page"
              searchPlaceholder="Search pages and products"
            />
          </div>
          {ownPages.length > 0 && (
            <ul className="space-y-3">
              {ownPages.map(([path, own]) => (
                <li key={path} className="rounded-lg border border-app-border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm text-app-text break-all">{path}</span>
                    <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-red-500" onClick={() => dropPage(path)}><Trash2 size={14} /> Use automatic</button>
                  </div>
                  <TextInput maxLength={LIMITS.title} value={own.title ?? ''} placeholder="Title" aria-label={`Title for ${path}`} onChange={(e) => setPage(path, { title: e.target.value })} />
                  <TextInput maxLength={LIMITS.description} value={own.description ?? ''} placeholder="Description" aria-label={`Description for ${path}`} onChange={(e) => setPage(path, { description: e.target.value })} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </form>

      {businessId && <SearchDiscovery businessId={businessId} hidden={liveHidden} />}
    </div>
  );
}
