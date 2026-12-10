// The home page composition: which sections a shop's home page shows, in what order, in which
// variant, and with which words for its headings. Pure data so the app's Homepage builder (and its
// preview) uses the same rules as the website.
//
// Order of choice: a saved arrangement (Homepage builder, validated by normaliseHome), else the
// arrangement for the shop's industry, adjusted for its personality. Shops on the "original"
// design keep the arrangement every shop had before brands existed.
import type { Industry, PublicBrand } from './brand';
import { presetFor } from './tokens';

export type SectionKind =
  | 'hero' | 'categories' | 'adverts' | 'strip' | 'strip2' | 'promotions' | 'offers' | 'products'
  | 'reviewed' | 'aisles' | 'story' | 'trust' | 'testimonials' | 'recent' | 'guides' | 'visit' | 'contact'
  | 'occasions' | 'countdown' | 'brands' | 'faq' | 'video';

/** The ways a row of products can look: the first four are the original ones. */
const PRODUCT_LOOKS = ['carousel', 'grid', 'list', 'spotlight', 'mosaic', 'duo', 'trio', 'bigtwo', 'strip', 'pricetiles'] as const;

/** Looks for rows of products with no picture spots (a row per category, recently viewed). */
const ROW_LOOKS = ['carousel', 'grid', 'list', 'mosaic', 'duo', 'trio', 'bigtwo', 'strip', 'pricetiles'] as const;

/** Each section's ways of looking, the first being its default. */

export const SECTION_VARIANTS: Record<SectionKind, readonly string[]> = {
  hero: ['carousel', 'statement', 'banner', 'overlay', 'collage', 'mirror', 'film', 'duo', 'trio', 'colourband'],
  categories: ['circles', 'tiles', 'chips', 'photos', 'mosaic', 'rows', 'wide', 'pillpics', 'squares', 'cover'],
  adverts: ['posters', 'pairs', 'trio', 'feature', 'mosaic', 'stack', 'swipe', 'oneatatime', 'wide'],
  strip: ['bar'],
  strip2: ['bar'],
  promotions: ['codes'],
  offers: PRODUCT_LOOKS,
  products: PRODUCT_LOOKS,
  reviewed: PRODUCT_LOOKS,
  aisles: ROW_LOOKS,
  story: ['split', 'centred', 'reverse', 'band', 'quote', 'stacked', 'columns', 'film', 'card'],
  trust: ['boxes'],
  testimonials: ['quotes', 'people', 'slider', 'grid', 'wall', 'big', 'compact', 'summary', 'swipe'],
  recent: ROW_LOOKS,
  guides: ['cards', 'list', 'feature', 'tiles', 'swipe', 'compact', 'mosaic', 'duo', 'text'],
  visit: ['card'],
  contact: ['band'],
  occasions: ['tiles', 'circles', 'chips', 'cards', 'rows'],
  countdown: ['banner', 'split', 'card'],
  brands: ['row', 'grid', 'names'],
  faq: ['list', 'columns', 'cards'],
  video: ['wide', 'split'],
};

/** Names and one-line explanations for the Homepage builder. */
export const SECTION_INFO: Record<SectionKind, { label: string; hint: string }> = {
  hero: { label: 'Opening banner', hint: 'The first thing visitors see.' },
  categories: { label: 'Categories', hint: 'Links to each kind of product.' },
  adverts: { label: 'Advert cards', hint: 'Up to six picture cards with a link.' },
  strip: { label: 'Offer bar', hint: 'A thin full-width bar: your first bar advert.' },
  strip2: { label: 'Second offer bar', hint: 'Your second bar advert, further down.' },
  promotions: { label: 'Promo codes', hint: 'Codes you chose to show on the website.' },
  offers: { label: 'Offers', hint: 'Products with a lower price than before.' },
  products: { label: 'Products', hint: 'Your products, in stock first.' },
  reviewed: { label: 'Most reviewed', hint: 'Products customers reviewed most.' },
  aisles: { label: 'A row per category', hint: 'Your biggest categories, one row each.' },
  story: { label: 'Your story', hint: 'Your story or mission from the Brand screen.' },
  trust: { label: 'Why buy here', hint: 'Payment, delivery, guarantee and contact.' },
  testimonials: { label: 'Customer reviews', hint: 'What customers said about you.' },
  recent: { label: 'Recently viewed', hint: 'What this visitor looked at before.' },
  guides: { label: 'Guides', hint: 'Your latest three articles.' },
  visit: { label: 'Visit us', hint: 'Address, map link and opening hours.' },
  contact: { label: 'Contact band', hint: 'WhatsApp, call and order tracking.' },
  occasions: { label: 'Shop by need or occasion', hint: 'Tiles such as "Braai night" or "Back to school", each with a picture and a link.' },
  countdown: { label: 'Countdown deal', hint: 'One product with a running clock to the end of the deal.' },
  brands: { label: 'Brands and suppliers', hint: 'A row of the brands or suppliers you stock.' },
  faq: { label: 'Questions and answers', hint: 'Your answers to what customers ask most.' },
  video: { label: 'Video', hint: 'A video of your shop or products.' },
};

export const VARIANT_LABELS: Record<string, string> = {
  carousel: 'Sliding row', statement: 'Statement with picture', banner: 'Words on brand colour',
  circles: 'Round pictures', tiles: 'Picture tiles', chips: 'Name buttons', grid: 'Grid',
  list: 'Compact list', split: 'Words and picture', centred: 'Centred words', posters: 'Cards', bar: 'Bar', codes: 'Codes',
  boxes: 'Boxes', quotes: 'Quotes', cards: 'Cards', card: 'Card', band: 'Band',
  overlay: 'Words over a big picture', collage: 'Words and three pictures', photos: 'Tall picture cards',
  quote: 'Mission as a big quote', stacked: 'Picture above words', wall: 'Two big quotes', big: 'One big, two small', compact: 'Compact list', summary: 'Score with quotes', text: 'Words only',
  row: 'One row', names: 'Names only', columns: 'Two columns',
  spotlight: 'One large, four small', mosaic: 'Big picture and small ones', duo: 'Two large', trio: 'Three large',
  bigtwo: 'One tall, two small', strip: 'Small cards, two rows', pricetiles: 'Picture tiles with price',
  mirror: 'Picture left, words right', reverse: 'Words left, picture right', film: 'Full picture, words low', colourband: 'Colour band with picture',
  rows: 'Rows with a picture', wide: 'Wide picture cards', pillpics: 'Buttons with a small picture',
  squares: 'Square cards', cover: 'One large, the rest small',
  pairs: 'Two across', feature: 'One large first', stack: 'One under another', swipe: 'Swipe row', oneatatime: 'One at a time', people: 'Customer cards', slider: 'One review at a time',
};

/** One entry of a section the owner writes: an occasion tile, a brand, a question. */
export interface HomeItem { label: string; text?: string; href?: string; image?: string; product?: string }

/** Most entries a section keeps, and the longest label and text. */
export const MAX_ITEMS = 8;
const MAX_LABEL = 40;
const MAX_TEXT = 500;
/** Kinds the owner fills with their own entries. */
export const ITEM_KINDS: readonly SectionKind[] = ['occasions', 'brands', 'faq'];
// A page on this site or an https address: matches "/shop?offers=1" and "https://x.co/a", rejects "//evil.test" and "javascript:x".
// https://regex101.com/?regex=%5E%28%5C%2F%28%5B%5E%2F%5Cs%5D%5B%5E%5Cs%3C%3E%22%5D*%29%3F%7Chttps%3A%5C%2F%5C%2F%5B%5E%5Cs%3C%3E%22%5D%2B%29%24&testString=%2Fshop%3Foffers%3D1
const ITEM_LINK = /^(\/([^/\s][^\s<>"]*)?|https:\/\/[^\s<>"]+)$/;
const MAX_LINK = 300;
// A deal end as the editor saves it: matches "2026-12-24T18:00" and "2026-12-24T18:00:00.000Z", rejects "tomorrow".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7DT%5Cd%7B2%7D%3A%5Cd%7B2%7D%28%3A%5Cd%7B2%7D%28%5C.%5Cd%2B%29%3FZ%3F%29%3F%24&testString=2026-12-24T18%3A00
const DEAL_END = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?Z?)?$/;

/** Entries made safe: text trimmed and cut, links and pictures only when well formed. */
export function normaliseItems(saved: unknown): HomeItem[] {
  if (!Array.isArray(saved)) return [];
  const out: HomeItem[] = [];
  for (const raw of saved.slice(0, MAX_ITEMS)) {
    if (!raw || typeof raw !== 'object') continue;
    const { label, text, href, image, product } = raw as Record<string, unknown>;
    if (typeof label !== 'string' || !label.trim()) continue;
    const item: HomeItem = { label: label.trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL) };
    if (typeof text === 'string' && text.trim()) item.text = text.trim().slice(0, MAX_TEXT);
    if (typeof href === 'string' && href.length <= MAX_LINK && ITEM_LINK.test(href)) item.href = href;
    if (typeof image === 'string' && image.length <= MAX_PICK_URL && PICTURE_URL.test(image)) item.image = image;
    if (typeof product === 'string' && PRODUCT_ID.test(product)) item.product = product;
    out.push(item);
  }
  return out;
}

/** A product chosen for one picture spot, with the photo to show (default: the product's own). */
export interface SpotPick { product: string; image?: string }

/**
 * Looks that have named picture spots the owner fills with products. Other looks fill their
 * pictures by themselves. Names are the owner's words in the Homepage builder.
 */
export const SPOT_NAMES: Record<string, readonly string[]> = {
  'hero:collage': ['Tall picture', 'Top small', 'Bottom small'],
  'hero:duo': ['Left picture', 'Right picture'],
  'hero:trio': ['Left picture', 'Middle picture', 'Right picture'],
  'hero:statement': ['Picture'], 'hero:overlay': ['Picture'], 'hero:mirror': ['Picture'], 'hero:film': ['Picture'], 'hero:colourband': ['Picture'],
  'products:spotlight': ['Large', 'Small 1', 'Small 2', 'Small 3', 'Small 4'],
  'products:mosaic': ['Big picture', 'Small 1', 'Small 2', 'Small 3', 'Small 4'],
  'products:duo': ['Left', 'Right'],
  'products:trio': ['Left', 'Middle', 'Right'],
  'products:bigtwo': ['Tall', 'Top small', 'Bottom small'],
};
for (const kind of ['offers', 'reviewed'] as const) {
  for (const look of ['spotlight', 'mosaic', 'duo', 'trio', 'bigtwo']) SPOT_NAMES[`${kind}:${look}`] = SPOT_NAMES[`products:${look}`];
}

/** The spots a section's look has (none: the website fills them). */
export const spotNames = (kind: SectionKind, variant: string): readonly string[] => SPOT_NAMES[`${kind}:${variant}`] ?? [];

/** Most picks kept for a section: more than any look has spots. */
export const MAX_PICKS = 8;
const MAX_PICK_URL = 1000;

// A product id as the database writes it: matches "0076ed74-e09c-4565-aae8-83538cc1c630", rejects "abc" and "../x".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&testString=0076ed74-e09c-4565-aae8-83538cc1c630
const PRODUCT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// A picture address: matches "https://x.co/a.webp", rejects "javascript:x" and "http://x.co/a.png".
// https://regex101.com/?regex=%5Ehttps%3A%5C%2F%5C%2F%5B%5E%5Cs%3C%3E%22%5D%2B%24&testString=https%3A%2F%2Fx.co%2Fa.webp
const PICTURE_URL = /^https:\/\/[^\s<>"]+$/;

/** Picks made safe: only real product ids and https pictures, at most MAX_PICKS, empty spots kept as gaps. */
export function normalisePicks(saved: unknown): (SpotPick | null)[] {
  if (!Array.isArray(saved)) return [];
  return saved.slice(0, MAX_PICKS).map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const { product, image } = raw as Record<string, unknown>;
    if (typeof product !== 'string' || !PRODUCT_ID.test(product)) return null;
    const pick: SpotPick = { product };
    if (typeof image === 'string' && image.length <= MAX_PICK_URL && PICTURE_URL.test(image)) pick.image = image;
    return pick;
  });
}

export const SECTION_KINDS = Object.keys(SECTION_VARIANTS) as SectionKind[];
export const HOME_LIMITS = { sections: SECTION_KINDS.length, title: 60 } as const;

/** One section as saved by the Homepage builder. */
export interface HomeSection {
  kind: SectionKind;
  variant?: string;
  /** A heading in the shop's own words; missing = the heading for its industry. */
  title?: string;
  hidden?: boolean;
  /** Products chosen for the look's picture spots, in spot order (null = the website chooses). */
  picks?: (SpotPick | null)[];
  /** The owner's own entries (occasions, brands, questions). */
  items?: HomeItem[];
  /** When a countdown deal ends, local time "2026-12-24T18:00". */
  endsAt?: string;
  /** An https address of the video. */
  video?: string;
}

/** A section ready to draw: variant and heading settled. */
export interface ResolvedSection {
  kind: SectionKind;
  variant: string;
  title: string;
  picks: (SpotPick | null)[];
  items: HomeItem[];
  endsAt?: string;
  video?: string;
  /** Space above: 'lg' before a new part of the page, 'sm' between related rows. */
  gap: 'sm' | 'lg';
}

/** Headings in each industry's words. */
interface Words {
  categories: string; offers: string; products: string; reviewed: string; story: string;
  testimonials: string; recent: string; guides: string; visit: string; contact: string;
  occasions: string; countdown: string; brands: string; faq: string; video: string;
}

const SHOP_WORDS: Words = {
  categories: 'Shop by category', offers: 'Offers', products: 'Our products', reviewed: 'Most reviewed',
  story: 'About us', testimonials: 'What customers say', recent: 'Recently viewed', guides: 'Guides', visit: 'Visit us',
  contact: 'Order the way that suits you', occasions: 'Shop by occasion', countdown: 'Deal ends soon', brands: 'Brands we stock', faq: 'Questions and answers', video: 'See us in action',
};

const WORDS: Record<Industry, Words> = {
  food_grocery: { ...SHOP_WORDS, offers: 'This week\'s offers', products: 'Fresh picks' },
  restaurant: { ...SHOP_WORDS, categories: 'On the menu', offers: 'Specials', products: 'Menu favourites', reviewed: 'Customer favourites', visit: 'Find us' },
  beauty: { ...SHOP_WORDS, products: 'The collection', story: 'Our philosophy', guides: 'Beauty notes' },
  fashion: { ...SHOP_WORDS, categories: 'Shop the edit', products: 'New in', guides: 'Style notes' },
  electronics: { ...SHOP_WORDS, categories: 'Shop by department', offers: 'Deals', products: 'Popular now', guides: 'Buying guides' },
  pharmacy: { ...SHOP_WORDS, products: 'Everyday essentials', guides: 'Health notes' },
  hardware: { ...SHOP_WORDS, categories: 'Shop by department', products: 'Popular tools and supplies', guides: 'How-to guides' },
  professional_services: { ...SHOP_WORDS, categories: 'What we do', offers: 'Current offers', products: 'Our services', reviewed: 'Most requested', testimonials: 'What clients say', guides: 'Insights', visit: 'Our office', contact: 'Talk to us' },
  logistics: { ...SHOP_WORDS, categories: 'Services', offers: 'Current offers', products: 'Our services', reviewed: 'Most booked', testimonials: 'What clients say', guides: 'Shipping guides', visit: 'Our office', contact: 'Book or track a delivery' },
  general_retail: SHOP_WORDS,
  other: SHOP_WORDS,
};

/** The headings every shop had before brands existed, kept for the original design. */
const ORIGINAL_WORDS: Words = {
  categories: 'Top Picks by Category', offers: 'Exclusive Offers', products: 'Our Products', reviewed: 'Most Reviewed',
  story: 'About Us', testimonials: 'What Customers Say', recent: 'Recently Viewed', guides: 'Guides', visit: 'Visit Us',
  contact: 'Order the way that suits you', occasions: 'Shop by occasion', countdown: 'Deal ends soon', brands: 'Brands we stock', faq: 'Questions and answers', video: 'See us in action',
};

type Recipe = [SectionKind, string?][];

/** The arrangement every shop had before brands existed, section for section. */
const ORIGINAL: Recipe = [
  ['hero', 'carousel'], ['categories', 'circles'], ['adverts'], ['strip'], ['promotions'], ['offers', 'carousel'],
  ['products', 'carousel'], ['reviewed', 'carousel'], ['strip2'], ['aisles', 'carousel'], ['trust'], ['testimonials'],
  ['recent'], ['guides'], ['contact'],
];

/** A shop with many products: browse first, aisle by aisle. */
const STORE: Recipe = ORIGINAL;

/** Everyday food: offers and categories up front, quick rows, customer cards as proof. */
const MARKET: Recipe = [
  ['hero', 'carousel'], ['categories', 'circles'], ['promotions'], ['offers', 'carousel'], ['adverts'], ['strip'],
  ['products', 'grid'], ['reviewed', 'carousel'], ['strip2'], ['aisles', 'carousel'], ['trust'], ['testimonials', 'people'],
  ['recent'], ['guides'], ['contact'],
];

/** A shop that sells on looks and story: an editorial opening, fewer rows, the story near the top. */
const BOUTIQUE: Recipe = [
  ['hero', 'statement'], ['categories', 'photos'], ['products', 'grid'], ['story', 'split'], ['promotions'],
  ['offers', 'carousel'], ['adverts'], ['testimonials', 'slider'], ['guides'], ['trust'], ['recent'], ['contact'],
];

/** Fashion: one big picture, tall category cards, a featured piece, then the story. */
const LOOKBOOK: Recipe = [
  ['hero', 'overlay'], ['categories', 'photos'], ['products', 'spotlight'], ['offers', 'carousel'], ['story', 'split'],
  ['adverts'], ['promotions'], ['testimonials', 'people'], ['guides'], ['trust'], ['recent'], ['contact'],
];

/** A shop customers compare in: deals and departments first, many rows. */
const TECH: Recipe = [
  ['hero', 'carousel'], ['promotions'], ['offers', 'spotlight'], ['categories', 'tiles'], ['products', 'grid'],
  ['strip'], ['reviewed', 'carousel'], ['aisles', 'carousel'], ['trust'], ['guides'], ['testimonials', 'people'], ['recent'], ['contact'],
];

/** Health: calm, easy to scan, departments as tiles, quick re-ordering from a list. */
const CHEMIST: Recipe = [
  ['hero', 'carousel'], ['promotions'], ['categories', 'tiles'], ['offers', 'carousel'], ['products', 'grid'],
  ['aisles', 'list'], ['trust'], ['testimonials', 'people'], ['guides'], ['visit'], ['recent'], ['contact'],
];

/** Hardware: departments, deals, then dense lists for people who know what they want. */
const YARD: Recipe = [
  ['hero', 'carousel'], ['categories', 'tiles'], ['offers', 'grid'], ['promotions'], ['products', 'list'],
  ['strip'], ['aisles', 'list'], ['trust'], ['testimonials', 'people'], ['guides'], ['visit'], ['contact'],
];

/** A kitchen: the menu, today's specials, and where to find it. */
const KITCHEN: Recipe = [
  ['hero', 'collage'], ['promotions'], ['categories', 'chips'], ['products', 'spotlight'], ['offers', 'carousel'],
  ['story', 'split'], ['testimonials', 'slider'], ['visit'], ['contact'],
];

/** A firm that sells advice: who they are, what they do, proof, how to reach them. No delivery promises. */
const SERVICES: Recipe = [
  ['hero', 'banner'], ['story', 'centred'], ['products', 'grid'], ['promotions'], ['testimonials', 'slider'],
  ['guides'], ['visit'], ['contact'],
];

/** A delivery firm: as a services firm, plus the payment and delivery promises customers look for. */
const COURIER: Recipe = [
  ['hero', 'banner'], ['story', 'centred'], ['products', 'grid'], ['promotions'], ['trust'], ['testimonials', 'people'],
  ['guides'], ['visit'], ['contact'],
];

const RECIPES: Record<Industry, Recipe> = {
  food_grocery: MARKET, general_retail: STORE, pharmacy: CHEMIST, hardware: YARD, other: STORE,
  beauty: BOUTIQUE, fashion: LOOKBOOK, electronics: TECH, restaurant: KITCHEN,
  professional_services: SERVICES, logistics: COURIER,
};

/** Sections that start a new part of the page get more room above them. */
const LARGE_GAP = new Set<SectionKind>(['story', 'trust', 'testimonials', 'guides', 'visit', 'contact']);

const isKind = (k: unknown): k is SectionKind => typeof k === 'string' && Object.hasOwn(SECTION_VARIANTS, k);

/**
 * A saved arrangement made safe: unknown sections dropped, each section once, unknown variants
 * replaced by the default, headings trimmed and cut to length. [] when nothing usable was saved.
 */
export function normaliseHome(saved: unknown): HomeSection[] {
  if (!Array.isArray(saved)) return [];
  const seen = new Set<SectionKind>();
  const out: HomeSection[] = [];
  for (const raw of saved) {
    if (!raw || typeof raw !== 'object') continue;
    const { kind, variant, title, hidden, picks, items, endsAt, video } = raw as Record<string, unknown>;
    if (!isKind(kind) || seen.has(kind)) continue;
    seen.add(kind);
    const section: HomeSection = { kind };
    if (typeof variant === 'string' && SECTION_VARIANTS[kind].includes(variant)) section.variant = variant;
    if (typeof title === 'string' && title.trim()) section.title = title.trim().replace(/\s+/g, ' ').slice(0, HOME_LIMITS.title);
    if (hidden === true) section.hidden = true;
    const cleanPicks = normalisePicks(picks);
    if (cleanPicks.some((p) => p !== null)) section.picks = cleanPicks;
    const cleanItems = normaliseItems(items);
    if (cleanItems.length > 0) section.items = cleanItems;
    if (typeof endsAt === 'string' && DEAL_END.test(endsAt)) section.endsAt = endsAt;
    if (typeof video === 'string' && video.length <= MAX_PICK_URL && PICTURE_URL.test(video)) section.video = video;
    out.push(section);
  }
  return out;
}

/**
 * Each design's own picks of how a section looks, laid over the industry's arrangement so two
 * designs for the same business still differ. Only variants a section really has are applied.
 */
const DESIGN_VARIANTS: Partial<Record<string, Partial<Record<SectionKind, string>>>> = {
  boutique: { hero: 'overlay', categories: 'photos', products: 'grid', testimonials: 'slider', story: 'split' },
  streetwear: { hero: 'collage', categories: 'tiles', products: 'grid', story: 'band', testimonials: 'wall' },
  luxe: { hero: 'statement', categories: 'cover', products: 'spotlight', story: 'centred', testimonials: 'big' },
  wellness: { hero: 'banner', categories: 'circles', products: 'carousel', story: 'centred', testimonials: 'quotes' },
  heritage: { hero: 'banner', categories: 'rows', products: 'grid', story: 'quote', testimonials: 'slider' },
  marketplace: { hero: 'carousel', categories: 'tiles', products: 'carousel', offers: 'carousel', testimonials: 'compact' },
};

/** The arrangement this brand starts with, before anything is saved. */
export function defaultHome(brand: PublicBrand | undefined): HomeSection[] {
  const preset = presetFor(brand);
  if (preset === 'original') return ORIGINAL.map(([kind, variant]) => ({ kind, variant }));
  const industry = brand?.industry ?? 'general_retail';
  const recipe = RECIPES[industry] ?? STORE;
  // Quiet personalities show products as a calm grid; lively ones keep the sliding rows.
  const calm = preset === 'premium' || preset === 'minimal';
  const own = DESIGN_VARIANTS[preset] ?? {};
  return recipe.map(([kind, variant]) => {
    const pick = own[kind];
    if (pick && variant && SECTION_VARIANTS[kind].includes(pick)) return { kind, variant: pick };
    if (calm && (kind === 'products' || kind === 'offers') && variant) return { kind, variant: 'grid' };
    return { kind, variant };
  });
}

/** Headings for this brand: the original ones on the original design, else the industry's. */
export function sectionWords(brand: PublicBrand | undefined): Words {
  if (presetFor(brand) === 'original') return ORIGINAL_WORDS;
  return WORDS[brand?.industry ?? 'general_retail'] ?? SHOP_WORDS;
}

/** The sections to draw, in order, with variant, heading and spacing settled. */
export function composeHome(brand: PublicBrand | undefined, saved?: unknown): ResolvedSection[] {
  const chosen = normaliseHome(saved);
  const list = chosen.length > 0 ? chosen : defaultHome(brand);
  const words = sectionWords(brand) as unknown as Record<string, string>;
  return list
    .filter((s) => !s.hidden)
    .map((s) => ({
      kind: s.kind,
      variant: s.variant ?? SECTION_VARIANTS[s.kind][0],
      title: s.title ?? words[s.kind] ?? '',
      picks: s.picks ?? [],
      items: s.items ?? [],
      endsAt: s.endsAt,
      video: s.video,
      gap: LARGE_GAP.has(s.kind) ? 'lg' : 'sm',
    }));
}
