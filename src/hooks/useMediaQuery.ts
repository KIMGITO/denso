// True while a CSS media query matches, and follows it as the window changes.
// Use it only when the layout itself must differ (not just its styling, which Tailwind does).
import { useEffect, useState } from 'react';

/** Tailwind's md breakpoint: tablets and laptops. */
export const WIDE_SCREEN = '(min-width: 768px)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}
