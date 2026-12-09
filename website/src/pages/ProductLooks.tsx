// Product rows added to the home page's "Offers", "Products" and "Most reviewed" sections
// (engine/layout.ts PRODUCT_LOOKS). Each look has its own spots, which the owner can fill with
// chosen products and photos (spots.ts). Every look is one column or a swipe on phones and
// opens out from tablets up; none is drawn without products.
import { ArrowRight } from 'lucide-react';
import type { Product } from '../api';
import type { SpotPick } from '../engine/layout';
import { formatPrice } from '../numbers';
import { productPaths } from '../seo';
import { useStorefront } from '../store';
import { perUnit, ProductImage } from '../ui';
import { OfferRibbon, PriceLine } from './ProductCard';
import { fillSpots } from './spots';

export type ProductLook = 'mosaic' | 'duo' | 'trio' | 'bigtwo' | 'strip' | 'pricetiles';

/** How many products each look draws. */
const SPOTS: Record<ProductLook, number> = { mosaic: 5, duo: 2, trio: 3, bigtwo: 3, strip: 6, pricetiles: 8 };

interface TileProps { product: Product; href?: string; className: string; big?: boolean; price?: 'badge' | 'line' }

/** A picture with the name and price over its lower edge; the whole tile opens the product. */
function Tile({ product, href, className, big = false, price = 'line' }: TileProps) {
  const { business } = useStorefront();
  return (
    <a href={href} className={`group relative block overflow-hidden rounded-xl border border-line bg-[var(--surface)] ${className}`}>
      <span className="absolute inset-0 bg-shell p-[var(--img-pad-lg,0.75rem)]"><ProductImage product={product} width={big ? 720 : 360} fit="brand" /></span>
      <OfferRibbon product={product} className="left-2.5 top-2.5" />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3 pt-10 text-white sm:p-4 sm:pt-12">
        <span className={`block truncate font-medium first-letter:uppercase ${big ? 'text-base sm:text-xl' : 'text-sm'}`}>{product.name}</span>
        {price === 'line'
          ? <span className="mt-0.5 block text-xs opacity-90 sm:text-sm">{formatPrice(business.currency, product.price)} <span className="opacity-75">per {perUnit(product.unit)}</span></span>
          : null}
      </span>
      {price === 'badge' && (
        <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-ink shadow-soft">
          {formatPrice(business.currency, product.price)}
        </span>
      )}
    </a>
  );
}

/** Compact card: small picture, name, price. Many fit on a phone. */
function StripCard({ product, href }: { product: Product; href?: string }) {
  const { business } = useStorefront();
  return (
    <a href={href} className="flex items-center gap-3 rounded-xl border border-line bg-[var(--surface)] p-2.5 transition hover:border-ember/40">
      <span className="block size-16 shrink-0 overflow-hidden rounded-lg bg-shell sm:size-20"><ProductImage product={product} width={160} fit="brand" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium first-letter:uppercase">{product.name}</span>
        <span className="block text-xs text-muted capitalize">{product.category}</span>
        <span className="mt-1 block"><PriceLine product={product} currency={business.currency} /></span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-muted" aria-hidden />
    </a>
  );
}

/** One row of products drawn in one of the picture looks. */
export default function ProductLooks({ look, id, title, products, viewAll, gap, picks }: {
  look: ProductLook; id: string; title: string; products: Product[]; viewAll?: string; gap: string; picks: readonly (SpotPick | null)[];
}) {
  const { products: all } = useStorefront();
  const shown = fillSpots(products, picks, all, SPOTS[look]);
  if (shown.length === 0) return null;
  const paths = productPaths(all);
  const link = (p: Product) => paths.get(p.id);
  const [a, b, c, d, e] = shown;

  let body;
  if (look === 'mosaic') {
    // Phone: the big picture across, four small two by two. Wide: the big one beside a 2 x 2 block.
    body = (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:grid-rows-2">
        <Tile product={a} href={link(a)} big className="col-span-2 aspect-[4/3] lg:row-span-2 lg:aspect-auto lg:min-h-[22rem]" />
        {[b, c, d, e].filter((p): p is Product => !!p).map((p) => <Tile key={p.id} product={p} href={link(p)} className="aspect-square" />)}
      </div>
    );
  } else if (look === 'duo') {
    body = (
      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
        {shown.map((p) => <Tile key={p.id} product={p} href={link(p)} big className="aspect-[4/3] lg:aspect-[16/10]" />)}
      </div>
    );
  } else if (look === 'trio') {
    body = (
      <div className="grid gap-2.5 sm:grid-cols-3 sm:gap-4">
        {shown.map((p) => <Tile key={p.id} product={p} href={link(p)} big className="aspect-[4/3] sm:aspect-[3/4]" />)}
      </div>
    );
  } else if (look === 'bigtwo') {
    body = (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-[1.4fr_1fr] md:grid-rows-2">
        <Tile product={a} href={link(a)} big className="col-span-2 aspect-[4/3] md:col-span-1 md:row-span-2 md:aspect-auto md:min-h-[22rem]" />
        {[b, c].filter((p): p is Product => !!p).map((p) => <Tile key={p.id} product={p} href={link(p)} className="aspect-square md:aspect-auto md:min-h-[10rem]" />)}
      </div>
    );
  } else if (look === 'strip') {
    body = (
      <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
        {shown.map((p) => <li key={p.id}><StripCard product={p} href={link(p)} /></li>)}
      </ul>
    );
  } else {
    body = (
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {shown.map((p) => <li key={p.id}><Tile product={p} href={link(p)} price="badge" className="aspect-square" /></li>)}
      </ul>
    );
  }

  return (
    <section id={id} className={`site-gutter scroll-mt-36 ${gap}`} aria-labelledby={`${id}-heading`}>
      <div className="flex items-end justify-between gap-3">
        <h2 id={`${id}-heading`} className="display-md">{title}</h2>
        {viewAll && (
          <a href={viewAll} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ember hover:underline">
            View all <ArrowRight size={14} aria-hidden />
          </a>
        )}
      </div>
      <div className="mt-4">{body}</div>
    </section>
  );
}
