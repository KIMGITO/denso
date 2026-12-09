// Phones: the floating bottom bar (hides on scroll or double-tap), its "More" sheet with
// every other screen grouped and searchable (MoreSheet, shared with the console), and the edge handle on the Assistant page.
import { useAppStore } from '../stores/appStore';
import type { ActiveBusiness, ThemeMode } from './types';
import { groupOf } from '../utils/navGroups';
import MoreSheet, { type MoreItem } from './MoreSheet';
import { useNavPendingCounts } from '../hooks/useNavPendingCounts';
import { sumPending } from '../utils/navBadges';
import CountBadge from '../components/shared/CountBadge';
import { Menu } from 'lucide-react';
import { arrangeMobileNav, MORE_TAB_ID } from '../utils/mobileNav';
import { canOpenScreen, SCREEN_BY_ID, SCREEN_GROUPS, screenOrder } from '../utils/screens';
import { motion } from 'motion/react';
import { MOBILE_TABS } from './navConfig';


export function MobileNav({
  activeBusiness,
  isNavVisible,
  isKeyboardVisible,
  isMoreOpen,
  setIsMoreOpen,
  moreQuery,
  setMoreQuery,
  themeMode,
  setThemeMode,
  unreadNotificationsCount = 0,
}: {
  activeBusiness: ActiveBusiness;
  /** Shown: the person's choice (showNav) and no keyboard open. */
  isNavVisible: boolean;
  isKeyboardVisible: boolean;
  isMoreOpen: boolean;
  setIsMoreOpen: (open: boolean) => void;
  moreQuery: string;
  setMoreQuery: (query: string) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  /** Unread notifications (from App), so the phone bar and side menu agree. */
  unreadNotificationsCount?: number;
}) {
  const { currentEmployee, activeTab, setActiveTab, showNav, setShowNav } = useAppStore();
  const pending = useNavPendingCounts(currentEmployee?.role, unreadNotificationsCount);
  return (
    <>
      {/* Edge handle that shows/hides the bottom nav: only on the AI page,
          where the nav can cover the chat box (mobile only) */}
      {currentEmployee && activeTab === 'ai' && (
        <motion.button
          initial={{ opacity: 0 }}
          animate={{
            opacity: isKeyboardVisible ? 0 : 1,
            pointerEvents: isKeyboardVisible ? 'none' : 'auto',
          }}
          onClick={() => setShowNav(!showNav)}
          style={{
            bottom: 'calc(var(--mobile-nav-height) + var(--mobile-nav-gap) * 2 + var(--inset-bottom))',
            right: 'var(--inset-right)',
          }}
          className="fixed z-40 md:hidden bg-slate-900/95 dark:bg-slate-100/95 backdrop-blur-md text-amber-500 border-y border-l border-amber-500/20 w-3.5 h-12 rounded-l-md shadow-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:bg-slate-900 transition-colors focus:outline-none"
          title={
            showNav ? 'Hide Navigation Menu' : 'Show Navigation Menu'
          }
        >
          <div className="w-[1.5px] h-3 bg-amber-500/80 rounded-full" />
          <div className="w-[1.5px] h-1 bg-amber-500/80 rounded-full" />
        </motion.button>
      )}

      {/* BOTTOM NAVIGATION BAR (MOBILE ONLY, SLIDES/FADES OUT ON SCROLL) */}
      {(() => {
        if (!currentEmployee) return null;
        const allowed = MOBILE_TABS.filter(
          (tab) => canOpenScreen(currentEmployee.role, tab.id),
        );
        const byId = new Map<string, (typeof allowed)[number]>(allowed.map((tab) => [tab.id, tab]));
        const { primary, overflow } = arrangeMobileNav(
          allowed.map((tab) => tab.id),
          currentEmployee.role,
        );
        const overflowTabs = overflow.map((id) => byId.get(id)!);
        const isOverflowActive = overflow.includes(activeTab as string);
        // More adds the real counts of the screens inside it only (not the bar's own tabs).
        const moreCount = sumPending(pending, overflow);
        const openFromMore = (id: string) => {
          setIsMoreOpen(false);
          setMoreQuery('');
          setActiveTab(id as any);
        };
        const avatarSrc =
          currentEmployee.avatar ||
          "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E";

        return (
          <>
            <motion.nav
              initial={{ y: 0, opacity: 1 }}
              animate={{
                // Hidden: slide past the bottom edge (and the phone's own bar), shrinking slightly
                y: isNavVisible ? 0 : '160%',
                scale: isNavVisible ? 1 : 0.94,
                opacity: isNavVisible ? 1 : 0,
                pointerEvents: isNavVisible ? 'auto' : 'none',
              }}
              // iOS-like: quick, settles without bouncing; fade runs a little ahead of the slide
              transition={{
                y: { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 },
                scale: { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 },
                opacity: { duration: isNavVisible ? 0.22 : 0.18, ease: [0.32, 0.72, 0, 1] },
              }}
              // Sits above the gesture/navigation bar and clear of side cutouts in landscape
              style={{
                bottom: 'calc(var(--mobile-nav-gap) + var(--inset-bottom))',
                left: 'calc(var(--mobile-edge) + var(--inset-left))',
                right: 'calc(var(--mobile-edge) + var(--inset-right))',
                height: 'var(--mobile-nav-height)',
              }}
              className="fixed mx-auto max-w-lg md:hidden bg-slate-900/95 dark:bg-slate-100/95 backdrop-blur-md border border-slate-800/80 dark:border-white/70 flex items-center justify-around shrink-0 z-30 shadow-xl rounded-2xl select-none font-sans px-1 min-[380px]:px-2 gap-0.5"
            >
              {primary.map((id) => {
                const isMore = id === MORE_TAB_ID;
                const tab = isMore
                  ? { id, label: 'More', icon: Menu }
                  : byId.get(id)!;
                const Icon = tab.icon;
                const isActive = isMore ? isMoreOpen || isOverflowActive : activeTab === id;
                const isCenterSell = id === 'sell' && currentEmployee.role === 'Cashier';

                return (
                  <button
                    key={id}
                    id={`mobile-tab-${id}`}
                    onClick={() => {
                      if (isMore) {
                        setIsMoreOpen(!isMoreOpen);
                      } else {
                        setIsMoreOpen(false);
                        setActiveTab(id as any);
                      }
                    }}
                    aria-label={tab.label}
                    aria-expanded={isMore ? isMoreOpen : undefined}
                    className={`flex flex-col items-center justify-center flex-1 min-w-0 h-full transition-all relative cursor-pointer ${
                      isActive
                        ? 'text-amber-400 dark:text-amber-600 font-bold'
                        : 'text-slate-400 hover:text-slate-200 dark:text-slate-500 dark:hover:text-slate-800'
                    }`}
                  >
                    <div
                      className={`relative flex items-center justify-center ${
                        isCenterSell
                          ? `w-11 h-11 -mt-5 rounded-full shadow-lg border-4 border-slate-900 dark:border-slate-100 ${
                              isActive ? 'bg-amber-500 text-slate-950' : 'bg-amber-500/90 text-slate-950'
                            }`
                          : ''
                      }`}
                    >
                      {id === 'profile' ? (
                        <img
                          src={avatarSrc}
                          alt=""
                          className={`w-5 h-5 rounded-full object-cover transition-all ${
                            isActive ? 'ring-2 ring-amber-500 shadow-xs' : 'border border-app-border/70'
                          }`}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Icon size={isCenterSell ? 20 : 18} />
                      )}

                      <CountBadge
                        count={isMore ? moreCount : pending[id] ?? 0}
                        className="absolute -top-1.5 -right-2.5 z-20"
                        label={isMore ? `${moreCount} waiting in More` : undefined}
                      />
                    </div>
                    <span className="nav-label text-[11px] mt-0.5 tracking-tight truncate max-w-full">
                      {tab.label}
                    </span>
                    {isActive && !isCenterSell && (
                      <motion.div
                        layoutId="activeTabIndicator"
                        className="absolute bottom-1 w-6 h-0.5 bg-amber-500 rounded-full"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      />
                    )}
                  </button>
                );
              })}
            </motion.nav>

            {/* "More" sheet: every screen that doesn't fit on the bar, grouped, with search */}
            <MoreSheet
              open={isMoreOpen}
              onClose={() => setIsMoreOpen(false)}
              items={[...overflowTabs]
                .sort((a, b) => screenOrder(a.id) - screenOrder(b.id))
                .map((tab): MoreItem => {
                  const screen = SCREEN_BY_ID.get(tab.id as any);
                  return {
                    id: tab.id,
                    title: screen?.title ?? tab.label,
                    description: screen?.description,
                    icon: tab.icon,
                    group: groupOf(tab.id),
                    keywords: screen?.keywords,
                    count: pending[tab.id] ?? 0,
                    picture: tab.id === 'profile' ? avatarSrc : undefined,
                  };
                })}
              groups={[...SCREEN_GROUPS]}
              activeId={activeTab as string}
              onOpen={openFromMore}
              query={moreQuery}
              setQuery={setMoreQuery}
              person={{
                name: currentEmployee.name,
                subtitle: `${currentEmployee.role}${activeBusiness?.name ? `   ${activeBusiness.name}` : ''}`,
                picture: avatarSrc,
                onOpen: () => openFromMore('profile'),
              }}
              themeMode={themeMode}
              onToggleTheme={() => setThemeMode(themeMode === 'light' ? 'dark' : 'light')}
            />
          </>
        );
      })()}
    </>
  );
}
