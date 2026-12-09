// More looks for "Customer reviews" (engine/layout.ts testimonials): grid, wall, big, compact,
// summary and swipe. They show the same best reviews as the other looks (4 stars or more with
// something to say, usePicks) and draw nothing extra when there are none: the caller falls
// back to the plain "write a review" card.
import type { ReactNode } from 'react';
import type { Review } from '../api';
import { useStorefront } from '../store';
import { tintFor } from '../ui';
import { ReviewsHeading, usePicks } from './HomeShowcase';
import { reviewStats, Stars } from './Reviews';

export type ReviewLook = 'grid' | 'wall' | 'big' | 'compact' | 'summary' | 'swipe';

const initial = (r: Review) => r.name.trim().charAt(0) || '?';

function Avatar({ review }: { review: Review }) {
  return <span className={`grid size-9 shrink-0 place-items-center rounded-full font-display text-base font-semibold uppercase text-ink/70 ${tintFor(review.name)}`} aria-hidden>{initial(review)}</span>;
}

function Quote({ review, large = false }: { review: Review; large?: boolean }) {
  return (
    <figure className="flex h-full flex-col rounded-xl border border-line bg-white p-4 sm:p-5">
      <Stars rating={review.rating} size={15} />
      <blockquote className={`mt-2 flex-1 leading-relaxed ${large ? 'text-lg sm:text-xl' : 'text-sm sm:text-[0.9375rem]'}`}>
        {review.title && <p className="font-medium">{review.title}</p>}
        <p className={`${large ? 'line-clamp-6' : 'line-clamp-4'} text-ink/85`}>{review.body}</p>
      </blockquote>
      <figcaption className="mt-3 flex items-center gap-2.5 text-sm"><Avatar review={review} /><span className="truncate font-medium">{review.name}</span></figcaption>
    </figure>
  );
}

export default function ReviewLooks({ look, title, gap, fallback }: { look: ReviewLook; title: string; gap: string; fallback: ReactNode }) {
  const { reviews = [] } = useStorefront();
  const max = look === 'grid' ? 6 : look === 'compact' ? 6 : look === 'swipe' ? 8 : look === 'big' ? 4 : 4;
  const picks = usePicks(reviews, max);
  if (picks.length === 0) return <>{fallback}</>;
  const [first, ...rest] = picks;
  let body;
  if (look === 'grid') {
    body = <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">{picks.map((r) => <li key={r.id}><Quote review={r} /></li>)}</ul>;
  } else if (look === 'wall') {
    body = <ul className="grid gap-3 sm:gap-5 md:grid-cols-2">{picks.map((r) => <li key={r.id}><Quote review={r} large /></li>)}</ul>;
  } else if (look === 'big') {
    body = (
      <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Quote review={first} large />
        {rest.length > 0 && <ul className="grid gap-2.5 sm:gap-4">{rest.slice(0, 2).map((r) => <li key={r.id}><Quote review={r} /></li>)}</ul>}
      </div>
    );
  } else if (look === 'compact') {
    body = (
      <ul className="grid gap-x-8 md:grid-cols-2">
        {picks.map((r) => (
          <li key={r.id} className="flex gap-3 border-b border-line py-3">
            <Avatar review={r} />
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-x-2"><span className="font-medium">{r.name}</span><Stars rating={r.rating} size={13} /></div><p className="line-clamp-2 text-sm text-muted">{r.body}</p></div>
          </li>
        ))}
      </ul>
    );
  } else if (look === 'summary') {
    const { count, average } = reviewStats(reviews);
    body = (
      <div className="grid items-center gap-4 lg:grid-cols-[auto_1fr] lg:gap-8">
        <div className="rounded-xl bg-shell p-5 text-center sm:p-8">
          <p className="font-display text-5xl tabular-nums">{average.toFixed(1)}</p>
          <div className="mt-2 flex justify-center"><Stars rating={average} size={18} /></div>
          <p className="mt-1 text-sm text-muted">from {count} {count === 1 ? 'review' : 'reviews'}</p>
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-3 sm:gap-4">{picks.slice(0, 3).map((r) => <li key={r.id}><Quote review={r} /></li>)}</ul>
      </div>
    );
  } else {
    body = (
      <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {picks.map((r) => <li key={r.id} className="w-[80vw] max-w-xs shrink-0 snap-start"><Quote review={r} /></li>)}
      </ul>
    );
  }
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="testimonials-heading">
      <ReviewsHeading title={title} reviews={reviews} />
      <div className="mt-5 sm:mt-6">{body}</div>
    </section>
  );
}
