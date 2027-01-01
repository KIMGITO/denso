// Small round pending-count badge used by the side menu and the phone bar. Always a circle
// (equal width and height), centred number, tabular digits, "9+" above nine, hidden at zero.
import { badgeLabel } from '../../utils/navBadges';

export default function CountBadge({
  count,
  className = '',
  label,
}: {
  count: number;
  /** Position classes from the caller (e.g. absolute -top-1 -right-1). */
  className?: string;
  /** Screen-reader text, e.g. "3 waiting". */
  label?: string;
}) {
  const text = badgeLabel(count);
  if (!text) return null;
  return (
    <span
      aria-label={label ?? `${count} waiting`}
      className={`inline-flex items-center justify-center shrink-0 w-[18px] h-[18px] rounded-full bg-amber-500 text-slate-950 text-[10px] leading-none font-bold tabular-nums shadow-xs pointer-events-none ${className}`}
    >
      {text}
    </span>
  );
}

/**
 * The count beside a tab, pill or segment label: the same look everywhere (amber), so a count
 * always reads the same. `on` when it sits on a filled, chosen item. Hidden at zero.
 */
export function TabCount({ n, on }: { n?: number | null; on?: boolean }) {
  if (!n) return null;
  return (
    <span className={`shrink-0 min-w-[18px] rounded-full px-1.5 text-center text-[10px] font-semibold leading-4 tabular-nums ${on ? 'bg-current/20' : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'}`}>
      {n > 99 ? '99+' : n}
    </span>
  );
}
