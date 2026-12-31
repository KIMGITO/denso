// src/components/checkout/usePlatformCheckout.ts
// Paying a platform charge (new company, upgrade, renewal, maintenance) through platform-pay, and
// following the payment. Paystack only calls our webhook when money ARRIVES; a cancelled prompt,
// a wrong PIN or a closed card page sends nothing. So while waiting, Paystack is asked through
// platform-pay every 5 s (M-Pesa) or 10 s (card page), and again when the screen comes back to
// the front. platform-pay settles what Paystack says, and the change also arrives through
// Realtime (20261231016). A cancel or failure stops the wait and goes back to the ways to pay with
// Paystack's reason. When the server's window ends (15 min M-Pesa, 30 min card) Paystack is asked
// one last time. Nothing here decides an amount.
// A card payment leaves for Paystack's page (payPage.ts) with a note on this device (payReturn.ts);
// when it is settled the note goes and the app comes back to the front.

import { useCallback, useEffect, useRef, useState } from 'react';
import { nativePlatformService } from '../../core/native/NativePlatformService';
import { comeBack, openPayPage } from '../../core/native/payPage';
import { getSupabase } from '../../services/supabaseClient';
import { isResync, listenTable } from '../../services/realtimeHub';
import { useAuthStore } from '../../stores/authStore';
import { useBusinessStore } from '../../stores/businessStore';
import { useUiStore } from '../../stores/uiStore';
import { clearPayNote, holdCheckout, linkSaysCancelled, payPlace, paySection, savePayNote } from '../../utils/payReturn';
import { toUserMessage } from '../../utils/userError';

export type PayChoice = 'mpesa' | 'card' | 'wallet';

export interface ChargeLine {
  label: string;
  amount: number;
}

/** One charge as the server shows it (fn_platform_charge_view, 20261231013 / 20261231016). */
export interface ChargeView {
  id: string;
  kind: 'subscription' | 'addon' | 'maintenance' | 'signup' | 'upgrade';
  plan_code: string | null;
  billing_cycle: 'monthly' | 'annual' | null;
  units: number | null;
  module_key: string | null;
  addons: string[];
  days: number | null;
  /** The first and last day this pays for (20261231042). */
  covers_from?: string | null;
  covers_to?: string | null;
  lines: ChargeLine[];
  price: number;
  note: string | null;
  status: 'open' | 'paid' | 'approved' | 'cancelled';
  paid: number;
  remaining: number;
  quotes: Record<'mpesa' | 'card', { fee: number; total: number }> | null;
  pending: {
    reference: string;
    channel: 'mpesa' | 'card';
    amount: number;
    url: string | null;
    created_at: string;
    expires_at?: string;
  } | null;
}

/** idle -> starting -> waiting -> paid | failed | cancelled | overdue (window ended, Paystack still says pending). */
export type PayPhase = 'idle' | 'starting' | 'waiting' | 'paid' | 'failed' | 'cancelled' | 'overdue';

export interface PayRun {
  phase: PayPhase;
  reference: string | null;
  choice: PayChoice | null;
  amount: number | null;
  url: string | null;
  /** When the server stops waiting for this payment (ISO). */
  expiresAt: string | null;
  /** What went wrong (failed, cancelled), or the server's message while waiting. */
  message: string | null;
  /** "Refresh payment" is asking Paystack. */
  checking: boolean;
}

/** Used when an older server sends no end time: the same windows as fn_platform_attempt_window. */
const MS_PER_MINUTE = 60_000;
const MPESA_WINDOW_MINUTES = 15;
const CARD_WINDOW_MINUTES = 30;
const FALLBACK_WINDOW_MINUTES: Readonly<Record<'mpesa' | 'card', number>> = { mpesa: MPESA_WINDOW_MINUTES, card: CARD_WINDOW_MINUTES };
/** After the window, give the webhook this long before the last Paystack check. */
const LAST_CHECK_GRACE_MS = 20_000;
/** How often Paystack is asked while waiting. An M-Pesa answer comes within seconds of the PIN or Cancel. */
const ASK_EVERY_MS: Readonly<Record<'mpesa' | 'card', number>> = { mpesa: 5_000, card: 10_000 };

const IDLE: PayRun = { phase: 'idle', reference: null, choice: null, amount: null, url: null, expiresAt: null, message: null, checking: false };

const FAILED_TEXT = 'Payment not completed. Nothing taken.';
export const CANCELLED_TEXT = 'Nothing was taken.';
// Paystack's words for a prompt the payer cancelled. Matches "Request cancelled by user" and "Transaction was canceled"; rejects "Insufficient funds".
// https://regex101.com/?regex=cancell%3Fed&flags=i&testString=Request%20cancelled%20by%20user
const CANCELLED_WORDS = /cancell?ed/i;

/** How a payment that ended unpaid is shown. */
export function unpaidPhase(reason: string | null | undefined): 'failed' | 'cancelled' {
  return CANCELLED_WORDS.test(reason ?? '') ? 'cancelled' : 'failed';
}

// The full stops at the end of Paystack's words. Matches ".." in "Declined.."; leaves "Declined" as it is.
// https://regex101.com/?regex=%5C.%2B%24&testString=Declined..
const ENDS_WITH_DOTS = /\.+$/;

/** What the payer is told when the payment ended unpaid, with Paystack's reason when it gave one. */
export function failedText(reason: string | null | undefined): string {
  const why = reason?.trim();
  if (!why) return FAILED_TEXT;
  if (CANCELLED_WORDS.test(why)) return CANCELLED_TEXT;
  return `${why.replace(ENDS_WITH_DOTS, '')}. Nothing was taken.`;
}
const NOT_CANCELLED_TEXT = 'Could not cancel. Check your internet.';
const NOT_IN_TEXT = 'Not in yet. It shows here on arrival.';
const OVERDUE_TEXT = 'Time is up. Paid? Tap "Refresh payment".';

/** The message the server sent with a failed edge function call. */
export async function functionError(error: unknown): Promise<string> {
  const response = (error as { context?: Response } | null)?.context;
  if (response && typeof response.json === 'function') {
    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    const text = body?.error ?? body?.message;
    if (text) return text;
  }
  return toUserMessage(error, 'That did not work. Please try again.');
}

function windowEnd(createdAt: string, channel: 'mpesa' | 'card', expiresAt?: string | null): string {
  if (expiresAt) return expiresAt;
  return new Date(new Date(createdAt).getTime() + FALLBACK_WINDOW_MINUTES[channel] * MS_PER_MINUTE).toISOString();
}

export function usePlatformCheckout(onPaid: () => void) {
  const [run, setRun] = useState<PayRun>(IDLE);
  const live = useRef(true);
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;
  const stopListen = useRef<(() => void) | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asker = useRef<ReturnType<typeof setInterval> | null>(null);
  const watching = useRef<string | null>(null);
  /** The watched payment is on Paystack's page, away from this screen. */
  const watchingPage = useRef(false);

  const unwatch = useCallback(() => {
    stopListen.current?.();
    stopListen.current = null;
    if (deadline.current) clearTimeout(deadline.current);
    deadline.current = null;
    if (asker.current) clearInterval(asker.current);
    asker.current = null;
    watching.current = null;
  }, []);

  /** Applies a status the server gave; true when the watch is over. */
  const apply = useCallback((reference: string, status: string | undefined, reason?: string | null): boolean => {
    if (!live.current || watching.current !== reference) return true;
    if (status === 'paid' || status === 'failed') {
      clearPayNote(reference);
      if (watchingPage.current) comeBack();
    }
    if (status === 'paid') {
      unwatch();
      setRun((r) => ({ ...r, phase: 'paid', message: null, checking: false }));
      paidRef.current();
      return true;
    }
    if (status === 'failed') {
      unwatch();
      setRun((r) => ({ ...r, phase: unpaidPhase(reason), message: failedText(reason), checking: false }));
      return true;
    }
    // Paystack's page is still open after a refused card: say why, and keep waiting.
    if (reason) setRun((r) => ({ ...r, message: `Last try: ${reason}` }));
    return false;
  }, [unwatch]);

  /** Reads the row once (no Paystack call). */
  const readOnce = useCallback(async (reference: string) => {
    const { data } = await getSupabase().rpc('my_platform_attempt', { p_reference: reference });
    const row = data as { status?: string; failure_reason?: string | null } | null;
    apply(reference, row?.status, row?.failure_reason);
  }, [apply]);

  /** Asks Paystack (through platform-pay, which settles it). */
  const askPaystack = useCallback(async (reference: string): Promise<{ status?: string; reason?: string | null }> => {
    const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'status', reference } });
    return (data as { status?: string; reason?: string | null } | null) ?? {};
  }, []);

  /** Asks Paystack once and applies the answer; true when the watch is over. */
  const askAndApply = useCallback(async (reference: string): Promise<boolean> => {
    const { status, reason } = await askPaystack(reference).catch(() => ({ status: undefined, reason: null }));
    return apply(reference, status, reason);
  }, [apply, askPaystack]);

  const watch = useCallback((reference: string, expiresAt: string, channel: 'mpesa' | 'card') => {
    unwatch();
    watching.current = reference;
    watchingPage.current = channel === 'card';
    stopListen.current = listenTable('platform_checkouts', `reference=eq.${reference}`, (change) => {
      if (isResync(change)) {
        void readOnce(reference);
        return;
      }
      const row = change.new as { status?: string; failure_reason?: string | null } | null;
      apply(reference, row?.status, row?.failure_reason);
    });
    // The row may have changed before the listener was in place.
    void readOnce(reference);
    // Ask Paystack every few seconds: it never calls us for a cancel. One question at a time.
    let asking = false;
    asker.current = setInterval(() => {
      if (asking || watching.current !== reference) return;
      // In the apps Paystack's page covers this screen: keep asking, so we can come back.
      if (payPlace() === 'web' && document.visibilityState === 'hidden') return;
      asking = true;
      void askAndApply(reference).finally(() => { asking = false; });
    }, ASK_EVERY_MS[channel]);
    const msLeft = new Date(expiresAt).getTime() - Date.now() + LAST_CHECK_GRACE_MS;
    deadline.current = setTimeout(async () => {
      if (watching.current !== reference) return;
      if (asker.current) clearInterval(asker.current);
      asker.current = null;
      if (await askAndApply(reference)) return;
      if (live.current && watching.current === reference) {
        setRun((r) => ({ ...r, phase: 'overdue', message: OVERDUE_TEXT }));
      }
    }, Math.max(msLeft, 0));
  }, [apply, askAndApply, readOnce, unwatch]);

  useEffect(() => holdCheckout(), []);

  useEffect(() => {
    live.current = true;
    // Back to the front (phone unlocked after the PIN, tab switched back from Paystack's page): ask Paystack.
    const onFront = () => {
      if (document.visibilityState === 'visible' && watching.current) void askAndApply(watching.current);
    };
    document.addEventListener('visibilitychange', onFront);
    window.addEventListener('focus', onFront);
    return () => {
      live.current = false;
      document.removeEventListener('visibilitychange', onFront);
      window.removeEventListener('focus', onFront);
      unwatch();
    };
  }, [askAndApply, unwatch]);

  /** Carry on following a payment started earlier (the screen was closed or reloaded). */
  const resume = useCallback((pending: NonNullable<ChargeView['pending']>) => {
    const expiresAt = windowEnd(pending.created_at, pending.channel, pending.expires_at);
    setRun({ ...IDLE, phase: 'waiting', reference: pending.reference, choice: pending.channel, amount: pending.amount, url: pending.url, expiresAt });
    watch(pending.reference, expiresAt, pending.channel);
  }, [watch]);

  /** saveCard: keep the card to renew automatically (card only; kept only if Paystack allows). */
  const start = useCallback(async (chargeId: string, choice: PayChoice, phone: string, saveCard = false) => {
    setRun({ ...IDLE, phase: 'starting', choice });
    const place = payPlace();
    const { data, error } = await getSupabase().functions.invoke('platform-pay', {
      body: { action: 'start', chargeId, channel: choice, phone, place, returnUrl: window.location.href, saveCard: choice === 'card' && saveCard },
    });
    if (!live.current) return;
    if (error) {
      setRun({ ...IDLE, phase: 'failed', choice, message: await functionError(error) });
      return;
    }
    const result = data as { reference: string; amount: number; authorizationUrl: string | null; message: string | null; expiresAt?: string | null };
    const channel = choice === 'mpesa' ? 'mpesa' : 'card';
    const expiresAt = windowEnd(new Date().toISOString(), channel, result.expiresAt);
    setRun({ ...IDLE, phase: 'waiting', reference: result.reference, choice, amount: result.amount, url: result.authorizationUrl, expiresAt, message: result.message });
    watch(result.reference, expiresAt, channel);
    if (!result.authorizationUrl) return;
    const userId = useAuthStore.getState().currentUser?.id;
    if (userId) {
      savePayNote({
        reference: result.reference, userId, businessId: useBusinessStore.getState().activeBusinessId ?? null,
        tab: useUiStore.getState().activeTab, section: paySection(), at: Date.now(),
      });
    }
    // Not opened: the waiting card keeps its link to the page.
    await openPayPage(result.authorizationUrl).catch(() => {});
  }, [watch]);

  /** "Refresh payment": ask Paystack now. Works while waiting and after the window ended. */
  const checkNow = useCallback(async () => {
    const reference = run.reference;
    if (!reference) return;
    setRun((r) => ({ ...r, checking: true }));
    if (!watching.current) watching.current = reference;
    if (await askAndApply(reference)) return;
    if (!live.current) return;
    setRun((r) => ({ ...r, checking: false, message: r.phase === 'overdue' ? OVERDUE_TEXT : NOT_IN_TEXT }));
  }, [run.reference, askAndApply]);

  /** Stop waiting and go back to the ways to pay. Paystack is asked first: money that already arrived still counts. */
  const cancel = useCallback(async (): Promise<boolean> => {
    const reference = run.reference;
    if (!reference) {
      unwatch();
      setRun(IDLE);
      return true;
    }
    const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'cancel', reference } });
    const status = (data as { status?: string } | null)?.status;
    if (!live.current) return false;
    if (!status) {
      // Not asked: the payment may still go through, so keep waiting.
      setRun((r) => ({ ...r, message: NOT_CANCELLED_TEXT }));
      return false;
    }
    unwatch();
    clearPayNote(reference);
    if (status === 'paid') {
      setRun((r) => ({ ...r, phase: 'paid' }));
      paidRef.current();
      return false;
    }
    setRun((r) => ({ ...IDLE, phase: 'cancelled', choice: r.choice, message: CANCELLED_TEXT }));
    return true;
  }, [run.reference, unwatch]);

  // The phone app opened again because Cancel was pressed on Paystack's page.
  useEffect(() => nativePlatformService.onDeepLinkReceived((link) => {
    if (watching.current && linkSaysCancelled(link)) void cancel();
  }), [cancel]);

  const reset = useCallback(() => {
    unwatch();
    setRun(IDLE);
  }, [unwatch]);

  return { run, start, resume, cancel, reset, checkNow };
}
