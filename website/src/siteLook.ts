// Site look: the shape of the home banner, the advert cards and the footer, chosen once per site in
// the app (Website > Content) and stored in website_settings.look (checked by fn_valid_site_look).
// Plain data and functions only, because the staff app imports this file too.
// The bottom bar of the footer (copyright, Terms, Privacy, version, Powered by) is NOT part of the
// look: nothing here can hide, move or replace it.

export type ArrowStyle = 'round' | 'square' | 'pill' | 'bar' | 'none';
export type MarkerStyle = 'dots' | 'lines' | 'numbers' | 'none';
export type MarkerPlace = 'under' | 'inside';
export type Corners = 'rounded' | 'slight' | 'square';
export type Motion = 'slide' | 'fade' | 'none';
export type JumpStyle = 'notch' | 'plain' | 'none';
export type BannerWidth = 'inset' | 'full';
export interface BannerLook { arrows: ArrowStyle; markers: MarkerStyle; markerPlace: MarkerPlace; corners: Corners; motion: Motion; jump: JumpStyle; width: BannerWidth }

export type CardHeight = 'short' | 'standard' | 'tall';
export type ButtonLook = 'pill' | 'square' | 'link';
export interface CardLook { height: CardHeight; corners: Corners; button: ButtonLook }

export type FooterLayout = 'columns' | 'centred' | 'light' | 'bigname';
export type FooterBackground = 'dark' | 'light' | 'page';
export type FooterSource = 'shop' | 'care' | 'account' | 'company' | 'own';
export interface FooterLink { label: string; href: string }
export interface FooterColumn { source: FooterSource; title?: string; hidden?: boolean; links?: FooterLink[] }
export interface FooterContact { phone: boolean; whatsapp: boolean; email: boolean; address: boolean; hours: boolean; rating: boolean }
export interface FooterLook { layout: FooterLayout; background: FooterBackground; columns: FooterColumn[]; contact: FooterContact; social: boolean; about?: string }

export interface SiteLook { banner: BannerLook; cards: CardLook; footer: FooterLook }

export const LOOK_LIMITS = { columns: 4, links: 8, linkLabel: 30, columnTitle: 30, about: 200, href: 300 } as const;

type Opts<T extends object> = { [K in keyof T]: { value: T[K]; label: string }[] };

/** Choices in the app's words. The first of each list is the default. */
export const LOOK_OPTIONS: { banner: Opts<BannerLook>; cards: Opts<CardLook>; footer: { layout: { value: FooterLayout; label: string }[]; background: { value: FooterBackground; label: string }[] } } = {
  banner: {
    arrows: [{ value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }, { value: 'pill', label: 'Pill' }, { value: 'bar', label: 'Thin bars' }, { value: 'none', label: 'None' }],
    markers: [{ value: 'dots', label: 'Dots' }, { value: 'lines', label: 'Lines' }, { value: 'numbers', label: 'Numbers' }, { value: 'none', label: 'None' }],
    markerPlace: [{ value: 'under', label: 'Under the banner' }, { value: 'inside', label: 'Inside at the bottom' }],
    corners: [{ value: 'rounded', label: 'Rounded' }, { value: 'slight', label: 'Slightly rounded' }, { value: 'square', label: 'Square' }],
    motion: [{ value: 'slide', label: 'Slide' }, { value: 'fade', label: 'Fade' }, { value: 'none', label: 'None' }],
    jump: [{ value: 'notch', label: 'Notch' }, { value: 'plain', label: 'Plain button' }, { value: 'none', label: 'None' }],
    width: [{ value: 'inset', label: 'Inside margins' }, { value: 'full', label: 'Full width' }],
  },
  cards: {
    height: [{ value: 'short', label: 'Short' }, { value: 'standard', label: 'Standard' }, { value: 'tall', label: 'Tall' }],
    corners: [{ value: 'rounded', label: 'Rounded' }, { value: 'slight', label: 'Slightly rounded' }, { value: 'square', label: 'Square' }],
    button: [{ value: 'pill', label: 'Pill' }, { value: 'square', label: 'Square' }, { value: 'link', label: 'Text link' }],
  },
  footer: {
    layout: [{ value: 'columns', label: 'Columns on dark band' }, { value: 'centred', label: 'Centred' }, { value: 'light', label: 'Light with dividers' }, { value: 'bigname', label: 'Big name' }],
    background: [{ value: 'dark', label: 'Dark brand band' }, { value: 'light', label: 'Light' }, { value: 'page', label: 'Page colour' }],
  },
};

const BUILT_IN_COLUMNS: FooterColumn[] = [{ source: 'shop' }, { source: 'care' }, { source: 'account' }, { source: 'company' }];
const ALL_ON: FooterContact = { phone: true, whatsapp: true, email: true, address: true, hours: true, rating: true };

/** Today's look, exactly. Sites on the "original" design use it. */
export const ORIGINAL_LOOK: SiteLook = {
  // Today's banner has no markers, so the original look has none either.
  banner: { arrows: 'round', markers: 'none', markerPlace: 'under', corners: 'rounded', motion: 'slide', jump: 'notch', width: 'inset' },
  cards: { height: 'standard', corners: 'rounded', button: 'pill' },
  footer: { layout: 'columns', background: 'dark', columns: BUILT_IN_COLUMNS.map((c) => ({ ...c })), contact: { ...ALL_ON }, social: false },
};

const mk = (
  banner: Partial<BannerLook>, cards: Partial<CardLook>,
  footer: Partial<Pick<FooterLook, 'layout' | 'background'>>,
): SiteLook => ({
  banner: { ...ORIGINAL_LOOK.banner, ...banner },
  cards: { ...ORIGINAL_LOOK.cards, ...cards },
  footer: { ...ORIGINAL_LOOK.footer, columns: BUILT_IN_COLUMNS.map((c) => ({ ...c })), contact: { ...ALL_ON }, social: true, ...footer },
});

/** Hand-picked whole looks that go well together. Not every combination: only these. */
export const STARTING_LOOKS: readonly SiteLook[] = [
  ORIGINAL_LOOK,
  mk({ arrows: 'square', markers: 'lines', corners: 'slight', motion: 'fade' }, { height: 'tall', corners: 'slight', button: 'square' }, { layout: 'light', background: 'light' }),
  mk({ arrows: 'pill', markers: 'numbers', markerPlace: 'inside', corners: 'square', width: 'full' }, { height: 'short', corners: 'square', button: 'link' }, { layout: 'bigname', background: 'dark' }),
  mk({ arrows: 'bar', markers: 'dots', markerPlace: 'inside', corners: 'slight', jump: 'plain' }, { height: 'standard', corners: 'slight', button: 'pill' }, { layout: 'centred', background: 'page' }),
  mk({ arrows: 'round', markers: 'lines', corners: 'rounded', motion: 'fade', jump: 'none' }, { height: 'tall', corners: 'rounded', button: 'link' }, { layout: 'centred', background: 'dark' }),
  mk({ arrows: 'square', markers: 'numbers', corners: 'square', width: 'full', jump: 'plain' }, { height: 'short', corners: 'square', button: 'square' }, { layout: 'columns', background: 'light' }),
  mk({ arrows: 'none', markers: 'dots', markerPlace: 'inside', corners: 'rounded', motion: 'fade' }, { height: 'standard', corners: 'rounded', button: 'square' }, { layout: 'light', background: 'page' }),
  mk({ arrows: 'pill', markers: 'lines', markerPlace: 'inside', corners: 'slight', motion: 'slide', jump: 'none' }, { height: 'tall', corners: 'slight', button: 'pill' }, { layout: 'bigname', background: 'page' }),
];

/**
 * The header-to-footer look each design ships with, so choosing a design sets the whole site
 * (banner, advert cards, footer) and not only type and colour. A shop's own saved look wins.
 * The original design keeps today's look. Keys are the design ids in engine/presets.ts.
 */
export const PRESET_LOOKS: Readonly<Record<string, SiteLook>> = {
  original: ORIGINAL_LOOK,
  premium: mk({ arrows: 'square', markers: 'lines', corners: 'slight', motion: 'fade', jump: 'plain' }, { height: 'tall', corners: 'slight', button: 'square' }, { layout: 'light', background: 'light' }),
  friendly: mk({ arrows: 'round', markers: 'dots', corners: 'rounded' }, { height: 'standard', corners: 'rounded', button: 'pill' }, { layout: 'columns', background: 'dark' }),
  bold: mk({ arrows: 'pill', markers: 'numbers', markerPlace: 'inside', corners: 'square', width: 'full' }, { height: 'short', corners: 'square', button: 'square' }, { layout: 'bigname', background: 'dark' }),
  classic: mk({ arrows: 'square', markers: 'dots', corners: 'slight', jump: 'plain' }, { height: 'standard', corners: 'slight', button: 'square' }, { layout: 'columns', background: 'light' }),
  minimal: mk({ arrows: 'none', markers: 'lines', corners: 'square', motion: 'fade', jump: 'none', width: 'full' }, { height: 'tall', corners: 'square', button: 'link' }, { layout: 'light', background: 'page' }),
  natural: mk({ arrows: 'round', markers: 'dots', markerPlace: 'inside', corners: 'rounded', motion: 'fade' }, { height: 'standard', corners: 'rounded', button: 'pill' }, { layout: 'centred', background: 'page' }),
  technical: mk({ arrows: 'square', markers: 'numbers', corners: 'square', jump: 'plain' }, { height: 'short', corners: 'square', button: 'square' }, { layout: 'columns', background: 'dark' }),
  playful: mk({ arrows: 'pill', markers: 'dots', corners: 'rounded', jump: 'notch' }, { height: 'standard', corners: 'rounded', button: 'pill' }, { layout: 'centred', background: 'dark' }),
  fresh: mk({ arrows: 'round', markers: 'dots', corners: 'rounded' }, { height: 'short', corners: 'rounded', button: 'pill' }, { layout: 'columns', background: 'dark' }),
  editorial: mk({ arrows: 'bar', markers: 'lines', markerPlace: 'inside', corners: 'square', width: 'full', jump: 'none' }, { height: 'tall', corners: 'square', button: 'link' }, { layout: 'bigname', background: 'page' }),
  care: mk({ arrows: 'round', markers: 'dots', corners: 'rounded', motion: 'fade' }, { height: 'standard', corners: 'rounded', button: 'pill' }, { layout: 'columns', background: 'light' }),
  workshop: mk({ arrows: 'square', markers: 'numbers', corners: 'square', width: 'full', jump: 'plain' }, { height: 'short', corners: 'square', button: 'square' }, { layout: 'columns', background: 'dark' }),
  bistro: mk({ arrows: 'round', markers: 'dots', markerPlace: 'inside', corners: 'slight', motion: 'fade' }, { height: 'standard', corners: 'slight', button: 'pill' }, { layout: 'centred', background: 'dark' }),
  boutique: mk({ arrows: 'bar', markers: 'lines', markerPlace: 'inside', corners: 'square', motion: 'fade', jump: 'none', width: 'full' }, { height: 'tall', corners: 'square', button: 'square' }, { layout: 'bigname', background: 'light' }),
  streetwear: mk({ arrows: 'square', markers: 'numbers', markerPlace: 'inside', corners: 'square', width: 'full', jump: 'plain' }, { height: 'tall', corners: 'square', button: 'square' }, { layout: 'bigname', background: 'dark' }),
  luxe: mk({ arrows: 'none', markers: 'lines', corners: 'square', motion: 'fade', jump: 'none' }, { height: 'tall', corners: 'square', button: 'link' }, { layout: 'centred', background: 'dark' }),
  wellness: mk({ arrows: 'round', markers: 'dots', corners: 'rounded', motion: 'fade', jump: 'none' }, { height: 'standard', corners: 'rounded', button: 'pill' }, { layout: 'centred', background: 'page' }),
  heritage: mk({ arrows: 'square', markers: 'dots', corners: 'slight', jump: 'plain' }, { height: 'standard', corners: 'slight', button: 'square' }, { layout: 'columns', background: 'dark' }),
  marketplace: mk({ arrows: 'pill', markers: 'dots', corners: 'slight', width: 'full' }, { height: 'short', corners: 'slight', button: 'pill' }, { layout: 'columns', background: 'dark' }),
};

/** The same seed always gives the same starting look. */
export function startingLook(seed: number): SiteLook {
  const n = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  return STARTING_LOOKS[n % STARTING_LOOKS.length];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function pick<T extends string>(raw: unknown, options: { value: T }[], fallback: T): T {
  return options.some((o) => o.value === raw) ? (raw as T) : fallback;
}

/** Same rule as the database (fn_valid_link): a page on this site, or a secure web address. */
const PAGE_LINK = /^\/([A-Za-z0-9_~%+=&?.#-][A-Za-z0-9/_~%+=&?.#-]*)?$/;
const SECURE_LINK = /^https:\/\/[A-Za-z0-9.-]+(\/[^\s<>"']*)?$/;
export function safeFooterHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const href = raw.trim();
  return href.length <= LOOK_LIMITS.href && (PAGE_LINK.test(href) || SECURE_LINK.test(href)) ? href : null;
}

const SOURCES: FooterSource[] = ['shop', 'care', 'account', 'company', 'own'];

function safeColumns(raw: unknown, fallback: FooterColumn[]): FooterColumn[] {
  if (!Array.isArray(raw)) return fallback;
  const out: FooterColumn[] = [];
  for (const c of raw) {
    if (out.length >= LOOK_LIMITS.columns) break;
    if (!isObj(c) || !SOURCES.includes(c.source as FooterSource)) continue;
    const col: FooterColumn = { source: c.source as FooterSource };
    if (typeof c.title === 'string' && c.title.trim()) col.title = c.title.trim().slice(0, LOOK_LIMITS.columnTitle);
    if (c.hidden === true) col.hidden = true;
    if (col.source === 'own' && Array.isArray(c.links)) {
      const links: FooterLink[] = [];
      for (const l of c.links) {
        if (links.length >= LOOK_LIMITS.links) break;
        if (!isObj(l)) continue;
        const label = typeof l.label === 'string' ? l.label.trim().slice(0, LOOK_LIMITS.linkLabel) : '';
        const href = safeFooterHref(l.href);
        if (label && href) links.push({ label, href });
      }
      col.links = links;
    }
    out.push(col);
  }
  return out;
}

/** Whatever was saved, made safe: known values only, limits applied, anything else takes the fallback's value. */
export function safeLook(raw: unknown, fallback: SiteLook): SiteLook {
  const r = isObj(raw) ? raw : {};
  const b = isObj(r.banner) ? r.banner : {};
  const c = isObj(r.cards) ? r.cards : {};
  const f = isObj(r.footer) ? r.footer : {};
  const ct = isObj(f.contact) ? f.contact : {};
  const fb = fallback.banner, fc = fallback.cards, ff = fallback.footer;
  const o = LOOK_OPTIONS;
  const flag = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const footer: FooterLook = {
    layout: pick(f.layout, o.footer.layout, ff.layout),
    background: pick(f.background, o.footer.background, ff.background),
    columns: safeColumns(f.columns, ff.columns),
    contact: {
      phone: flag(ct.phone, ff.contact.phone), whatsapp: flag(ct.whatsapp, ff.contact.whatsapp), email: flag(ct.email, ff.contact.email),
      address: flag(ct.address, ff.contact.address), hours: flag(ct.hours, ff.contact.hours), rating: flag(ct.rating, ff.contact.rating),
    },
    social: flag(f.social, ff.social),
  };
  const about = typeof f.about === 'string' ? f.about.trim().slice(0, LOOK_LIMITS.about) : f.about === undefined ? ff.about : undefined;
  if (about) footer.about = about;
  return {
    banner: {
      arrows: pick(b.arrows, o.banner.arrows, fb.arrows), markers: pick(b.markers, o.banner.markers, fb.markers),
      markerPlace: pick(b.markerPlace, o.banner.markerPlace, fb.markerPlace), corners: pick(b.corners, o.banner.corners, fb.corners),
      motion: pick(b.motion, o.banner.motion, fb.motion), jump: pick(b.jump, o.banner.jump, fb.jump), width: pick(b.width, o.banner.width, fb.width),
    },
    cards: { height: pick(c.height, o.cards.height, fc.height), corners: pick(c.corners, o.cards.corners, fc.corners), button: pick(c.button, o.cards.button, fc.button) },
    footer,
  };
}

/** The look a site uses: its saved one, else the chosen design's look, else a starting look from the seed. */
export function siteLookFor(saved: unknown, seed: number | undefined, designPreset: string | undefined): SiteLook {
  const base = (designPreset && PRESET_LOOKS[designPreset]) || startingLook(seed ?? 0);
  return isObj(saved) ? safeLook(saved, base) : base;
}
