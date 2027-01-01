import { useEffect } from 'react';
import { shopGoogle } from './api';
import { useAuth } from './store';

/*
 * Google One Tap: a visitor already signed in to Google in this browser gets Google's own
 * "Sign in as <name>" box in the top-right corner (a bottom sheet on phones). A first-time visitor
 * must tap their account to confirm. Someone who has signed in with Google on this shop before
 * (remembered on this device, per shop address) is signed in automatically where Google allows it
 * (auto_select: one account, consent given before, not after a sign-out). A dismissal keeps it away
 * for a day. Signing in only proves who the person is: whether they are a customer at this shop is
 * checked by the database (my_shop_access), and a customer of another shop is asked to join.
 *
 * Needs VITE_GOOGLE_CLIENT_ID (the same Web client ID that is set on Supabase's Google provider).
 */

const CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const DISMISS_KEY = 'google-one-tap-dismissed';
/** Set after a Google sign-in on this shop's address (local storage is per address). */
const RETURNING_KEY = 'google-signed-in-before';

function returning(): boolean {
  try { return localStorage.getItem(RETURNING_KEY) === '1'; } catch { return false; }
}

interface GoogleId {
  initialize: (config: Record<string, unknown>) => void;
  prompt: (listener?: (n: { isDismissedMoment?: () => boolean; getDismissedReason?: () => string; isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
  cancel: () => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}
declare global {
  interface Window { google?: { accounts?: { id?: GoogleId } } }
}

function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const script = existing ?? Object.assign(document.createElement('script'), { src: SCRIPT_SRC, async: true, defer: true });
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Google sign-in script blocked')));
    if (!existing) document.head.appendChild(script);
  });
}

/** Google gets the hash of a one-time value, Supabase the value itself, so a stolen token can't be replayed. */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/**
 * Opens Google's "Sign in as <name>" box. The automatic call (below) respects a dismissal and
 * skips the sign-in page; a "sign in to continue" prompt calls this directly, because the
 * visitor has just asked for something that needs an account.
 */
export async function showGoogleOneTap(isCancelled: () => boolean = () => false): Promise<void> {
  try {
    if (!CLIENT_ID || window.self !== window.top) return;
    await loadScript();
    const id = window.google?.accounts?.id;
    if (!id || isCancelled()) return;
    const nonce = await makeNonce();
    id.initialize({
      client_id: CLIENT_ID,
      nonce: nonce.hashed,
      auto_select: returning(),    // first time: the visitor confirms "Sign in as ..."
      cancel_on_tap_outside: true,
      context: 'signin',
      itp_support: true,
      use_fedcm_for_prompt: true,
      callback: async ({ credential }: { credential: string }) => {
        const problem = await shopGoogle(credential, nonce.raw);
        if (problem) console.error('Google One Tap sign-in failed:', problem);
      },
    });
    id.prompt((n) => {
      if (n.isDismissedMoment?.() && n.getDismissedReason?.() === 'cancel_called') return;
      if (n.isDismissedMoment?.()) {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
      }
    });
  } catch (err) {
    console.warn('Google One Tap not shown:', err);
  }
}

export function GoogleOneTap({ section }: { section: string }) {
  const ready = useAuth((s) => s.ready);
  const signedIn = useAuth((s) => !!s.session);
  const viaGoogle = useAuth((s) => s.session?.user.app_metadata?.provider === 'google');

  useEffect(() => {
    if (viaGoogle) {
      try { localStorage.setItem(RETURNING_KEY, '1'); } catch { /* not remembered */ }
    }
  }, [viaGoogle]);

  // Set up once per visit, not on every page change (Google warns when initialize() runs again,
  // and the box would pop back up on each page). Only going to or from the sign-in page matters.
  const onSignInPage = section === 'account';
  useEffect(() => {
    if (!CLIENT_ID || !ready || signedIn || dismissedRecently()) return;
    // Not on the sign-in page itself (it has the Google button) or inside an app preview frame.
    if (onSignInPage || window.self !== window.top) return;
    let cancelled = false;
    void showGoogleOneTap(() => cancelled);

    return () => {
      cancelled = true;
      window.google?.accounts?.id?.cancel();
    };
  }, [ready, signedIn, onSignInPage]);

  return null;
}

/** Returned by signInWithGoogle when One Tap stayed silent: show Google's own button (a normal popup). */
export const GOOGLE_POPUP = 'popup';

/**
 * The "Continue with Google" button: tries Google's One Tap box first. Returns a sentence when
 * Google can't be used at all, GOOGLE_POPUP when One Tap stayed silent (a new browser, no Google
 * session, third-party sign-in blocked) so the caller shows Google's regular popup button, or
 * null when the box opened.
 */
export async function signInWithGoogle(): Promise<string | null> {
  const unavailable = "Google sign-in isn't available. Use your email.";
  try {
    if (!CLIENT_ID) return unavailable;
    await loadScript();
    const id = window.google?.accounts?.id;
    if (!id) return unavailable;
    const nonce = await makeNonce();
    let failed = '';
    id.initialize({
      client_id: CLIENT_ID,
      nonce: nonce.hashed,
      use_fedcm_for_prompt: true,
      callback: async ({ credential }: { credential: string }) => {
        const problem = await shopGoogle(credential, nonce.raw);
        if (problem) failed = problem;
      },
    });
    return await new Promise<string | null>((resolve) => {
      id.prompt((n) => {
        if (n.isNotDisplayed?.() || n.isSkippedMoment?.()) resolve(GOOGLE_POPUP);
        else resolve(failed || null);
      });
    });
  } catch {
    return unavailable;
  }
}

/**
 * Google's own "Sign in with Google" button, which opens the regular Google sign-in popup and works
 * in any browser, signed in to Google or not. Same one-time value and same shop-auth check as One Tap.
 * Returns a sentence when the button can't be drawn.
 */
export async function renderGoogleButton(
  parent: HTMLElement,
  onError: (message: string) => void,
  signIn: (credential: string, nonce: string) => Promise<string | null> = shopGoogle,
): Promise<string | null> {
  const unavailable = "Google sign-in isn't available. Use your email.";
  try {
    if (!CLIENT_ID) return unavailable;
    await loadScript();
    const id = window.google?.accounts?.id;
    if (!id) return unavailable;
    const nonce = await makeNonce();
    id.initialize({
      client_id: CLIENT_ID,
      nonce: nonce.hashed,
      callback: async ({ credential }: { credential: string }) => {
        const problem = await signIn(credential, nonce.raw);
        if (problem) onError(problem);
      },
    });
    parent.replaceChildren();
    id.renderButton(parent, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width: Math.min(parent.clientWidth || 320, 400) });
    return null;
  } catch {
    return unavailable;
  }
}
