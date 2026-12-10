// src/components/shared/FloatingButton.tsx
// A small round floating button that can be dragged out of the way. Drag it anywhere; on
// release it snaps to the nearest side edge, stays inside the safe areas (below the header and
// status bar, above the bottom nav and the phone's bar) and remembers where it was left.
// A tap (no drag) presses it. For its first seconds on a screen it nudges about with a pulsing
// ring (.fab-drag-hint in index.css) so people see it can be moved.

import React, { useCallback, useEffect, useRef, useState } from 'react';

const SIZE = 44;
const EDGE = 12;
/** Header height when the header can't be measured. */
const HEADER_FALLBACK = 56;
/** Below this width the phone bottom nav shows. */
const PHONE_NAV_BELOW = 768;
/** Room above the phone bottom nav, and above the phone's own bar on wide screens. */
const NAV_ROOM = 76;
const BAR_ROOM = 16;
/** How long the "drag me" hint plays. */
const HINT_MS = 2900;
/** Pixels a press must move before it counts as a drag, not a tap. */
const DRAG_START_PX = 6;

/**
 * Where a floating thing of this size may sit: below the header and status bar, above the
 * bottom nav and the phone's bar, inside the side insets. Shared with EditorActionBar.
 */
export function floatingBounds(width: number, height: number) {
  const css = getComputedStyle(document.documentElement);
  const px = (v: string) => parseFloat(css.getPropertyValue(v)) || 0;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const vw = window.visualViewport?.width ?? window.innerWidth;
  const header = document.querySelector('.app-header')?.getBoundingClientRect().bottom ?? px('--inset-top') + HEADER_FALLBACK;
  // Room the bottom nav leaves on phones (--mobile-nav-space), or just the phone's bar on wide screens.
  const bottomRoom = px('--inset-bottom') + (vw < PHONE_NAV_BELOW ? NAV_ROOM : BAR_ROOM);
  const minTop = Math.max(px('--inset-top'), header) + EDGE;
  const minLeft = px('--inset-left') + EDGE;
  return {
    vw,
    vh,
    minTop,
    maxTop: Math.max(minTop, vh - bottomRoom - height),
    minLeft,
    maxLeft: Math.max(minLeft, vw - px('--inset-right') - EDGE - width),
  };
}

const bounds = () => floatingBounds(SIZE, SIZE);

type Spot = { side: 'left' | 'right'; top: number };

export function FloatingButton({ id, icon, label, onClick, className = 'bg-violet-600 text-white hover:bg-violet-500' }: {
  /** Remembers the position per button. */
  id: string;
  icon: React.ReactNode;
  /** Tooltip and screen-reader name. */
  label: string;
  onClick: () => void;
  className?: string;
}) {
  const key = `fab-spot:${id}`;
  const [spot, setSpot] = useState<Spot | null>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) || 'null');
      return s && (s.side === 'left' || s.side === 'right') && typeof s.top === 'number' ? s : null;
    } catch {
      return null;
    }
  });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const [, force] = useState(0);
  // The "you can drag me" hint plays once per screen visit and stops as soon as it is touched.
  const [hint, setHint] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(t);
  }, []);

  // Keep it on screen when the window turns or the keyboard opens.
  useEffect(() => {
    const re = () => force((n) => n + 1);
    window.addEventListener('resize', re);
    window.visualViewport?.addEventListener('resize', re);
    return () => {
      window.removeEventListener('resize', re);
      window.visualViewport?.removeEventListener('resize', re);
    };
  }, []);

  const place = useCallback((): { left: number; top: number } => {
    const b = bounds();
    if (drag) return { left: Math.min(b.maxLeft, Math.max(b.minLeft, drag.x)), top: Math.min(b.maxTop, Math.max(b.minTop, drag.y)) };
    const s = spot ?? { side: 'right' as const, top: b.maxTop };
    return { left: s.side === 'left' ? b.minLeft : b.maxLeft, top: Math.min(b.maxTop, Math.max(b.minTop, s.top)) };
  }, [drag, spot]);

  const pos = place();

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    setHint(false);
    start.current = { x: e.clientX, y: e.clientY, ox: pos.left, oy: pos.top, moved: false };
    btn.current?.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    s.moved = true;
    setDrag({ x: s.ox + dx, y: s.oy + dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    btn.current?.releasePointerCapture?.(e.pointerId);
    if (!s) return;
    if (!s.moved) {
      onClick();
      return;
    }
    const b = bounds();
    const p = place();
    const next: Spot = { side: p.left + SIZE / 2 < b.vw / 2 ? 'left' : 'right', top: p.top };
    setDrag(null);
    setSpot(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private window: position just isn't remembered */
    }
  };

  return (
    <button
      ref={btn}
      type="button"
      aria-label={label}
      title={`${label} (drag to move)`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { start.current = null; setDrag(null); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      // margin 0: a parent's space-y-* must not push a fixed button off its spot.
      style={{ left: pos.left, top: pos.top, width: SIZE, height: SIZE, margin: 0, touchAction: 'none' }}
      className={`${hint && !drag ? 'fab-drag-hint ' : ''}fixed z-40 grid place-items-center rounded-full shadow-lg ring-2 ring-white/70 dark:ring-slate-900/70 select-none cursor-grab active:cursor-grabbing [&>svg]:size-5 ${
        drag ? 'scale-110 opacity-90' : 'transition-[left,top] duration-200 ease-out'
      } ${className}`}
    >
      {icon}
    </button>
  );
}

export default FloatingButton;
