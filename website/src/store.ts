import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Session } from '@supabase/supabase-js';
import { Account, CartLine, claimGuestOrders, createAccount, fetchAccount, fetchMyCart, fetchSavedItems, fetchShopAccess, friendlyError, isGuest, mergeSavedItems, Product, saveItem, saveMyCart, saveOffersChoice, storeSlug, Storefront, supabase, switchMyStore, unsaveItem } from './api';
import { forgetAccountLists, listFor, migrateOldList, needsMerge, SavedLists, toggleInShop, withList } from './savedLists';
import { forgetTokens, rememberedTokens } from './trackedOrders';
import { capQuantity, pickCartOnSignIn } from './cartRules';
import { namePartsFromMeta } from './customerProfile';

const safeStorage = createJSONStorage(() => ({
  getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key, value) => { try { localStorage.setItem(key, value); } catch { /* cart just won't persist */ } },
  removeItem: (key) => { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } },
}));

interface CartState {
  lines: CartLine[];
  /** When the shopper last changed the cart here (ms): the newer of this and the saved cart wins at sign-in. */
  changedAt: number;
  /** Products whose amount was lowered to what is left, for a one-time note in the cart. */
  reduced: string[];
  clearReduced: () => void;
  add: (productId: string, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      changedAt: 0,
      reduced: [],
      clearReduced: () => set({ reduced: [] }),
      // Never more than what is left (cartRules); 0 left means nothing is added.
      add: (productId, quantity = 1) =>
        set((s) => {
          const product = productById(productId);
          const existing = s.lines.find((l) => l.productId === productId);
          const next = capQuantity(product, (existing?.quantity ?? 0) + quantity);
          if (next <= 0) return s;
          return {
            changedAt: Date.now(),
            lines: existing
              ? s.lines.map((l) => (l.productId === productId ? { ...l, quantity: next } : l))
              : [...s.lines, { productId, quantity: next, name: product?.name }],
          };
        }),
      setQuantity: (productId, quantity) =>
        set((s) => {
          const next = capQuantity(productById(productId), quantity);
          if (next <= 0) return s;
          return { changedAt: Date.now(), lines: s.lines.map((l) => (l.productId === productId ? { ...l, quantity: next } : l)) };
        }),
      remove: (productId) => set((s) => ({ changedAt: Date.now(), lines: s.lines.filter((l) => l.productId !== productId) })),
      clear: () => set({ lines: [], reduced: [], changedAt: Date.now() }),
    }),
    { name: 'kaykays-cart', storage: safeStorage, partialize: (s) => ({ lines: s.lines, changedAt: s.changedAt }) },
  ),
);

interface SiteState {
  site: Storefront | null;
  setSite: (site: Storefront) => void;
  /** Fresh "how much is left" figures (fetchAvailability) for some products. */
  applyAvailability: (figures: Record<string, { available: number; inStock: boolean }>) => void;
}

/** Lowers cart lines to what is left; lines with nothing left stay, so the cart can say so. */
function fitCartTo(products: Product[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const { lines, reduced } = useCart.getState();
  const lowered: string[] = [];
  const next = lines.map((l) => {
    const product = byId.get(l.productId);
    const capped = capQuantity(product, l.quantity);
    if (capped > 0 && capped < l.quantity) {
      lowered.push(l.productId);
      return { ...l, quantity: capped };
    }
    return l;
  });
  if (lowered.length) useCart.setState({ lines: next, reduced: [...new Set([...reduced, ...lowered])] });
}

export const useSite = create<SiteState>((set, get) => ({
  site: null,
  setSite: (site) => {
    // A cart line this shop has no product for stays (the cart lists it as not sold here, and it
    // is left out of checkout), so switching back to the branch that sells it brings it back.
    set({ site });
    fitCartTo(site.products);
  },
  applyAvailability: (figures) => {
    const site = get().site;
    if (!site || !Object.keys(figures).length) return;
    const products = site.products.map((p) => (figures[p.id] ? { ...p, ...figures[p.id] } : p));
    set({ site: { ...site, products } });
    fitCartTo(products);
  },
}));

function productById(id: string): Product | undefined {
  return useSite.getState().site?.products.find((p) => p.id === id);
}

/** The storefront is loaded before any page renders. */
export const useStorefront = () => useSite((s) => s.site!);

interface AuthState {
  ready: boolean;
  session: Session | null;
  account: Account | null;
  recovering: boolean;
  refreshAccount: () => Promise<void>;
  /** Why the account couldn't be loaded or created, in words a customer understands. */
  accountError: string;
  setRecovering: (recovering: boolean) => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  ready: false,
  session: null,
  account: null,
  recovering: false,
  accountError: '',
  setRecovering: (recovering) => set({ recovering }),
  refreshAccount: () => {
    // One load at a time. Sign-in fires several auth events together (initial session, signed in,
    // token refreshed); parallel loads raced on join/switch shop and showed "couldn't open your
    // account" to people who were signed in. A call made during a load waits, then loads once more.
    if (accountLoad) {
      accountReload = true;
      return accountLoad;
    }
    accountLoad = (async () => {
      try {
        do {
          accountReload = false;
          await loadAccountWithRetry();
        } while (accountReload);
      } finally {
        accountLoad = null;
      }
    })();
    return accountLoad;
  },
}));

let accountLoad: Promise<void> | null = null;
let accountReload = false;

/** A failed load is tried twice more (a fresh token, a slow first request) before the customer sees an error. */
async function loadAccountWithRetry() {
  for (let attempt = 0; ; attempt++) {
    try {
      await loadAccountOnce();
      return;
    } catch (err) {
      if (attempt >= 2 || !useAuth.getState().session) {
        useAuth.setState({ account: null, accountError: friendlyError(err, "Couldn't open your account. Refresh and retry.") });
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
}

async function loadAccountOnce() {
    const set = useAuth.setState;
    const { session } = useAuth.getState();
    if (!session) {
      set({ account: null, accountError: '' });
      return;
    }
    {
      // A login is global, a customer record belongs to one shop. Never show (or order with)
      // another company's account on this shop's website.
      const access = await fetchShopAccess(storeSlug());
      if (access?.state === 'other') {
        // A login that belongs to another company never opens an account here, and no company is named.
        set({ account: null, accountError: "This login doesn't work here. Sign in with email." });
        return;
      }
      // Already a customer here too (a branch, or a shop joined before): move the account here.
      if (access?.state === 'branch' || access?.state === 'joined') await switchMyStore(storeSlug());
      let account = await fetchAccount();
      if (!account) {
        // The name is kept in the sign-up metadata until the email is confirmed (Google and guests
        // carry it too). The phone number is optional: it is asked later, when delivery or payment needs it.
        const meta = session.user.user_metadata;
        const parts = namePartsFromMeta(meta);
        if (meta?.account_type === 'customer' && parts.firstName) {
          await createAccount(parts.firstName, parts.lastName, typeof meta.customer_phone === 'string' ? meta.customer_phone : '');
          if (meta.offers === true) await saveOffersChoice(true).catch(() => undefined);
          account = await fetchAccount();
        }
      }
      set({ account, accountError: '' });
      if (account && !isGuest(session)) await syncCartAfterSignIn();
      if (account && !isGuest(session)) await syncSavedAfterSignIn(account.id);
      // Orders bought as a guest move to this account when this device holds their links, or their
      // email is the account's verified one. A failure just leaves them for next time.
      if (account && !isGuest(session)) {
        const tokens = rememberedTokens();
        await claimGuestOrders(tokens).then(() => forgetTokens(tokens), () => undefined);
      }
    }
}

/** Signed in (not as a guest) with an account: the cart is kept on the server too. */
function cartKeptOnServer(): boolean {
  const { session, account } = useAuth.getState();
  return !!session && !!account && !isGuest(session);
}

let cartSaveTimer: ReturnType<typeof setTimeout> | null = null;
/** Saves the cart 2 s after its last change, for the cart reminder email. A failure is tried on the next change. */
function scheduleCartSave() {
  if (!cartKeptOnServer()) return;
  if (cartSaveTimer) clearTimeout(cartSaveTimer);
  cartSaveTimer = setTimeout(() => {
    cartSaveTimer = null;
    if (cartKeptOnServer()) saveMyCart(useCart.getState().lines).catch(() => undefined);
  }, 2000);
}
useCart.subscribe((state, prev) => { if (state.lines !== prev.lines) scheduleCartSave(); });

/** After sign-in: the newer of this device's cart and the saved one wins (pickCartOnSignIn). */
async function syncCartAfterSignIn() {
  try {
    const saved = await fetchMyCart();
    const { lines, changedAt } = useCart.getState();
    const pick = pickCartOnSignIn({ lines, changedAt }, saved);
    if (pick.use === 'local') {
      if (lines.length) await saveMyCart(lines);
      return;
    }
    useCart.setState({ lines: pick.lines, changedAt: saved.updatedAt ?? Date.now() });
    const site = useSite.getState().site;
    if (site) fitCartTo(site.products);
  } catch {
    // The cart still works on this device; it is saved on the next change.
  }
}

export function startAuthListener() {
  const applySession = async (session: Session | null, event?: string) => {
    const before = useAuth.getState();
    useAuth.setState({ session });
    // A token refresh or profile update for the same person changes nothing about their account.
    if ((event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && before.account && before.session?.user.id === session?.user.id) return;
    try {
      await useAuth.getState().refreshAccount();
    } catch (err) {
      console.error('Could not load account:', err);
    }
    useAuth.setState({ ready: true });
  };

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      useAuth.setState({ recovering: true });
    }
    // After signing out, Google One Tap must not sign the person straight back in.
    if (event === 'SIGNED_OUT') {
      try { localStorage.removeItem('google-signed-in-before'); } catch { /* nothing kept */ }
      forgetSavedAccountLists();
      (window as { google?: { accounts?: { id?: { disableAutoSelect?: () => void } } } }).google?.accounts?.id?.disableAutoSelect?.();
    }
    // Supabase warns against awaiting its own calls inside this callback.
    setTimeout(() => applySession(session, event), 0);
  });
}

interface SavedState {
  /** This shop's saved products, newest first. */
  ids: string[];
  /** Every shop's list on this device (20261231089). */
  lists: SavedLists;
  /** The account each shop's list was last merged into, so it is merged only once. */
  syncedFor: Record<string, string>;
  toggle: (productId: string) => void;
  /** Replaces this shop's list (after a sync with the account). */
  setIds: (ids: string[]) => void;
}

/**
 * Products a shopper has saved for later, one list per shop on this device. Signed in, the list is
 * kept on the account too (save_item / unsave_item), so it follows them to other devices.
 */
export const useSaved = create<SavedState>()(
  persist(
    (set, get) => ({
      ids: [],
      lists: {},
      syncedFor: {},
      setIds: (ids) => set((s) => ({ ids, lists: withList(s.lists, storeSlug(), ids) })),
      toggle: (productId) => {
        // Always from this shop's own list, so a save never lands in another branch's list.
        const slug = storeSlug();
        const adding = !listFor(get().lists, slug).includes(productId);
        const lists = toggleInShop(get().lists, slug, productId);
        set({ lists, ids: listFor(lists, slug) });
        if (!cartKeptOnServer()) return;
        (adding ? saveItem(productId) : unsaveItem(productId)).catch((err) => {
          // The account refused (a product hidden since, the limit of 100) or is unreachable: undo
          // this one change only, so taps made meanwhile stay.
          const now = listFor(get().lists, slug);
          if (now.includes(productId) === adding) {
            const back = toggleInShop(get().lists, slug, productId);
            set({ lists: back, ids: slug === storeSlug() ? listFor(back, slug) : get().ids });
          }
          useToast.getState().show(friendlyError(err, "Couldn't save that. Try again."));
        });
      },
    }),
    {
      name: 'kaykays-saved',
      storage: safeStorage,
      version: 1,
      partialize: (s) => ({ lists: s.lists, syncedFor: s.syncedFor }),
      // Before lists were per shop there was one { ids } list: it becomes this shop's.
      migrate: (old, version) => (version < 1 ? { lists: migrateOldList(old, storeSlug()), syncedFor: {} } : old) as SavedState,
      merge: (persisted, current) => {
        const kept = persisted as Partial<SavedState> | undefined;
        const lists = kept?.lists ?? {};
        return { ...current, lists, syncedFor: kept?.syncedFor ?? {}, ids: listFor(lists, storeSlug()) };
      },
    },
  ),
);

// The shop on screen changed (branch switch, ?store= link, fallback to the main shop): show its list.
let savedShownFor: string | null = null;
useSite.subscribe((state, prev) => {
  if (state.site === prev.site) return;
  const slug = storeSlug();
  if (slug === savedShownFor) return;
  const first = savedShownFor === null;
  savedShownFor = slug;
  useSaved.setState((s) => ({ ids: listFor(s.lists, slug) }));
  // Signed in, the new branch's list comes from the account (the first load syncs at sign-in).
  const { account, session } = useAuth.getState();
  if (!first && account && session && !isGuest(session)) void syncSavedAfterSignIn(account.id);
});

/** On sign-out the lists that came from the account leave this device; a guest's own lists stay. */
function forgetSavedAccountLists() {
  useSaved.setState((s) => {
    const kept = forgetAccountLists(s.lists, s.syncedFor);
    return { ...kept, ids: listFor(kept.lists, storeSlug()) };
  });
}

/** After sign-in: this device's list is added to the account's once; after that the account's wins. */
async function syncSavedAfterSignIn(accountId: string) {
  const slug = storeSlug();
  const { ids, syncedFor } = useSaved.getState();
  try {
    if (needsMerge(syncedFor, slug, accountId)) {
      const merged = await mergeSavedItems(ids);
      useSaved.setState((s) => ({ syncedFor: { ...s.syncedFor, [slug]: accountId } }));
      useSaved.getState().setIds(merged);
    } else {
      useSaved.getState().setIds(await fetchSavedItems());
    }
  } catch {
    // An older server or no connection: the device list still works, and is merged next time.
  }
}

interface RecentState {
  ids: string[];
  view: (productId: string) => void;
}

/** How many recently opened products are remembered. */
const RECENT_MAX = 8;

/** The last few products opened on this device, newest first. */
export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      ids: [],
      view: (productId) => set((s) => ({ ids: [productId, ...s.ids.filter((id) => id !== productId)].slice(0, RECENT_MAX) })),
    }),
    { name: 'kaykays-recent', storage: safeStorage },
  ),
);

/** The slide-in cart, the menu, the categories list and the store picker. Only one is open at a time. */
export type Panel = 'cart' | 'menu' | 'categories' | 'store';
export const usePanels = create<{ panel: Panel | null; open: (panel: Panel) => void; close: () => void }>((set) => ({
  panel: null,
  open: (panel) => set({ panel }),
  close: () => set({ panel: null }),
}));

/** A short message after adding to cart, with a shortcut to the cart. */
export const useToast = create<{ message: string | null; id: number; show: (message: string) => void; hide: () => void }>((set) => ({
  message: null,
  id: 0,
  show: (message) => set((s) => ({ message, id: s.id + 1 })),
  hide: () => set({ message: null }),
}));

/** The promo code typed in the cart, carried to checkout. The server checks it again there. */
export const usePromo = create<{ code: string; setCode: (code: string) => void }>()(
  persist(
    (set) => ({ code: '', setCode: (code) => set({ code }) }),
    { name: 'kaykays-promo', storage: safeStorage },
  ),
);
