// Home page sections added with the layout engine (engine/layout.ts): the statement and banner
// openings, category tiles and name buttons, the product grid, the brand story and "Visit us".
// Each returns nothing when the shop has nothing to put in it, so no section is ever empty.
import { ArrowRight, Clock, MapPin, Phone } from 'lucide-react';
import { mapLink } from '../mapLink';
import { Product } from '../api';
import type { SpotPick } from '../engine/layout';
import { hoursText } from '../engine/brand';
import { industryGroup, safeHref, visibleHeroSlides } from '../heroSlides';
import { shopPictures } from '../shopPictures';
import { productPaths } from '../seo';
import { categoryPath } from '../paths';
import { useStorefront } from '../store';
import { heroPictures } from './spots';
import { bannerGutter, cornerClass, tileCornerClass } from './heroLook';
import { useSiteLook } from './useLook';
import { NoPicture, perUnit, ProductImage } from '../ui';
import ProductCard, { CartStepper, PriceLine } from './ProductCard';
import { cardsFor, needsChoice } from '../productGroups';
import { ChooseSizeButton } from './OptionPicker';

/** The biggest categories first, each with its first product photo. */
export function topCategories(products: Product[], max = 8, picks: readonly (SpotPick | null)[] = []) {
  const counts = new Map<string, number>();
  for (const p of products) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([name, count], i) => {
      // A product the owner picked for this spot lends its photo (the chosen one) to the category.
      const pick = picks[i] ? products.find((p) => p.id === picks[i]?.product) : undefined;
      const own = products.find((p) => p.category === name && p.image)?.image ?? undefined;
      return { name, count, image: (pick ? picks[i]?.image ?? pick.image : null) ?? own };
    });
}

const shopLink = (category: string) => categoryPath(category);

/**
 * One strong opening instead of a slider. "statement": words beside one large picture.
 * "banner": words on the brand's deep colour, no picture, for firms that sell services.
 * Words come from the first saved slide, else the brand's tagline, else the built-in words.
 */
export function HeroStatement({ variant, picks = [] }: { variant: string; picks?: readonly (SpotPick | null)[] }) {
  const { business, brand, heroSlides, articles, products } = useStorefront();
  const look = useSiteLook().banner;
  const pictures = shopPictures(products);
  const saved = (heroSlides ?? []).length > 0;
  const first = visibleHeroSlides(heroSlides, articles.length > 0, pictures, brand?.industry)[0];
  const title = (!saved && brand?.tagline) || first?.title || business.name;
  const body = first?.body;
  const usual = (saved && first?.images[0]) || business.coverImageUrl || pictures[0]?.src;
  const picked = heroPictures(usual ? [usual] : [], picks, products, productPaths(products), 1)[0];
  const picture = picked?.src;
  const services = ['services', 'logistics'].includes(industryGroup(brand?.industry));
  const cta = { label: first?.ctaLabel || 'Explore', href: safeHref(first?.ctaHref) };
  const second = services || cta.href === '/contact' ? { label: 'About us', href: '/about' } : { label: 'Contact us', href: '/contact' };

  if (variant === 'banner' || !picture) {
    return (
      <section className={`${bannerGutter(look.width)}pt-3 sm:pt-6`} aria-label="Welcome">
        <div className={`${look.width === 'full' ? 'rounded-none' : cornerClass(look.corners)} bg-hero px-5 py-12 text-white sm:px-12 sm:py-20 lg:px-16 lg:py-24`}>
          <p className="text-sm font-medium opacity-80">{business.name}</p>
          <h1 className="display-xl mt-2 max-w-[20ch]">{title}</h1>
          {body && <p className="mt-3 max-w-xl text-sm opacity-85 sm:text-base">{body}</p>}
          <div className="mt-7 pill-row gap-2.5">
            <a href={cta.href} className="btn bg-white text-ink hover:bg-cream">{cta.label} <ArrowRight size={16} aria-hidden /></a>
            <a href={second.href} className="btn border border-white/60 text-white hover:bg-white/10">{second.label}</a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="site-gutter pt-3 sm:pt-6" aria-label="Welcome">
      <div className="grid items-center gap-6 sm:grid-cols-[1fr_1fr] lg:gap-12">
        <div className="max-sm:order-2">
          <p className="eyebrow">{business.name}</p>
          <h1 className="display-xl mt-2 max-w-[18ch]">{title}</h1>
          {body && <p className="mt-3 max-w-md text-sm text-muted sm:text-base">{body}</p>}
          <div className="mt-6 pill-row gap-2.5">
            <a href={cta.href} className="btn btn-primary">{cta.label} <ArrowRight size={16} aria-hidden /></a>
            <a href={second.href} className="btn btn-secondary">{second.label}</a>
          </div>
        </div>
        <div className={`product-media overflow-hidden ${tileCornerClass(look.corners)} bg-sand sm:max-h-[34rem] sm:w-full`}>
          <a href={picked?.href} tabIndex={picked?.href ? undefined : -1} className="block size-full"><img src={picture} alt="" fetchPriority="high" className="size-full [object-fit:var(--img-fit,cover)]" /></a>
        </div>
      </div>
    </section>
  );
}

/** Categories as picture tiles with the name under each. */
export function CategoryTiles({ title, gap, picks = [] }: { title: string; gap: string; picks?: readonly (SpotPick | null)[] }) {
  const { products } = useStorefront();
  const all = topCategories(products, 8, picks);
  // Two across on phones: an odd count leaves one tile alone, so the smallest one waits for the shop page.
  const categories = all.length > 3 && all.length % 2 === 1 ? all.slice(0, -1) : all;
  if (categories.length < 2) return null;
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="categories-heading">
      <h2 id="categories-heading" className="display-md">{title}</h2>
      <ul className={`mt-4 grid grid-cols-2 gap-3 sm:mt-5 sm:grid-cols-3 sm:gap-4 ${categories.length === 3 ? '' : 'lg:grid-cols-4'}`}>
        {categories.map((c) => (
          <li key={c.name}>
            <a href={shopLink(c.name)} className="group block">
              <span className="product-media block overflow-hidden rounded-lg bg-sand">
                {c.image
                  ? <img src={c.image} alt="" loading="lazy" className="size-full transition duration-500 [object-fit:var(--img-fit,contain)] group-hover:scale-[1.03]" />
                  : <NoPicture text={c.name} />}
              </span>
              <span className="mt-2 flex items-center justify-between gap-2 text-sm font-medium capitalize">
                <span className="truncate">{c.name}</span>
                <ArrowRight size={14} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-ember" aria-hidden />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Categories as a row of name buttons, for menus and services where pictures add little. */
export function CategoryChips({ title, gap }: { title: string; gap: string }) {
  const { products } = useStorefront();
  const categories = topCategories(products, 16);
  if (categories.length < 2) return null;
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="categories-heading">
      <h2 id="categories-heading" className="display-md">{title}</h2>
      <ul className="mt-4 pill-row gap-2">
        {categories.map((c) => (
          <li key={c.name}>
            <a href={shopLink(c.name)} className="btn btn-secondary min-h-10 capitalize">
              {c.name} <span className="text-xs text-muted">{c.count}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Products as a still grid: two across on phones, up to four on wide screens. */
export function ProductGrid({ id, title, products: given, viewAll, gap, max = 8, keepNamed = false }: {
  id: string; title: string; products: Product[]; viewAll?: string; gap: string; max?: number; keepNamed?: boolean;
}) {
  const { products: all } = useStorefront();
  const products = cardsFor(given, all, keepNamed);
  if (products.length === 0) return null;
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
      <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {products.slice(0, max).map((product) => <ProductCard key={product.id} product={product} />)}
      </ul>
    </section>
  );
}

/**
 * Products as a compact list (the "Compact list" variant): small picture, name, price and the
 * cart stepper on one line. Many products fit on a phone screen, so it suits regular orders
 * of everyday items. One column on phones, two from tablets up.
 */
export function ProductList({ id, title, products: given, viewAll, gap, max = 8, keepNamed = false }: {
  id: string; title: string; products: Product[]; viewAll?: string; gap: string; max?: number; keepNamed?: boolean;
}) {
  const { business, products: all } = useStorefront();
  const products = cardsFor(given, all, keepNamed);
  if (products.length === 0) return null;
  const paths = productPaths(all);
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
      <ul className="mt-4 grid gap-x-8 md:grid-cols-2">
        {products.slice(0, max).map((product) => {
          const href = paths.get(product.id);
          return (
            <li key={product.id} className="flex items-center gap-3 border-b border-line py-3">
              <a href={href} tabIndex={-1} aria-hidden className="block size-16 shrink-0 overflow-hidden rounded-md border border-line bg-white sm:size-[4.5rem]">
                <ProductImage product={product} width={160} fit="brand" />
              </a>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-medium first-letter:uppercase">
                  <a href={href} className="hover:text-ember">{product.name}</a>
                </h3>
                <p className="text-xs text-muted">per {perUnit(product.unit)}</p>
                <div className="mt-0.5"><PriceLine product={product} currency={business.currency} from={product.fromPrice} /></div>
              </div>
              <div className="w-28 shrink-0">
                {product.inStock && needsChoice(product)
                  ? <ChooseSizeButton item={product} className="h-10 w-full sm:h-9" />
                  : product.inStock
                  ? <CartStepper product={product} />
                  : <span className="grid h-10 place-items-center text-xs text-muted sm:h-9">Sold out</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The brand's story and mission, in one of nine looks (engine/layout.ts story): split, centred,
 * reverse, band, quote, stacked, columns, film and card. Nothing when neither a story nor a
 * mission is written; looks that need a picture fall back to words only when the shop has none.
 */
export function StorySection({ variant, title, gap }: { variant: string; title: string; gap: string }) {
  const { business, brand, products } = useStorefront();
  const story = brand?.story?.trim() || business.description?.trim();
  const mission = brand?.mission?.trim();
  if (!story && !mission) return null;
  const withPicture = ['split', 'reverse', 'stacked', 'film', 'card'].includes(variant);
  const picture = withPicture ? business.coverImageUrl || shopPictures(products)[0]?.src : undefined;
  const more = (
    <a href="/about" className="mt-5 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-ember hover:underline">
      More about us <ArrowRight size={14} aria-hidden />
    </a>
  );
  const centred = variant === 'centred' || variant === 'quote' || (withPicture && !picture);
  const words = (
    <div className={centred ? 'mx-auto max-w-2xl text-center' : ''}>
      <h2 id="story-heading" className="display-lg">{title}</h2>
      {mission && <p className={`mt-4 leading-snug ${variant === 'quote' ? 'font-display text-2xl sm:text-4xl' : 'text-lg sm:text-xl'}`}>{mission}</p>}
      {story && <p className="mt-4 line-clamp-8 whitespace-pre-line text-sm leading-relaxed text-muted sm:text-base">{story}</p>}
      {more}
    </div>
  );
  const pic = (className: string) => (
    <div className={`product-media overflow-hidden bg-sand ${className}`}>
      <img src={picture} alt="" loading="lazy" className="size-full [object-fit:var(--img-fit,cover)]" />
    </div>
  );
  let body;
  if (variant === 'band') {
    body = <div className="rounded-2xl bg-hero px-5 py-10 text-white sm:px-12 sm:py-14 [&_p]:text-white/85 [&_a]:text-white">{words}</div>;
  } else if (variant === 'columns' && mission && story) {
    body = (
      <div className="grid gap-5 md:grid-cols-[1fr_1.4fr] md:gap-12">
        <div><h2 id="story-heading" className="display-lg">{title}</h2><p className="mt-4 text-lg leading-snug sm:text-xl">{mission}</p></div>
        <div><p className="line-clamp-10 whitespace-pre-line text-sm leading-relaxed text-muted sm:text-base">{story}</p>{more}</div>
      </div>
    );
  } else if (picture && variant === 'film') {
    body = (
      <div className="relative overflow-hidden rounded-2xl bg-sand">
        <img src={picture} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover sm:aspect-[16/9]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" aria-hidden />
        <div className="absolute inset-x-4 bottom-4 text-white sm:inset-x-10 sm:bottom-10 sm:max-w-2xl [&_p]:text-white/90 [&_a]:text-white">{words}</div>
      </div>
    );
  } else if (picture && variant === 'stacked') {
    body = <div className="mx-auto max-w-3xl space-y-5">{pic('rounded-xl aspect-[16/9]')}{words}</div>;
  } else if (picture && variant === 'card') {
    body = <div className="mx-auto grid max-w-3xl gap-0 overflow-hidden rounded-2xl border border-line bg-white sm:grid-cols-2">{pic('aspect-square sm:aspect-auto sm:min-h-full')}<div className="p-5 sm:p-8">{words}</div></div>;
  } else if (picture && (variant === 'split' || variant === 'reverse')) {
    body = (
      <div className="grid items-center gap-6 sm:grid-cols-2 lg:gap-12">
        {pic(`rounded-xl sm:max-h-[34rem] sm:w-full ${variant === 'reverse' ? 'sm:order-2' : ''}`)}
        {words}
      </div>
    );
  } else {
    body = words;
  }
  return <section className={`site-gutter ${gap}`} aria-labelledby="story-heading">{body}</section>;
}

/** Address, a map link, opening hours and phone. Nothing when the shop has none of them. */
export function VisitSection({ title, gap }: { title: string; gap: string }) {
  const { business, brand, settings } = useStorefront();
  const hours = hoursText(brand?.openingHours) ?? settings.openingHours?.trim() ?? null;
  const address = business.address?.trim();
  if (!address && !hours) return null;
  const map = address ? mapLink(settings.mapUrl, `${business.name}, ${address}`) : null;
  const phone = business.contactPhone;
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="visit-heading">
      <div className="grid gap-6 rounded-2xl border border-line bg-white p-5 sm:grid-cols-[1fr_1.4fr] sm:p-10">
        <h2 id="visit-heading" className="display-lg">{title}</h2>
        <dl className="grid gap-5 text-sm sm:text-base">
          {address && (
            <div className="flex gap-3">
              <MapPin size={20} className="mt-0.5 shrink-0 text-ember" aria-hidden />
              <div>
                <dt className="sr-only">Address</dt>
                <dd>{address}</dd>
                {map && <dd><a href={map} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-ember hover:underline">Open in maps</a></dd>}
              </div>
            </div>
          )}
          {hours && (
            <div className="flex gap-3">
              <Clock size={20} className="mt-0.5 shrink-0 text-ember" aria-hidden />
              <div>
                <dt className="sr-only">Opening hours</dt>
                {hours.split(/;\s*/).map((line) => <dd key={line}>{line}</dd>)}
              </div>
            </div>
          )}
          {phone && (
            <div className="flex gap-3">
              <Phone size={20} className="mt-0.5 shrink-0 text-ember" aria-hidden />
              <div>
                <dt className="sr-only">Phone</dt>
                <dd><a href={`tel:${phone.replace(/\s/g, '')}`} className="hover:underline">{phone}</a></dd>
              </div>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}
