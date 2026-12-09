// Phones: the "More" sheet that slides up from the bottom bar. Used by the business screens
// (MobileNav) and the platform console, so both look and behave the same: the person and the
// theme at the top, a search box, group pills that carry how many things wait in each group,
// and the group's screens as a list with icon, description, count and arrow.
// Swipe the header down (or tap outside) to close.
import { useState, type ElementType } from 'react';
import { motion, AnimatePresence, useDragControls } from 'motion/react';
import { ChevronRight, Moon, Search, Sun, X } from 'lucide-react';
import CountBadge from '../components/shared/CountBadge';

const BACKDROP_OPACITY = 0.55;
const SHEET_SPRING = { type: 'spring', stiffness: 320, damping: 32 } as const;
const DRAG_ELASTIC = { top: 0, bottom: 0.6 };
/** Swipe the header down this far (px) or this fast (px/s) to close. */
const CLOSE_DISTANCE = 90;
const CLOSE_SPEED = 500;

export interface MoreItem {
  id: string;
  title: string;
  description?: string;
  icon: ElementType;
  group: string;
  keywords?: string[];
  /** Things waiting on this screen (0 hides the badge). */
  count?: number;
  /** A picture instead of the icon (the profile row). */
  picture?: string;
}

export interface MorePerson {
  name: string;
  subtitle: string;
  picture: string;
  onOpen: () => void;
}

/** Pure: which groups show, and the rows a search finds. Exported for tests. */
export function moreRows(items: MoreItem[], groups: string[], query: string) {
  const q = query.trim().toLowerCase();
  const rows = items.filter((it) => !q || [it.title, it.description, ...(it.keywords ?? [])].some((t) => t?.toLowerCase().includes(q)));
  const available = groups.filter((g) => items.some((it) => it.group === g));
  const counts = Object.fromEntries(available.map((g) => [g, items.filter((it) => it.group === g).reduce((n, it) => n + (it.count ?? 0), 0)]));
  return { rows, available, counts };
}

export default function MoreSheet({
  open,
  onClose,
  items,
  groups,
  activeId,
  onOpen,
  query,
  setQuery,
  person,
  themeMode,
  onToggleTheme,
  label = 'All screens',
  idPrefix = 'mobile-more-',
}: {
  open: boolean;
  onClose: () => void;
  /** The screens in the sheet, in the order they list. */
  items: MoreItem[];
  /** Group order. */
  groups: string[];
  activeId: string;
  onOpen: (id: string) => void;
  query: string;
  setQuery: (q: string) => void;
  person: MorePerson;
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
  label?: string;
  idPrefix?: string;
}) {
  const drag = useDragControls();
  // Which group pill is open (kept while the sheet closes and opens again).
  const [chosen, setChosen] = useState<string | null>(null);
  const { rows, available, counts } = moreRows(items, groups, query);
  const showGroupTabs = available.length > 1 && !query.trim();
  const kept = chosen && available.includes(chosen) ? chosen : available[0];
  const currentGroup = showGroupTabs ? kept : null;
  const pick = (id: string) => {
    onOpen(id);
    setQuery('');
  };

  return (
    <AnimatePresence>
      {open && items.length > 0 && (
        <>
          <motion.div
            key="more-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: BACKDROP_OPACITY }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black z-40 md:hidden"
          />
          <motion.div
            key="more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={label}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SHEET_SPRING}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={DRAG_ELASTIC}
            dragListener={false}
            dragControls={drag}
            onDragEnd={(_, info) => {
              if (info.offset.y > CLOSE_DISTANCE || info.velocity.y > CLOSE_SPEED) onClose();
            }}
            className="fixed inset-x-0 bottom-0 z-50 md:hidden bg-app-card border-t border-app-border rounded-t-3xl shadow-2xl flex flex-col max-h-[85dvh]"
            style={{ paddingBottom: 'var(--inset-bottom)' }}
          >
            {/* Drag handle and header: swipe down here to close */}
            <div className="shrink-0 px-4 pt-2 pb-3 touch-none cursor-grab active:cursor-grabbing" onPointerDown={(e) => drag.start(e)}>
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-app-border" aria-hidden="true" />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { person.onOpen(); setQuery(''); }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="min-w-0 flex-1 flex items-center gap-3 rounded-2xl p-1 -m-1 text-left hover:bg-app-bg cursor-pointer"
                  aria-label="My profile"
                >
                  <img src={person.picture} alt="" className="w-10 h-10 rounded-full object-cover border border-app-border shrink-0" referrerPolicy="no-referrer" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-app-text truncate">{person.name}</span>
                    <span className="block text-xs text-app-text-muted truncate">{person.subtitle}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label={themeMode === 'light' ? 'Dark theme' : 'Light theme'}
                  title={themeMode === 'light' ? 'Dark theme' : 'Light theme'}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-app-text-muted hover:bg-app-bg cursor-pointer"
                >
                  {themeMode === 'light' ? <Moon size={19} /> : <Sun size={19} />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-app-text-muted hover:bg-app-bg cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="relative mt-3">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none" />
                <input
                  type="search"
                  enterKeyHint="go"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && rows.length > 0) pick(rows[0].id);
                  }}
                  placeholder="Find a screen"
                  aria-label="Find a screen"
                  className="w-full bg-app-bg border border-app-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-app-text placeholder-app-text-muted focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {showGroupTabs && (
              <div role="tablist" aria-label="Screen groups" className="shrink-0 flex gap-2 overflow-x-auto overscroll-x-contain px-3 pt-1.5 pb-2 [scrollbar-width:none]">
                {available.map((group) => {
                  const selected = group === currentGroup;
                  const count = counts[group] ?? 0;
                  return (
                    <button
                      key={group}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setChosen(group)}
                      className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        selected ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-app-bg text-app-text-muted border-app-border hover:text-app-text'
                      }`}
                    >
                      {group}
                      <CountBadge
                        count={count}
                        label={`${count} waiting in ${group}`}
                        className={selected ? '!bg-slate-950 !text-amber-400' : ''}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
              {rows.length === 0 && <p className="py-8 text-center text-sm text-app-text-muted">No screen matches “{query}”.</p>}
              {groups.map((group) => {
                const inGroup = rows.filter((r) => r.group === group);
                if (inGroup.length === 0) return null;
                if (showGroupTabs && group !== currentGroup) return null;
                return (
                  <section key={group} className="mb-3">
                    <h3 className="px-2 pt-2 pb-1 text-[11px] font-bold text-app-text-muted">{group}</h3>
                    <ul className="bg-app-bg/60 border border-app-border/60 rounded-2xl overflow-hidden divide-y divide-app-border/50">
                      {inGroup.map((it) => {
                        const Icon = it.icon;
                        const isActive = activeId === it.id;
                        return (
                          <li key={it.id}>
                            <button
                              id={`${idPrefix}${it.id}`}
                              type="button"
                              onClick={() => pick(it.id)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`w-full min-h-14 flex items-center gap-3 px-3 py-2.5 text-left transition cursor-pointer ${
                                isActive ? 'bg-amber-500/10' : 'active:bg-app-card hover:bg-app-card'
                              }`}
                            >
                              <span
                                className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                                  isActive ? 'bg-amber-500 text-slate-950' : 'bg-amber-500/10 text-amber-600'
                                }`}
                              >
                                {it.picture ? (
                                  <img src={it.picture} alt="" className="w-6 h-6 rounded-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  <Icon size={20} />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className={`block text-sm font-semibold truncate ${isActive ? 'text-amber-600' : 'text-app-text'}`}>{it.title}</span>
                                {it.description && <span className="block text-xs text-app-text-muted truncate">{it.description}</span>}
                              </span>
                              <CountBadge count={it.count ?? 0} />
                              <ChevronRight size={16} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
