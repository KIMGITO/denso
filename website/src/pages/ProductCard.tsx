import { Heart, Minus, Plus, Star } from 'lucide-react';
import { Product } from '../api';
import { percentOff } from '../adCards';
import { productPaths } from '../seo';
import { useCart, useSaved, useStorefront, useToast } from '../store';
import { formatPrice, perUnit, ProductImage, StockNote } from '../ui';
import { isLine, lineMax, packOf, packText } from '../cartRules';
import { useAds } from '../ads/adStore';
import { foldFor, needsChoice, ShopItem } from '../productGroups';
import { ChooseSizeButton } from './OptionPicker';
import { campaignBadge } from '../ads/rules';

export function SaveButton({ productId, name, className = '' }: { productId: string; name: string; className?: string }) {
  const saved = useSaved((s) => s.ids.includes(productId));
  const toggle = useSaved((s) => s.toggle);
  return (
    <button
      type="button"
      onClick={() => toggle(productId)}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from saved items` : `Save ${name} for later`}
      className={`grid place-items-center rounded-full bg-white/95 shadow-sm transition hover:scale-105 ${saved ? 'text-ember' : 'text-ink'} ${className}`}
    >
      <Heart size={15} strokeWidth={1.9} fill={saved ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}

/** Adds to the cart and confirms with a toast. */
export function useAddToCart() {
  const add = useCart((s) => s.add);
  const show = useToast((s) => s.show);
  return (product: Product, quantity = 1, packId: string | null = null) => {
    add(product.id, quantity, packId);
    const pack = packOf(product, packId);
    show(`${product.name}${pack ? `, ${packText(pack)}` : ''} added to your cart`);
  };
}

/** The offer ribbon on the card's top-left corner: "20% Off". */
/** The product's own "% off", or else the offer label of a running campaign that includes it. */
export function OfferRibbon({ product, className = '' }: { product: Pick<Product, 'price' | 'wasPrice'> & Partial<Pick<Product, 'id' | 'category'>>; className?: string }) {
  const off = percentOff(product.price, product.wasPrice);
  const badge = useAds((s) => (off || !product.id ? undefined : campaignBadge(s.ads, product.id, product.category)));
  if (!off && !badge) return null;
  return (
    <span className={`absolute left-2.5 z-10 max-w-[70%] truncate rounded-full bg-accent px-2.5 py-1 text-xs font-semibold leading-none text-on-accent ${className}`}>
      {off ? `${off}% off` : badge}
    </span>
  );
}

/** Price with the old price struck through; the large one (product page) also says the saving. */
export function PriceLine({ product, currency, large = false, from = false }: { product: Pick<Product, 'price' | 'wasPrice'>; currency: string; large?: boolean; from?: boolean }) {
  const off = percentOff(product.price, product.wasPrice);
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 leading-tight tabular-nums ${large ? 'gap-y-1' : ''}`}>
      <span className={`font-semibold text-ink ${large ? 'text-3xl' : 'text-base'}`}>
        {from && <span className="text-sm font-normal text-muted">from </span>}
        {formatPrice(currency, product.price)}
      </span>
      {off > 0 && (
        <>
          <span className={`text-muted line-through ${large ? 'text-lg' : 'text-xs'}`}>
            <span className="sr-only">was </span>{formatPrice(currency, product.wasPrice!)}
          </span>
          {large && <span className="text-sm font-semibold text-ember">{off}% off</span>}
        </>
      )}
    </p>
  );
}

/**
 * "Add" until the product is in the cart, then a − amount + stepper on the card itself, so a
 * customer can fill the cart from any list without opening the product.
 */
export function CartStepper({ product, size = 'sm' }: { product: Product; size?: 'sm' | 'lg' }) {
  // The pieces line (a pack line is changed in the cart or the sheet).
  const line = useCart((s) => s.lines.find((l) => isLine(l, product.id, null)));
  const lines = useCart((s) => s.lines);
  const setQuantity = useCart((s) => s.setQuantity);
  const remove = useCart((s) => s.remove);
  const addToCart = useAddToCart();
  // At least 40px on phones so a thumb hits it; a mouse needs less.
  const height = size === 'lg' ? 'h-12' : 'h-10 sm:h-9';

  if (!line) {
    return (
      <button
        type="button"
        aria-label={`Add ${product.name} to cart`}
        onClick={() => addToCart(product)}
        className={`${height} w-full rounded-[var(--btn-radius,999px)] border border-ember bg-transparent text-sm font-semibold text-ember transition hover:bg-ember hover:text-[var(--color-on-ember)]`}
      >
        Add
      </button>
    );
  }
  const less = () => (line.quantity <= 1 ? remove(product.id) : setQuantity(product.id, line.quantity - 1));
  return (
    <div className={`${height} flex w-full items-center justify-between rounded-[var(--btn-radius,999px)] bg-ember text-[var(--color-on-ember)]`} role="group" aria-label={`${product.name} in cart`}>
      <button type="button" onClick={less} aria-label={line.quantity <= 1 ? `Remove ${product.name}` : `Less ${product.name}`} className="grid h-full w-9 place-items-center rounded-l-full hover:bg-brand-deep sm:w-10">
        <Minus size={15} aria-hidden />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold" aria-live="polite">{line.quantity}</span>
      <button type="button" disabled={line.quantity + 1 > lineMax(product, line, lines)} onClick={() => setQuantity(product.id, line.quantity + 1)} aria-label={`More ${product.name}`} className="grid h-full w-9 place-items-center rounded-r-full hover:bg-brand-deep disabled:opacity-40 sm:w-10">
        <Plus size={15} aria-hidden />
      </button>
    </div>
  );
}

/**
 * A product's card. A product in a website group shows as its group (name, "from" price, the
 * option it opens) with "Choose size" instead of Add, unless `single` (the Saved items page shows
 * exactly the option saved).
 */
export default function ProductCard({ product: given, as = 'li', single = false }: { product: Product | ShopItem; as?: 'li' | 'div'; single?: boolean }) {
  const { business, products, reviews = [] } = useStorefront();
  const item: ShopItem | null = single ? null : 'options' in given ? given : foldFor(given, products);
  const grouped = !!item && item.options.length > 1;
  const product: Product = grouped ? item! : given;
  // Sold in packs too (a tray of eggs): the card asks which first, like a group.
  const chooser: ShopItem | null = item && needsChoice(item) ? item : product.packs?.length ? { ...product, options: [product], fromPrice: false } : null;
  const href = productPaths(products).get(product.id);
  const ratings = reviews.filter((r) => r.productId === product.id);
  const average = ratings.length ? ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length : 0;
  const Tag = as;

  // A white card: picture, name, size, price, then a full-width "Add" that turns into a stepper.
  // Every card in a row has the same parts in the same places, so rows line up.
  return (
    <Tag className="group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-line bg-[var(--surface)] transition hover:border-[color-mix(in_srgb,var(--color-ink)_22%,transparent)] hover:shadow-[var(--elev-1)]">
      <OfferRibbon product={product} className="top-3" />
      <SaveButton productId={product.id} name={product.name} className="absolute right-2.5 top-2.5 z-10 size-9 border border-line shadow-none" />
      <a href={href} className="product-card-media relative block overflow-hidden bg-shell" tabIndex={-1} aria-hidden>
        <span className="block size-full transition duration-300 group-hover:scale-[1.02]">
          <ProductImage product={product} width={460} fit="cover" />
        </span>
        {!product.inStock && (
          <span className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-ink/85 px-2.5 py-0.5 text-xs font-medium text-cream">Sold out</span>
        )}
      </a>
      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-3.5">
        <h3 className="line-clamp-2 min-h-[2.6em] text-sm font-medium leading-snug first-letter:uppercase">
          <a href={href} className="hover:text-ember">{product.name}</a>
        </h3>
        <div className="flex items-center justify-between gap-1 text-xs text-muted">
          <span className="truncate">per {perUnit(product.unit)}</span>
          {ratings.length > 0 && (
            <span className="flex shrink-0 items-center gap-0.5">
              <Star size={12} className="text-star" fill="currentColor" strokeWidth={0} aria-hidden />
              {average.toFixed(1)}
              <span className="sr-only"> out of 5 from {ratings.length} {ratings.length === 1 ? 'review' : 'reviews'}</span>
            </span>
          )}
        </div>
        <div className="mt-1"><PriceLine product={product} currency={business.currency} from={grouped && item!.fromPrice} /></div>
        <div className="mt-auto pt-2">
          <div className="min-h-5"><StockNote product={product} className="text-xs" /></div>
          {chooser && product.inStock ? (
            <ChooseSizeButton item={chooser} className="h-10 w-full sm:h-9" />
          ) : product.inStock ? (
            <CartStepper product={product} />
          ) : (
            <a href={href} className="grid h-10 place-items-center rounded-[var(--btn-radius,999px)] border border-line text-sm text-muted sm:h-9">Details</a>
          )}
        </div>
      </div>
    </Tag>
  );
}
