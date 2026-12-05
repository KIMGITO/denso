// What the footer's look decides: which link columns show, and the colours for the chosen band.
// Plain functions, so they can be tested. The bottom bar (copyright, Terms, Privacy, version,
// Powered by, Back to top) is drawn by Layout.tsx outside anything chosen here.
import type { FooterBackground, FooterLink, FooterLook, FooterSource } from './siteLook';

export type BuiltInColumns = Record<Exclude<FooterSource, 'own'>, { title: string; links: FooterLink[] }>;

/** The columns to draw, in order: hidden ones skipped, a column's own title or the built-in one. */
export function footerColumns(f: Pick<FooterLook, 'columns'>, builtIn: BuiltInColumns): { title: string; links: FooterLink[] }[] {
  const out: { title: string; links: FooterLink[] }[] = [];
  for (const col of f.columns) {
    if (col.hidden) continue;
    if (col.source === 'own') {
      const links = col.links ?? [];
      if (links.length > 0) out.push({ title: col.title?.trim() || 'Links', links });
    } else {
      out.push({ title: col.title?.trim() || builtIn[col.source].title, links: builtIn[col.source].links });
    }
  }
  return out;
}

export interface FooterTheme {
  band: string;
  /** Body text, quiet text and the hover colour. */
  text: string; muted: string; strong: string; hover: string;
  divider: string; icon: string;
  /** The quietest text, used in the bottom bar. */
  faint: string;
  /** The round Back to top button and the Powered by pill. */
  topButton: string; pill: string;
}

const DARK: FooterTheme = {
  band: 'bg-hero text-white', text: 'text-white/75', muted: 'text-white/70', strong: 'text-white', hover: 'hover:text-white',
  divider: 'border-white/15', icon: 'text-white/60', faint: 'text-white/60', topButton: 'border-white/25 hover:border-white', pill: 'bg-white text-ink',
};
const LIGHT: FooterTheme = {
  band: 'bg-white text-ink border-t border-line', text: 'text-ink/75', muted: 'text-ink/70', strong: 'text-ink', hover: 'hover:text-ink',
  divider: 'border-line', icon: 'text-ink/60', faint: 'text-ink/60', topButton: 'border-line hover:border-ink', pill: 'bg-ink text-white',
};
const PAGE: FooterTheme = { ...LIGHT, band: 'bg-cream text-ink border-t border-line' };

export function footerTheme(f: Pick<FooterLook, 'background'> & { background: FooterBackground }): FooterTheme {
  return f.background === 'light' ? LIGHT : f.background === 'page' ? PAGE : DARK;
}

/** Grid classes for 1 to 4 columns, written out in full so Tailwind finds them. */
export const COLUMN_GRID: Record<number, string> = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' };
