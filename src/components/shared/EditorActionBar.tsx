// src/components/shared/EditorActionBar.tsx
// The one Save / Undo / Preview / Publish bar for every editor that shapes the website (the
// Website workspace, campaigns). It floats over the page as a small pill instead of a pinned
// card, so the editor keeps the whole screen: drag it by its grip anywhere (it stays clear of the
// header and the phone's bottom nav) and it remembers the spot per editor on this device.
// Double-click the grip (or press Home on it) to send it back to the bottom middle.
//
// The pill holds a status chip and the main actions; on phones only the main (primary) action
// keeps its words, the rest are icons with names for screen readers. Everything longer (what
// the status means, problems to fix, confirmations, rarely used actions) opens in a panel next
// to the pill when the status chip is tapped, or by itself while a confirmation is waiting.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import { floatingBounds } from './FloatingButton';

export type BarTone = 'primary' | 'secondary' | 'danger';

/** Button style inside the bar; also used by buttons other screens drop into its slot. */
export function barButtonClass(tone: BarTone = 'secondary') {
  const base =
    'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed [&>svg]:size-4 [&>svg]:shrink-0';
  if (tone === 'primary') return `${base} bg-brand-500 px-3.5 text-slate-950 hover:bg-brand-600`;
  if (tone === 'danger') return `${base} text-red-600 hover:bg-red-500/10 dark:text-red-400`;
  return `${base} text-app-text hover:bg-app-bg`;
}

export type EditorAction = {
  id: string;
  label: string;
  /** Shorter words for a primary action on phones ("Save" for "Save to draft"). */
  short?: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: BarTone;
  /** Tooltip, e.g. why it is disabled. Defaults to the label. */
  title?: string;
};

/** saved = nothing waiting (green), changed = saved but not live (amber), problem = needs a look (red). */
export type BarState = 'saved' | 'changed' | 'problem';

const DOT: Record<BarState, string> = { saved: 'bg-emerald-500', changed: 'bg-amber-500', problem: 'bg-red-500' };

/** Gap between the pill and its panel, and the panel's widest size. */
const PANEL_GAP = 8;
const PANEL_MAX = 384;
const SIDE_ROOM = 16;
/** Pixels a press on the grip must move before it counts as a drag. */
const DRAG_START_PX = 4;
/** How far one arrow-key press moves the pill. */
const KEY_STEP = 24;
/** Fallback size before the pill is measured. */
const FALLBACK_W = 280;
const FALLBACK_H = 48;

type Spot = { x: number; y: number };

const HALF = 0.5;
const half = (n: number) => n * HALF;

function readSpot(key: string): Spot | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) || 'null');
    return s && typeof s.x === 'number' && typeof s.y === 'number' ? s : null;
  } catch {
    return null;
  }
}

function saveSpot(key: string, spot: Spot | null) {
  try {
    if (spot) localStorage.setItem(key, JSON.stringify(spot));
    else localStorage.removeItem(key);
  } catch {
    /* private window: the spot just isn't remembered */
  }
}

export function EditorActionBar({
  id, label, state, stateLabel, actions, panel, keepPanelOpen = false, alert = false, slotRef, children,
}: {
  /** Remembers the position per editor. */
  id: string;
  /** Screen-reader name of the bar, e.g. "Website actions". */
  label: string;
  state: BarState;
  /** One or two words beside the dot: "Live", "Not published", "Unsaved". */
  stateLabel: string;
  actions: EditorAction[];
  /** The longer story: status, problems, confirmations, rare actions. */
  panel?: React.ReactNode;
  /** Keeps the panel open (a confirmation is waiting). */
  keepPanelOpen?: boolean;
  /** Shows a red mark on the status chip: there is something in the panel to read. */
  alert?: boolean;
  /** A spot ahead of the actions where a screen drops its own buttons (Undo, Save). */
  slotRef?: (el: HTMLSpanElement | null) => void;
  /** Extra buttons placed ahead of the actions. */
  children?: React.ReactNode;
}) {
  const key = `editor-bar:${id}`;
  const pill = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(() => readSpot(key));
  const [drag, setDrag] = useState<Spot | null>(null);
  const [size, setSize] = useState({ w: FALLBACK_W, h: FALLBACK_H });
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  const start = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const showPanel = Boolean(panel) && (open || keepPanelOpen);

  // The pill changes width as screens add buttons; keep it measured so it stays on screen.
  useLayoutEffect(() => {
    const el = pill.current;
    if (!el) return;
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const re = () => force((n) => n + 1);
    window.addEventListener('resize', re);
    window.visualViewport?.addEventListener('resize', re);
    return () => {
      window.removeEventListener('resize', re);
      window.visualViewport?.removeEventListener('resize', re);
    };
  }, []);

  // Escape closes the panel (unless a confirmation is waiting there).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const place = useCallback(() => {
    const b = floatingBounds(size.w, size.h);
    const clamp = (p: Spot) => ({
      left: Math.min(b.maxLeft, Math.max(b.minLeft, p.x)),
      top: Math.min(b.maxTop, Math.max(b.minTop, p.y)),
    });
    // Default: bottom middle, where thumbs reach it.
    return { ...clamp(drag ?? spot ?? { x: half(b.vw - size.w), y: b.maxTop }), b };
  }, [drag, spot, size]);

  const pos = place();

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, ox: pos.left, oy: pos.top, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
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
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    start.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (!s?.moved) return;
    const next = { x: place().left, y: place().top };
    setDrag(null);
    setSpot(next);
    saveSpot(key, next);
  };
  const moveTo = (next: Spot | null) => {
    setSpot(next);
    saveSpot(key, next);
  };
  const onGripKey = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] };
    if (e.key === 'Home') { e.preventDefault(); moveTo(null); return; }
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    moveTo({ x: pos.left + d[0], y: pos.top + d[1] });
  };

  // The panel opens on the side of the pill with more room; the chevron points where it opens.
  const below = pos.top + half(size.h) < half(pos.b.vh);
  const Chevron = showPanel === below ? ChevronUp : ChevronDown;
  const detailsWord = showPanel ? 'Hide details' : 'Show details';
  const chipTitle = panel ? detailsWord : stateLabel;
  const panelWidth = Math.min(PANEL_MAX, pos.b.vw - SIDE_ROOM - SIDE_ROOM);
  const panelLeft = Math.min(pos.b.vw - SIDE_ROOM - panelWidth, Math.max(SIDE_ROOM, pos.left + half(size.w) - half(panelWidth)));
  const panelStyle: React.CSSProperties = below
    ? { left: panelLeft, top: pos.top + size.h + PANEL_GAP, width: panelWidth, maxHeight: pos.b.vh - (pos.top + size.h + PANEL_GAP) - SIDE_ROOM }
    : { left: panelLeft, bottom: pos.b.vh - pos.top + PANEL_GAP, width: panelWidth, maxHeight: pos.top - PANEL_GAP - SIDE_ROOM };

  return createPortal(
    <>
      {showPanel && (
        <div
          role="dialog"
          aria-label={`${label}: details`}
          style={panelStyle}
          className="fixed z-40 space-y-2 overflow-y-auto rounded-2xl border border-app-border bg-app-card p-3 text-sm text-app-text shadow-xl"
        >
          {panel}
        </div>
      )}
      <div
        ref={pill}
        role="toolbar"
        aria-label={label}
        style={{ left: pos.left, top: pos.top, margin: 0 }}
        className={`fixed z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 rounded-full border border-app-border bg-app-card/95 p-1 shadow-lg backdrop-blur ${
          drag ? 'opacity-90 shadow-2xl' : 'transition-[left,top] duration-200 ease-out'
        }`}
      >
        <button
          type="button"
          aria-label="Move this bar (arrow keys; Home puts it back)"
          title="Drag to move. Double-click to put it back."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { start.current = null; setDrag(null); }}
          onDoubleClick={() => moveTo(null)}
          onKeyDown={onGripKey}
          style={{ touchAction: 'none' }}
          className="grid h-9 w-6 shrink-0 cursor-grab place-items-center rounded-full text-app-text-muted hover:bg-app-bg active:cursor-grabbing"
        >
          <GripVertical size={16} />
        </button>
        <button
          type="button"
          disabled={!panel}
          aria-expanded={panel ? showPanel : undefined}
          title={chipTitle}
          onClick={() => setOpen((o) => !o)}
          className="relative inline-flex h-9 min-w-0 shrink items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-app-text hover:bg-app-bg disabled:hover:bg-transparent"
        >
          <span className={`size-2.5 shrink-0 rounded-full ${DOT[state]}`} aria-hidden />
          <span className="max-w-[9rem] truncate max-sm:max-w-[6.5rem]">{stateLabel}</span>
          {panel && <Chevron size={14} className="shrink-0 max-sm:hidden" />}
          {alert && <span className="absolute right-1 top-1 size-2 rounded-full bg-red-500 ring-2 ring-app-card" aria-label="Something needs a look" />}
        </button>
        <span className="mx-0.5 h-6 w-px shrink-0 bg-app-border" aria-hidden />
        <div className="scrollbar-none flex min-w-0 items-center gap-0.5 overflow-x-auto">
          {slotRef && <span ref={slotRef} className="contents" />}
          {children}
          {actions.map((a) => {
            // Phones: only a primary action that can be pressed keeps its words.
            const primary = a.tone === 'primary' && !a.disabled;
            return (
              <button
                key={a.id}
                type="button"
                className={barButtonClass(a.tone)}
                disabled={a.disabled}
                onClick={a.onClick}
                title={a.title ?? a.label}
                aria-label={a.label}
              >
                {a.icon}
                {primary
                  ? <><span className="max-sm:hidden">{a.label}</span><span className="sm:hidden">{a.short ?? a.label}</span></>
                  : <span className={a.tone === 'primary' ? 'max-sm:sr-only' : 'max-lg:sr-only'}>{a.label}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </>,
    document.body,
  );
}

const ROW_TONE = {
  error: 'rounded-xl bg-red-500/10 p-2.5 text-red-700 dark:text-red-400',
  warn: 'rounded-xl bg-amber-500/10 p-2.5 text-amber-800 dark:text-amber-300',
} as const;

/** A row in the bar's panel: words on the left, its buttons on the right (stacked on phones). */
export function BarPanelRow({ tone, children, actions }: { tone?: 'warn' | 'error'; children: React.ReactNode; actions?: React.ReactNode }) {
  const box = tone ? ROW_TONE[tone] : '';
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${box}`}>
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {actions && <div className="flex flex-wrap gap-1.5">{actions}</div>}
    </div>
  );
}

/** Plain bordered button for inside the panel. */
export const panelButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-app-border bg-app-card px-3 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:opacity-50 [&>svg]:size-4';
export const panelPrimaryClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-slate-950 transition hover:bg-brand-600 disabled:opacity-50 [&>svg]:size-4';
export const panelDangerClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50 [&>svg]:size-4';

export default EditorActionBar;
