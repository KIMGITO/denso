// Website product options (20261231089, docs/superpowers/specs/2026-12-31-saved-items-and-product-options-design.md).
// Products with the same website group (case and outer spaces ignored) show as one item with a
// button per option. Each option stays its own product: its own price, stock, picture and page.
import type { Product } from './api';

/** One card's worth: the option the card shows and opens, plus every option in its group. */
export interface ShopItem extends Product {
  /** Every option, sorted by price then label. Just this product when it isn't grouped. */
  options: Product[];
  /** True when the options' prices differ and the price shown is the lowest, so it reads "from". */
  fromPrice: boolean;
}

const groupKey = (product: Product): string | null => {
  const key = product.group?.trim().toLowerCase();
  return key ? key : null;
};

/** A card that asks first ("Choose size"): a group with options, or a product sold in packs. */
export const needsChoice = (item: ShopItem): boolean => item.options.length > 1 || item.options.some((o) => !!o.packs?.length);

/** The label on an option's button. */
export const optionLabel = (product: Product): string => product.option?.trim() || product.name;

const byPriceThenLabel = (a: Product, b: Product) => a.price - b.price || optionLabel(a).localeCompare(optionLabel(b));

function makeItem(options: Product[], shown?: Product): ShopItem {
  const sorted = [...options].sort(byPriceThenLabel);
  const first = sorted[0];
  const pick = shown ?? sorted.find((o) => o.inStock) ?? first;
  if (sorted.length === 1) return { ...pick, options: sorted, fromPrice: false };
  return {
    ...pick,
    name: first.group?.trim() || pick.name,
    image: pick.image ?? sorted.find((o) => o.image)?.image ?? null,
    inStock: sorted.some((o) => o.inStock),
    category: first.category,
    // An offer only when the option shown has one, so the card never borrows another's offer.
    wasPrice: pick.wasPrice ?? null,
    options: sorted,
    // "from" only when the price shown is the lowest; otherwise the plain price of the option shown.
    fromPrice: pick.price === first.price && sorted.some((o) => o.price !== first.price),
  };
}

/** The sorted options of a product's group: just the product when it isn't grouped. */
export function groupOptions(product: Product, products: Product[]): Product[] {
  const key = groupKey(product);
  if (!key) return [product];
  const options = products.filter((p) => groupKey(p) === key);
  return (options.some((o) => o.id === product.id) ? options : [product, ...options]).sort(byPriceThenLabel);
}

/** The product list as cards: groups folded, each in the place its first product had. */
export function foldProducts(products: Product[]): ShopItem[] {
  const groups = new Map<string, Product[]>();
  const order: (Product | string)[] = [];
  for (const product of products) {
    const key = groupKey(product);
    if (!key) { order.push(product); continue; }
    const list = groups.get(key);
    if (list) list.push(product);
    else { groups.set(key, [product]); order.push(key); }
  }
  return order.map((entry) => (typeof entry === 'string' ? makeItem(groups.get(entry)!) : makeItem([entry])));
}

/** The card for one named product (a picture spot, an advert): its group, showing that product. */
export function foldFor(product: Product, products: Product[]): ShopItem {
  return makeItem(groupOptions(product, products), product);
}

/** Search on a card: its name, the group name, or any option's name or label. */
export function matchesSearch(item: ShopItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.name, ...item.options.flatMap((o) => [o.name, o.option ?? ''])].some((text) => text.toLowerCase().includes(q));
}

/** Cards for a slice of the shop (a category, "in stock", the first 12): one per group, in the
 *  slice's order, each holding every option of its group from the whole shop. With `keepNamed`
 *  (adverts, offers, picks, recently viewed) a card shows the option the list named, not the cheapest. */
export function cardsFor(list: Product[], all: Product[], keepNamed = false): ShopItem[] {
  const seen = new Set<string>();
  const cards: ShopItem[] = [];
  for (const product of list) {
    const key = groupKey(product);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    cards.push(key ? makeItem(groupOptions(product, all), keepNamed ? product : undefined) : makeItem([product]));
  }
  return cards;
}

/** Whether two products are the same card: same group, or the same product when ungrouped. */
export function sameGroup(a: Product, b: Product): boolean {
  const key = groupKey(a);
  return key ? key === groupKey(b) : a.id === b.id;
}
