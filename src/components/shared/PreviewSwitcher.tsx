// src/components/shared/PreviewSwitcher.tsx
// An editor with a preview, for every screen that has both. Wide screens show them side by side.
// On a phone only one shows at a time and a small floating button (draggable, remembers its spot)
// flips between them: "Preview" while editing, "Back to editing" while previewing. Both panes stay
// mounted, so nothing typed or loaded is lost and each pane keeps its scroll position.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Pencil } from 'lucide-react';
import { FloatingButton } from './FloatingButton';

/** Below this width (px) only one pane shows. */
export const SIDE_BY_SIDE_FROM = 1024;

/** True from `px` wide up. */
export function useWideScreen(px = SIDE_BY_SIDE_FROM): boolean {
  const query = `(min-width: ${px}px)`;
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

/** The nearest ancestor that scrolls (the screen body), else the page. */
function scroller(from: HTMLElement | null): HTMLElement {
  for (let el = from?.parentElement ?? null; el; el = el.parentElement) {
    const o = getComputedStyle(el).overflowY;
    if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

export function PreviewSwitcher({ id, editor, preview, className = '', breakpoint = SIDE_BY_SIDE_FROM, sideClassName = 'lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]' }: {
  /** Remembers where the floating button was left, per editor. */
  id: string;
  editor: React.ReactNode;
  preview: React.ReactNode;
  className?: string;
  /** Width (px) from which both panes show side by side; match it to the column classes. */
  breakpoint?: number;
  /** Column widths when side by side. */
  sideClassName?: string;
}) {
  const wide = useWideScreen(breakpoint);
  const [showing, setShowing] = useState<'editor' | 'preview'>('editor');
  const root = useRef<HTMLDivElement>(null);
  const offsets = useRef<Record<'editor' | 'preview', number>>({ editor: 0, preview: 0 });

  const flip = useCallback(() => {
    const el = scroller(root.current);
    const from = showing;
    const to = from === 'editor' ? 'preview' : 'editor';
    offsets.current[from] = el.scrollTop;
    setShowing(to);
    requestAnimationFrame(() => { el.scrollTop = offsets.current[to]; });
  }, [showing]);

  const editing = showing === 'editor';
  return (
    <div ref={root} className={`grid gap-5 ${sideClassName} ${className}`}>
      <div className={`min-w-0 ${wide || editing ? '' : 'hidden'}`}>{editor}</div>
      <div className={`min-w-0 ${wide || !editing ? '' : 'hidden'}`}>{preview}</div>
      {!wide && (
        <FloatingButton
          id={`preview-switch:${id}`}
          icon={editing ? <Eye /> : <Pencil />}
          label={editing ? 'Preview' : 'Back to editing'}
          onClick={flip}
          className="bg-brand-500 text-slate-950 hover:bg-brand-600"
        />
      )}
    </div>
  );
}

export default PreviewSwitcher;
