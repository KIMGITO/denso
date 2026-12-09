// Category looks added to the home page's "Categories" section (engine/layout.ts):
// mosaic, rows, wide, pillpics, squares and cover. The category's picture is its first product
// photo unless the owner picked a product (and photo) for that spot in the Homepage builder.
// Every look swipes or stacks on phones and opens out from tablets up.
import { ArrowRight } from 'lucide-react';
import type { SpotPick } from '../engine/layout';
import { categoryPath } from '../paths';
import { useStorefront } from '../store';
import { NoPicture, tintFor } from '../ui';
import { topCategories } from './HomeSections';

export type CategoryLook = 'mosaic' | 'rows' | 'wide' | 'pillpics' | 'squares' | 'cover';

function Picture({ image, name, className = '' }: { image?: string; name: string; className?: string }) {
  return image
    ? <img src={image} alt="" loading="lazy" className={`size-full object-cover transition duration-500 group-hover:scale-[1.04] ${tintFor(name)} ${className}`} />
    : <NoPicture text={name} />;
}

/** A picture card with the name over its lower edge. */
function Card({ name, count, image, className }: { name: string; count: number; image?: string; className: string }) {
  return (
    <a href={categoryPath(name)} className={`group relative block overflow-hidden rounded-xl ${className}`}>
      <Picture image={image} name={name} />
      <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 text-white sm:p-4">
        <span className="min-w-0">
          <span className="block truncate font-display text-base capitalize leading-tight sm:text-lg" style={{ fontWeight: 'var(--heading-weight, 600)' }}>{name}</span>
          <span className="text-xs opacity-85">{count} {count === 1 ? 'item' : 'items'}</span>
        </span>
        <ArrowRight size={16} className="shrink-0" aria-hidden />
      </span>
    </a>
  );
}

export default function CategoryLooks({ look, title, gap, picks }: { look: CategoryLook; title: string; gap: string; picks: readonly (SpotPick | null)[] }) {
  const { products } = useStorefront();
  const max = look === 'mosaic' ? 5 : look === 'cover' ? 5 : look === 'pillpics' ? 16 : 8;
  const categories = topCategories(products, max, picks);
  if (categories.length < 2) return null;
  const [first, ...rest] = categories;

  let body;
  if (look === 'mosaic') {
    body = (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:grid-rows-2">
        <Card {...first} className="col-span-2 aspect-[4/3] lg:row-span-2 lg:aspect-auto lg:min-h-[22rem]" />
        {rest.map((c) => <Card key={c.name} {...c} className="aspect-square" />)}
      </div>
    );
  } else if (look === 'cover') {
    body = (
      <div className="space-y-2.5 sm:space-y-4">
        <Card {...first} className="aspect-[16/9] md:aspect-[21/8]" />
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4">
          {rest.map((c) => <Card key={c.name} {...c} className="aspect-[4/3]" />)}
        </div>
      </div>
    );
  } else if (look === 'wide') {
    body = (
      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
        {categories.map((c) => <Card key={c.name} {...c} className="aspect-[16/9]" />)}
      </div>
    );
  } else if (look === 'rows') {
    body = (
      <ul className="grid gap-x-8 md:grid-cols-2">
        {categories.map((c) => (
          <li key={c.name} className="border-b border-line">
            <a href={categoryPath(c.name)} className="group flex items-center gap-3 py-3">
              <span className="block size-14 shrink-0 overflow-hidden rounded-lg bg-sand sm:size-16"><Picture image={c.image} name={c.name} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium capitalize">{c.name}</span>
                <span className="text-xs text-muted">{c.count} {c.count === 1 ? 'item' : 'items'}</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-ember" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (look === 'pillpics') {
    body = (
      <ul className="pill-row gap-2">
        {categories.map((c) => (
          <li key={c.name}>
            <a href={categoryPath(c.name)} className="btn btn-secondary min-h-11 gap-2 pl-1.5 capitalize">
              <span className="block size-8 shrink-0 overflow-hidden rounded-full bg-sand"><Picture image={c.image} name={c.name} /></span>
              {c.name}
            </a>
          </li>
        ))}
      </ul>
    );
  } else {
    // squares: a swipe of square cards on phones, a grid from tablets up, name under each.
    body = (
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {categories.map((c) => (
          <li key={c.name} className="w-[40vw] max-w-[12rem] shrink-0 snap-start sm:w-auto sm:max-w-none">
            <a href={categoryPath(c.name)} className="group block">
              <span className="block aspect-square overflow-hidden rounded-2xl bg-sand"><Picture image={c.image} name={c.name} /></span>
              <span className="mt-2 block truncate text-sm font-medium capitalize">{c.name}</span>
              <span className="text-xs text-muted">{c.count} {c.count === 1 ? 'item' : 'items'}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="categories-heading">
      <h2 id="categories-heading" className="display-md">{title}</h2>
      <div className="mt-4 sm:mt-5">{body}</div>
    </section>
  );
}
