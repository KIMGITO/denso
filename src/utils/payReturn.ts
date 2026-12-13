// src/utils/payReturn.ts
// Leaving for Paystack's page and coming back. Before leaving, a note of the payment is kept on
// this device (which payment, who, which branch and screen). When the app opens again the note
// says which result to show (PaymentResultSheet). The address we come back on only says whether
// the person pressed Cancel (pay_back); paid or not is always asked from the server.

export type PayPlace = 'web' | 'android' | 'desktop';
export type PayBack = 'done' | 'cancelled';

export interface PayNote {
  reference: string;
  userId: string;
  businessId: string | null;
  /** The screen, and its tab, to go back to. */
  tab: string;
  section: string | null;
  at: number;
}

const NOTE_KEY = 'kkm_pay_note';
const NOTE_KEEP_MS = 24 * 3_600_000;
const BACK = 'pay_back';
/** What Paystack adds to the address it sends people back to. */
const PAYSTACK_ADDS = ['reference', 'trxref'];
/** The phone app's own link (custom_url_scheme in strings.xml; scripts/apply-channel.mjs sets the Test one). */
const APP_SCHEME = 'com.kaykays.app';

/** Where the app is running. The server uses it to bring the person back. */
export function payPlace(): PayPlace {
  const w = window as { __TAURI__?: unknown; Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.__TAURI__) return 'desktop';
  return w.Capacitor?.isNativePlatform?.() ? 'android' : 'web';
}

const started = new Set<string>();
/** The payment was started since this page loaded, so its checkout may still be following it. */
export const startedHere = (reference: string): boolean => started.has(reference);

export function savePayNote(note: PayNote): void {
  started.add(note.reference);
  try {
    localStorage.setItem(NOTE_KEY, JSON.stringify(note));
  } catch {
    /* no storage: the open checkout still follows the payment */
  }
}

function storedNote(): PayNote | null {
  try {
    const note = JSON.parse(localStorage.getItem(NOTE_KEY) ?? 'null') as PayNote | null;
    return note && typeof note.reference === 'string' && typeof note.at === 'number' ? note : null;
  } catch {
    return null;
  }
}

/** The open payment of this person in this branch. Someone else's is left alone; after 24 hours it is removed. */
export function readPayNote(userId: string, businessId: string | null, now: number = Date.now()): PayNote | null {
  const note = storedNote();
  if (!note) return null;
  if (now - note.at > NOTE_KEEP_MS) {
    clearPayNote(note.reference);
    return null;
  }
  return note.userId === userId && note.businessId === businessId ? note : null;
}

/** Forgets the payment once its result has been shown. */
export function clearPayNote(reference: string): void {
  if (storedNote()?.reference !== reference) return;
  try {
    localStorage.removeItem(NOTE_KEY);
  } catch {
    /* nothing to remove */
  }
}

/** The address without what the return added, and how the person left Paystack's page. */
export function cleanReturnUrl(href: string): { href: string; back: PayBack | null } {
  const url = new URL(href);
  const back = url.searchParams.get(BACK);
  if (back === null) return { href, back: null };
  for (const key of [BACK, ...PAYSTACK_ADDS]) url.searchParams.delete(key);
  return { href: url.toString(), back: back === 'cancelled' ? 'cancelled' : 'done' };
}

/** The link that opens the phone app from the return page. Only the two known words are passed on. */
export function appLink(search: string, test: boolean): string {
  const back: PayBack = new URLSearchParams(search).get(BACK) === 'cancelled' ? 'cancelled' : 'done';
  return `${APP_SCHEME}${test ? '.test' : ''}://pay?${BACK}=${back}`;
}

/** True when a link that opened the phone app says Cancel was pressed on Paystack's page. */
export function linkSaysCancelled(link: string): boolean {
  return link.startsWith(APP_SCHEME) && link.includes(`://pay?${BACK}=cancelled`);
}

let cancelledAtLoad = false;

/** Once: this page opened because Cancel was pressed on Paystack's page. */
export function takeCancelled(): boolean {
  const was = cancelledAtLoad;
  cancelledAtLoad = false;
  return was;
}

// The Business screen's open tab, so the person comes back to it.
let section: string | null = null;
export const setPaySection = (s: string | null): void => { section = s; };
export const paySection = (): string | null => section;

// Checkouts on screen now: they show their own result, so the result sheet stays away.
let open = 0;
export function holdCheckout(): () => void {
  open++;
  return () => { open--; };
}
export const checkoutOpen = (): boolean => open > 0;

// Read once when the app loads, before anything else looks at the address.
if (typeof window !== 'undefined' && window.location?.href && window.history?.replaceState) {
  const { href, back } = cleanReturnUrl(window.location.href);
  if (back && window.location.pathname !== '/pay-return') {
    cancelledAtLoad = back === 'cancelled';
    window.history.replaceState(null, '', href);
  }
}
