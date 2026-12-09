// Picture spots: a look with named spots (engine/layout.ts SPOT_NAMES) shows the products the
// owner picked, each with the photo the owner chose. Spots left empty are filled from the
// section's usual list, so a look is never short of pictures. Only this shop's own products
// are ever shown: a pick whose product is gone is simply ignored.
import type { Product } from '../api';
import type { SpotPick } from '../engine/layout';

/** The product picked for each spot, its photo swapped for the chosen one. null = nothing picked. */
export function pickedProducts(picks: readonly (SpotPick | null)[], products: readonly Product[]): (Product | null)[] {
  return picks.map((pick) => {
    if (!pick) return null;
    const product = products.find((p) => p.id === pick.product);
    return product ? { ...product, image: pick.image ?? product.image } : null;
  });
}

/**
 * Exactly the products for `count` spots: picked ones in their own spot, the rest filled in
 * order from `list` (never repeating a picked product). Fewer when the shop lacks products.
 */
export function fillSpots(list: readonly Product[], picks: readonly (SpotPick | null)[], products: readonly Product[], count: number): Product[] {
  const chosen = pickedProducts(picks, products);
  const used = new Set(chosen.filter((p): p is Product => p !== null).map((p) => p.id));
  const spare = list.filter((p) => !used.has(p.id));
  const out: Product[] = [];
  for (let i = 0; i < count; i += 1) {
    const next = chosen[i] ?? spare.shift();
    if (next) out.push(next);
  }
  return out;
}

export interface HeroPicture { src: string; href?: string }

/**
 * The pictures for an opening's `count` spots: a picked product's photo (opening that product
 * when clicked) in its own spot, else the next of the shop's usual opening pictures.
 */
export function heroPictures(usual: readonly string[], picks: readonly (SpotPick | null)[], products: readonly Product[], paths: ReadonlyMap<string, string>, count: number): HeroPicture[] {
  const chosen = pickedProducts(picks, products);
  const taken = new Set(chosen.map((p) => p?.image).filter((s): s is string => !!s));
  const spare = usual.filter((src) => !taken.has(src));
  const out: HeroPicture[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = chosen[i];
    const src = p?.image ?? spare.shift();
    if (src) out.push({ src, href: p ? paths.get(p.id) : undefined });
  }
  return out;
}
