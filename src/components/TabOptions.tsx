import React, { useEffect, useRef } from "react";
import { TabCount } from "./shared/CountBadge";

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  /** A count shown beside the label. Zero hides it. */
  badge?: number;
  /** Shows a small dot, for something new inside the tab. */
  dot?: boolean;
  /** `data-shortcut` name, so global search and page keys can open this tab. */
  shortcut?: string;
  /** Names of shortcuts on buttons inside this tab, so they work while it is closed. */
  within?: string;
}

interface TabsProps<T extends string> {
  tabs: TabOption<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
  className?: string;
  /** Extra classes merged onto each individual tab button. */
  tabClassName?: string;
  /**
   * bar: the screen's main tabs, a full-width segment bar (as on Buying and Finance).
   * pills: a second level inside a tab, or a filter; same pills as GroupedTabs' second row.
   */
  variant?: "bar" | "pills";
}

/** Keeps the chosen tab in view when a row of tabs is wider than the phone. */
function useActiveInView(activeKey: string) {
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const el = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !el || row.scrollWidth <= row.clientWidth) return;
    const left = el.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + el.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: Math.max(0, left - 24), behavior: "smooth" });
    }
  }, [activeKey]);
  return rowRef;
}

function Badge({ n, on }: { n?: number; on?: boolean }) {
  return <TabCount n={n} on={on} />;
}

export function Tabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  className = "",
  tabClassName = "",
  variant,
}: TabsProps<T>) {
  const rowRef = useActiveInView(activeTab);
  // Older callers asked for pills with tabClassName="rounded-full".
  const pills = variant === "pills" || (!variant && /\brounded-full\b/.test(tabClassName));
  const extra = tabClassName.replace(/\b(rounded-full|shrink-0|whitespace-nowrap)\b/g, "").trim();
  return (
    <div
      ref={rowRef}
      role="tablist"
      // bar: equal parts filling the row; a label never wraps, and when the parts don't fit
      // (many tabs on a phone) the row scrolls sideways at their own width instead of squeezing.
      className={pills
        ? `tab-row flex items-center gap-1.5 overflow-x-auto scrollbar-none ${className}`
        : `tab-row grid grid-flow-col auto-cols-[minmax(max-content,1fr)] gap-1 overflow-x-auto scrollbar-none rounded-xl bg-app-card p-1 ring-1 ring-app-border ${className}`}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            data-shortcut={tab.shortcut}
            data-shortcut-within={isActive ? undefined : tab.within}
            onClick={() => onChange(tab.id)}
            className={pills
              ? `${PILL} ${isActive ? PILL_ON : PILL_OFF} ${extra}`
              : `${BAR} ${isActive ? BAR_ON : BAR_OFF} ${extra}`}
          >
            {tab.dot && <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-red-500" />}
            {tab.icon && <span className={`shrink-0 [&>svg]:size-3.5 ${pills ? "" : "hidden sm:inline-flex"}`}>{tab.icon}</span>}
            {tab.label}
            <Badge n={tab.badge} on={isActive} />
          </button>
        );
      })}
    </div>
  );
}

/** Shared looks, so every tab row of one level is the same. */
const BAR = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer";
const BAR_ON = "bg-amber-500 text-slate-950 shadow-xs";
const BAR_OFF = "text-app-text-muted hover:text-app-text";
const PILL = "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition";
const PILL_ON = "bg-app-text text-app-bg";
const PILL_OFF = "bg-app-card text-app-text ring-1 ring-app-border hover:bg-app-bg";

export interface TabGroup<T extends string> {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** Shortcut for the group itself, pressed by search or page keys. */
  shortcut?: string;
  tabs: TabOption<T>[];
}

interface GroupedTabsProps<T extends string> {
  groups: TabGroup<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
  className?: string;
}

/**
 * Two rows of tabs for screens with many parts: up to four groups on top as equal segments,
 * and the parts of the open group as chips below. Keep group labels to one or two short words
 * so the top row fits a 360px phone without scrolling.
 * A group button lists its parts' shortcuts in data-shortcut-within, so search can open a part
 * that isn't on screen yet (see utils/pressShortcut).
 */
export function GroupedTabs<T extends string>({ groups, activeTab, onChange, className = "" }: GroupedTabsProps<T>) {
  const shown = groups.filter((g) => g.tabs.length > 0);
  const active = shown.find((g) => g.tabs.some((t) => t.id === activeTab)) ?? shown[0];
  const lastInGroup = useRef<Record<string, T>>({});
  if (active) lastInGroup.current[active.id] = activeTab;
  const topRef = useActiveInView(active?.id ?? "");
  const subRef = useActiveInView(activeTab);
  if (!active) return null;

  return (
    <div className={`space-y-2 min-w-0 ${className}`}>
      {/* Equal-width segments; with more than three groups the row scrolls sideways when the labels don't fit. */}
      <div ref={topRef} role="tablist" className={`grid grid-flow-col gap-1 rounded-xl bg-app-card p-1 ring-1 ring-app-border ${shown.length > 3 ? "tab-row auto-cols-[minmax(max-content,1fr)] overflow-x-auto scrollbar-none" : "auto-cols-fr"}`}>
        {shown.map((g) => {
          const isActive = g.id === active.id;
          const badge = g.tabs.reduce((s, t) => s + (t.badge || 0), 0);
          const within = g.tabs.map((t) => t.shortcut).filter(Boolean).join(" ");
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-shortcut={g.shortcut}
              data-shortcut-within={within || undefined}
              onClick={() => onChange(lastInGroup.current[g.id] && g.tabs.some((t) => t.id === lastInGroup.current[g.id]) ? lastInGroup.current[g.id] : g.tabs[0].id)}
              className={`${BAR} min-w-0 !gap-1 !px-1.5 ${isActive ? BAR_ON : BAR_OFF}`}
            >
              {g.tabs.some((t) => t.dot) && <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-red-500" />}
              <span className="hidden sm:inline-flex shrink-0">{g.icon}</span>
              <span className="whitespace-nowrap">{g.label}</span>
              <TabCount n={badge} on={isActive} />
            </button>
          );
        })}
      </div>
      {active.tabs.length > 1 && (
        <div ref={subRef} role="tablist" aria-label={active.label} className="tab-row flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {active.tabs.map((t) => {
            const isActive = t.id === activeTab;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-shortcut={t.shortcut}
                onClick={() => onChange(t.id)}
                className={`${PILL} ${isActive ? PILL_ON : PILL_OFF}`}
              >
                {t.dot && <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-red-500" />}
                {t.icon}
                {t.label}
                <Badge n={t.badge} on={isActive} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
