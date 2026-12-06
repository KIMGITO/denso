import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface DropdownOption { value: string; label: string }

/**
 * The website's version of the app's SearchableDropdown: a button that opens a list with a search
 * box (once there are more than a few choices), keyboard friendly, closes on outside tap or Escape.
 * Used instead of a raw <select> everywhere on the website.
 */
export function Dropdown({ value, onChange, options, label, className = '', buttonClassName = '', align = 'left' }: {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  label: string;
  className?: string;
  buttonClassName?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const listId = useId();
  const current = options.find((o) => o.value === value);
  const searchable = options.length > 6;
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t)) : options;
  }, [options, term]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); };
  }, [open]);

  // Keep the list fully on screen: if the trigger sits near a screen edge, slide the list sideways.
  useLayoutEffect(() => {
    if (!open) { setShift(0); return; }
    const fit = () => {
      const el = panel.current;
      if (!el) return;
      const margin = 8;
      const r = el.getBoundingClientRect();
      const natural = r.left - shift; // position before any shift
      const vw = document.documentElement.clientWidth;
      let dx = 0;
      if (natural + r.width > vw - margin) dx = vw - margin - (natural + r.width);
      if (natural + dx < margin) dx = margin - natural;
      setShift(dx);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pick = (v: string) => { onChange(v); setOpen(false); setTerm(''); };

  return (
    <div ref={root} className={`relative ${className}`} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-full min-h-10 w-full items-center justify-between gap-2 text-sm font-medium capitalize ${buttonClassName}`}
      >
        <span className="truncate">{current?.label ?? label}</span>
        <ChevronDown size={15} className={`shrink-0 text-muted transition ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div ref={panel} style={shift ? { transform: `translateX(${shift}px)` } : undefined} className={`absolute top-full z-50 mt-1 w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-line bg-white shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {searchable && (
            <label className="relative block border-b border-line">
              <span className="sr-only">Search {label}</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
              <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search" className="h-10 w-full bg-transparent pl-9 pr-3 text-sm focus:outline-none" />
            </label>
          )}
          <ul id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto py-1">
            {shown.map((o) => (
              <li key={o.value} role="option" aria-selected={o.value === value}>
                <button type="button" onClick={() => pick(o.value)} className={`flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left text-sm capitalize hover:bg-shell ${o.value === value ? 'font-semibold text-ember' : ''}`}>
                  <span className="truncate">{o.label}</span>
                  {o.value === value && <Check size={15} aria-hidden />}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-3 text-sm text-muted">Nothing found</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
