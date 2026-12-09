// Home page sections the owner fills in (engine/layout.ts): occasions, countdown, brands, faq
// and video. None draws anything when it has nothing to show (no entries, a finished deal, no
// video), so a half-set-up section never leaves a hole. Every look is one column or a swipe on
// phones and opens out on tablets and wide screens.
import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Play } from 'lucide-react';
import type { Product } from '../api';
import type { HomeItem, SpotPick } from '../engine/layout';
import { safeHref } from '../heroSlides';
import { productPaths } from '../seo';
import { useStorefront } from '../store';
import { NoPicture, perUnit, ProductImage } from '../ui';
import { PriceLine } from './ProductCard';
import { pickedProducts } from './spots';

interface Common { title: string; gap: string }

function Heading({ id, title }: { id: string; title: string }) {
  return <h2 id={id} className="display-md">{title}</h2>;
}

/** Where an entry goes and which picture it shows: its own address or product, its own picture or that product's. */
function useItemTarget() {
  const { products } = useStorefront();
  const paths = productPaths(products);
  return (item: HomeItem) => {
    const product = item.product ? products.find((p) => p.id === item.product) : undefined;
    return {
      href: item.href ? safeHref(item.href) : product ? paths.get(product.id) : undefined,
      image: item.image ?? product?.image ?? undefined,
    };
  };
}

export function Occasions({ variant, title, gap, items }: Common & { variant: string; items: HomeItem[] }) {
  const target = useItemTarget();
  if (items.length < 2) return null;
  const entries = items.map((item) => ({ item, ...target(item) }));
  let body;
  if (variant === 'circles') {
    body = (
      <ul className="no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-6 sm:px-0">
        {entries.map(({ item, href, image }) => (
          <li key={item.label} className="shrink-0 snap-start">
            <a href={href} className="flex w-20 flex-col items-center gap-2 text-center sm:w-28">
              <span className="category-circle">{image ? <img src={image} alt="" loading="lazy" className="size-full object-cover" /> : <NoPicture text={item.label} />}</span>
              <span className="line-clamp-2 text-xs font-medium leading-snug sm:text-sm">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (variant === 'chips') {
    body = (
      <ul className="pill-row gap-2">
        {entries.map(({ item, href, image }) => (
          <li key={item.label}>
            <a href={href} className="btn btn-secondary min-h-11 gap-2 pl-1.5">
              <span className="block size-8 shrink-0 overflow-hidden rounded-full bg-sand">{image && <img src={image} alt="" loading="lazy" className="size-full object-cover" />}</span>
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (variant === 'rows') {
    body = (
      <ul className="grid gap-x-8 md:grid-cols-2">
        {entries.map(({ item, href, image }) => (
          <li key={item.label} className="border-b border-line">
            <a href={href} className="group flex items-center gap-3 py-3">
              <span className="block size-14 shrink-0 overflow-hidden rounded-lg bg-sand sm:size-16">{image ? <img src={image} alt="" loading="lazy" className="size-full object-cover" /> : <NoPicture text={item.label} />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.label}</span>{item.text && <span className="line-clamp-1 text-xs text-muted">{item.text}</span>}</span>
              <ArrowRight size={16} className="shrink-0 text-muted group-hover:text-ember" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (variant === 'cards') {
    body = (
      <ul className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {entries.map(({ item, href, image }) => (
          <li key={item.label}>
            <a href={href} className="group block overflow-hidden rounded-xl border border-line bg-[var(--surface)]">
              <span className="block aspect-[4/3] overflow-hidden bg-sand">{image ? <img src={image} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" /> : <NoPicture text={item.label} />}</span>
              <span className="block p-3"><span className="block font-medium">{item.label}</span>{item.text && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{item.text}</span>}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {entries.map(({ item, href, image }) => (
          <li key={item.label}>
            <a href={href} className="group relative block aspect-[4/3] overflow-hidden rounded-xl bg-sand">
              {image ? <img src={image} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" /> : <NoPicture text={item.label} />}
              <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" aria-hidden />
              <span className="absolute inset-x-0 bottom-0 p-3 text-sm font-medium text-white sm:p-4 sm:text-base">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="occasions-heading">
      <Heading id="occasions-heading" title={title} />
      <div className="mt-4 sm:mt-5">{body}</div>
    </section>
  );
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function Clock({ left, light }: { left: number; light?: boolean }) {
  const parts: [number, string][] = [
    [Math.floor(left / DAY), 'days'], [Math.floor((left % DAY) / HOUR), 'hours'],
    [Math.floor((left % HOUR) / MINUTE), 'mins'], [Math.floor((left % MINUTE) / SECOND), 'secs'],
  ];
  return (
    <ul className="flex gap-2 sm:gap-3" role="timer" aria-label="Time left">
      {parts.map(([n, unit]) => (
        <li key={unit} className={`grid min-w-14 place-items-center rounded-lg px-2 py-2 sm:min-w-16 ${light ? 'bg-white/15' : 'bg-shell'}`}>
          <span className="font-display text-xl tabular-nums sm:text-2xl">{String(n).padStart(2, '0')}</span>
          <span className="text-[0.65rem] uppercase opacity-75">{unit}</span>
        </li>
      ))}
    </ul>
  );
}

/** The deal's end is typed as local time ("2026-12-24T18:00"), read here in the visitor's own time. */
export function Countdown({ variant, title, gap, picks, endsAt, fallback }: Common & { variant: string; picks: readonly (SpotPick | null)[]; endsAt?: string; fallback?: Product }) {
  const { business, products } = useStorefront();
  const end = endsAt ? new Date(endsAt).getTime() : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, []);
  const product = pickedProducts(picks, products)[0] ?? fallback;
  if (!product || !Number.isFinite(end) || end <= now) return null;
  const href = productPaths(products).get(product.id);
  const left = end - now;
  const words = (
    <div>
      <h2 id="countdown-heading" className="display-md">{title}</h2>
      <p className="mt-2 text-lg font-medium first-letter:uppercase">{product.name}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><PriceLine product={product} currency={business.currency} large /><span className="text-xs opacity-75">per {perUnit(product.unit)}</span></div>
      <div className="mt-4"><Clock left={left} light={variant === 'banner'} /></div>
      <a href={href} className={`mt-5 ${variant === 'banner' ? 'btn bg-white text-ink hover:bg-cream' : 'btn btn-primary'}`}>Get it now <ArrowRight size={16} aria-hidden /></a>
    </div>
  );
  const picture = <a href={href} className="block aspect-square overflow-hidden rounded-xl bg-shell p-[var(--img-pad-lg,0.75rem)]"><ProductImage product={product} width={640} fit="brand" /></a>;
  if (variant === 'card') {
    return (
      <section className={`site-gutter ${gap}`} aria-labelledby="countdown-heading">
        <div className="mx-auto grid max-w-md gap-4 rounded-2xl border border-line bg-[var(--surface)] p-4 text-center sm:p-6 [&_ul]:justify-center [&_div]:justify-center">
          {picture}{words}
        </div>
      </section>
    );
  }
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="countdown-heading">
      <div className={`grid items-center gap-5 rounded-2xl p-4 sm:grid-cols-2 sm:gap-8 sm:p-8 ${variant === 'banner' ? 'bg-hero text-white' : 'border border-line bg-[var(--surface)]'}`}>
        <div className="max-w-sm max-sm:mx-auto sm:order-2 sm:max-w-none">{picture}</div>
        {words}
      </div>
    </section>
  );
}

export function Brands({ variant, title, gap, items }: Common & { variant: string; items: HomeItem[] }) {
  const target = useItemTarget();
  if (items.length < 2) return null;
  const mark = (item: HomeItem) => {
    const { image } = target(item);
    return image
      ? <img src={image} alt={item.label} loading="lazy" className="max-h-full max-w-full object-contain" />
      : <span className="px-2 text-center text-sm font-semibold">{item.label}</span>;
  };
  const box = 'grid h-16 w-32 shrink-0 place-items-center rounded-xl border border-line bg-white p-3 sm:h-20 sm:w-40';
  const wrap = (item: HomeItem, className: string) => {
    const { href } = target(item);
    return href ? <a href={href} className={className}>{mark(item)}</a> : <span className={className}>{mark(item)}</span>;
  };
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="brands-heading">
      <Heading id="brands-heading" title={title} />
      {variant === 'names' ? (
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-lg font-semibold text-muted sm:text-xl">
          {items.map((item) => <li key={item.label}>{item.label}</li>)}
        </ul>
      ) : variant === 'grid' ? (
        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6">
          {items.map((item) => <li key={item.label}>{wrap(item, `${box} w-full`)}</li>)}
        </ul>
      ) : (
        <ul className="no-scrollbar -mx-4 mt-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0">
          {items.map((item) => <li key={item.label} className="snap-start">{wrap(item, box)}</li>)}
        </ul>
      )}
    </section>
  );
}

export function Faq({ variant, title, gap, items }: Common & { variant: string; items: HomeItem[] }) {
  const list = items.filter((i) => i.text);
  if (list.length === 0) return null;
  const entry = (item: HomeItem, card: boolean) => (
    <details key={item.label} className={`group ${card ? 'rounded-xl border border-line bg-[var(--surface)] px-4' : 'border-b border-line'}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 font-medium">
        {item.label}<ChevronDown size={18} className="shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
      </summary>
      <p className="whitespace-pre-line pb-4 text-sm leading-relaxed text-muted sm:text-base">{item.text}</p>
    </details>
  );
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="faq-heading">
      <Heading id="faq-heading" title={title} />
      <div className={`mt-4 sm:mt-5 ${variant === 'columns' ? 'grid gap-x-10 md:grid-cols-2' : variant === 'cards' ? 'grid gap-2.5 md:grid-cols-2 md:items-start' : 'mx-auto max-w-3xl'}`}>
        {list.map((item) => entry(item, variant === 'cards'))}
      </div>
    </section>
  );
}

/** A video file the page can play itself; anything else (YouTube, Facebook) opens in its own tab. */
// A direct video file: matches "https://x.co/a.mp4?x=1" and ".webm", rejects "https://youtu.be/abc".
// https://regex101.com/?regex=%5C.%28mp4%7Cwebm%29%28%5C%3F.*%29%3F%24&testString=https%3A%2F%2Fx.co%2Fa.mp4%3Fx%3D1
const VIDEO_FILE = /\.(mp4|webm)(\?.*)?$/i;

export function VideoSection({ variant, title, gap, video, text }: Common & { variant: string; video?: string; text?: string }) {
  const { business } = useStorefront();
  if (!video) return null;
  const player = VIDEO_FILE.test(video)
    ? <video src={video} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
    : (
      <a href={video} target="_blank" rel="noopener noreferrer" className="relative grid aspect-video place-items-center rounded-xl bg-hero text-white">
        <span className="grid size-16 place-items-center rounded-full bg-white text-ink"><Play size={26} aria-hidden /></span>
        <span className="absolute bottom-3 left-4 text-sm font-medium">Watch the video</span>
      </a>
    );
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="video-heading">
      {variant === 'split' ? (
        <div className="grid items-center gap-5 md:grid-cols-[1fr_1.3fr] md:gap-10">
          <div><h2 id="video-heading" className="display-md">{title}</h2><p className="mt-2 text-sm text-muted sm:text-base">{text || business.name}</p></div>
          {player}
        </div>
      ) : (
        <div className="mx-auto max-w-4xl"><h2 id="video-heading" className="display-md">{title}</h2><div className="mt-4">{player}</div></div>
      )}
    </section>
  );
}

