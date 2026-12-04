import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Session } from '@supabase/supabase-js';
import { Account, CartLine, createAccount, fetchAccount, fetchShopAccess, friendlyError, joinShop, Product, saveOffersChoice, storeSlug, Storefront, supabase, switchMyStore } from './api';
import { capQuantity } from './cartRules';

const safeStorage = createJSONStorage(() => ({
  getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key, value) => { try { localStorage.setItem(key, value); } catch { /* cart just won't persist */ } },
  removeItem: (key) => { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } },
}));

interface CartState {
  lines: CartLine[];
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
            lines: existing
              ? s.lines.map((l) => (l.productId === productId ? { ...l, quantity: next } : l))
              : [...s.lines, { productId, quantity: next }],
          };
        }),
      setQuantity: (productId, quantity) =>
        set((s) => {
          const next = capQuantity(productById(productId), quantity);
          if (next <= 0) return s;
          return { lines: s.lines.map((l) => (l.productId === productId ? { ...l, quantity: next } : l)) };
        }),
      remove: (productId) => set((s) => ({ lines: s.lines.filter((l) => l.productId !== productId) })),
      clear: () => set({ lines: [], reduced: [] }),
    }),
    { name: 'kaykays-cart', storage: safeStorage, partialize: (s) => ({ lines: s.lines }) },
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
    // A saved cart can name products this shop no longer has (another branch, or products added
    // again since). They can't be shown or ordered, so they leave the cart.
    const ids = new Set(site.products.map((p) => p.id));
    const { lines } = useCart.getState();
    const kept = lines.filter((l) => ids.has(l.productId));
    if (kept.length !== lines.length) useCart.setState({ lines: kept });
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
  /**
   * Signed in, but a customer of another company's shop (named here), not this one. The account
   * is then not loaded on this website: the customer is asked to join this shop instead.
   */
  otherShop: string | null;
  setRecovering: (recovering: boolean) => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  ready: false,
  session: null,
  account: null,
  recovering: false,
  accountError: '',
  otherShop: null,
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
        useAuth.setState({ account: null, otherShop: null, accountError: friendlyError(err, 'We couldn\'t open your account. Please refresh the page and try again.') });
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
      set({ account: null, accountError: '', otherShop: null });
      return;
    }
    {
      // A login is global, a customer record belongs to one shop. Never show (or order with)
      // another company's account on this shop's website.
      const access = await fetchShopAccess(storeSlug());
      if (access?.state === 'other') {
        // Signed in on this shop's website: this shop gets its own customer record, silently.
        // Nothing tells the customer about any other shop (owner's rule, 2026-12-03).
        try {
          await joinShop(storeSlug());
        } catch (err) {
          // Another load may have joined a moment ago: only a shop still not joined is a problem.
          const again = await fetchShopAccess(storeSlug()).catch(() => null);
          if (again?.state === 'other' || !again) {
            set({ account: null, accountError: '', otherShop: friendlyError(err, 'We couldn\'t open your account here. Please try again.') });
            return;
          }
        }
      }
      // Already a customer here too (a branch, or a shop joined before): move the account here.
      if (access?.state === 'branch' || access?.state === 'joined') await switchMyStore(storeSlug());
      let account = await fetchAccount();
      if (!account) {
        // Name and phone are kept in the sign-up metadata until the email is confirmed.
        const meta = session.user.user_metadata;
        if (meta?.account_type === 'customer' && meta?.name && meta?.customer_phone) {
          await createAccount(meta.name, meta.customer_phone);
          if (meta.offers === true) await saveOffersChoice(true).catch(() => undefined);
          account = await fetchAccount();
        }
      }
      set({ account, accountError: '', otherShop: null });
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
      (window as { google?: { accounts?: { id?: { disableAutoSelect?: () => void } } } }).google?.accounts?.id?.disableAutoSelect?.();
    }
    // Supabase warns against awaiting its own calls inside this callback.
    setTimeout(() => applySession(session, event), 0);
  });
}

interface SavedState {
  ids: string[];
  toggle: (productId: string) => void;
}

/** Products a shopper has saved for later. Kept on this device only. */
export const useSaved = create<SavedState>()(
  persist(
    (set) => ({
      ids: [],
      toggle: (productId) =>
        set((s) => ({ ids: s.ids.includes(productId) ? s.ids.filter((id) => id !== productId) : [productId, ...s.ids] })),
    }),
    { name: 'kaykays-saved', storage: safeStorage },
  ),
);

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
