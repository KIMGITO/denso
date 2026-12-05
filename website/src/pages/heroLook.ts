// Class names for the home banner's look (website/src/siteLook.ts). Pure functions, so they can be
// tested. Every class is written out in full so Tailwind finds it. With the original look the
// results are exactly the classes the banner always had.
import type { heroLayout } from '../heroSlides';
import type { ArrowStyle, Corners, MarkerStyle } from '../siteLook';

/** The shape of the two arrow buttons; null = no arrows (swipe, and markers, only). */
export function arrowClass(style: ArrowStyle): string | null {
  switch (style) {
    case 'round': return 'size-9 rounded-full bg-white text-ink shadow-soft transition hover:bg-ember hover:text-white';
    case 'square': return 'size-9 rounded-md bg-white text-ink shadow-soft transition hover:bg-ember hover:text-white';
    case 'pill': return 'h-9 w-12 rounded-full bg-white text-ink shadow-soft transition hover:bg-ember hover:text-white';
    case 'bar': return 'h-20 w-7 rounded-md bg-white/85 text-ink transition hover:bg-ember hover:text-white';
    default: return null;
  }
}

export function cornerClass(corners: Corners): string {
  return corners === 'square' ? 'rounded-none' : corners === 'slight' ? 'rounded-lg' : 'rounded-2xl';
}

/** Corners of a picture tile (smaller than the banner panel's). */
export function tileCornerClass(corners: Corners): string {
  return corners === 'square' ? 'rounded-none' : corners === 'slight' ? 'rounded-md' : 'rounded-xl';
}

/** The section's side margins: none when the banner runs the full width of the page. */
export const bannerGutter = (width: 'inset' | 'full') => (width === 'full' ? '' : 'site-gutter ');

/** "2 / 4" for numbered markers; null for the others (dots and lines are drawn, not written). */
export function markerText(style: MarkerStyle, index: number, total: number): string | null {
  return style === 'numbers' ? `${index + 1} / ${total}` : null;
}

/** The box around a slide's words: the plain column, or (picture behind) a shaded box so the words stay readable. */
export function slideTextClasses(layout: Pick<ReturnType<typeof heroLayout>, 'side' | 'align' | 'place'>): string {
  if (layout.side !== 'background') return layout.align === 'centre' ? 'sm:text-center' : '';
  const place = layout.place === 'top' ? 'self-start' : layout.place === 'middle' ? 'self-center' : 'self-end';
  return `relative z-10 w-full max-w-xl rounded-xl bg-black/55 p-4 text-white sm:p-6 ${place} ${layout.align === 'centre' ? 'mx-auto text-center' : ''}`.trim();
}
