// src/utils/platformConsole.ts
// The platform console is part of the main app (SaaS step 7), but only for platform admins and
// only when they open it. While it is open no business screen shows; closing it goes back to
// the branch they had (or the branch chooser / start screen).
// The database is the real gate: every console call refuses anyone who isn't a platform admin.

import { useEffect, useState } from 'react';
import { getSupabase } from '../services/supabaseClient';

const KEY = 'kkm_platform_console';
const EVENT = 'kkm-platform-console';

export function isConsoleOpen(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setConsoleOpen(open: boolean): void {
  try {
    if (open) sessionStorage.setItem(KEY, '1');
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the event below still switches the view */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useConsoleOpen(): boolean {
  const [open, setOpen] = useState(isConsoleOpen);
  useEffect(() => {
    const on = () => setOpen(isConsoleOpen());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return open;
}

/** What F5 / Ctrl+R and Ctrl+K do while the console is open (the console registers them). */
let actions: { reload: () => void; search: () => void } | null = null;

export function setConsoleActions(next: { reload: () => void; search: () => void }): () => void {
  actions = next;
  return () => {
    if (actions === next) actions = null;
  };
}

export const consoleActions = () => actions;

const TARGET_KEY = 'kkm_console_target';
const TARGET_SECTIONS: readonly string[] = ['approvals'];
// A UUID. Matches "0b6e1c1a-5d3e-4c2f-9a41-3f2d8e7b6a10"; rejects "not-a-uuid".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&flags=i&testString=0b6e1c1a-5d3e-4c2f-9a41-3f2d8e7b6a10
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ConsoleTarget {
  section: string;
  payment?: string;
}

/**
 * An admin email's "Open the payment" button opens the app at ?console=approvals&payment=<id>.
 * Remember where it pointed (the sign-in screen may come first) and open the console. Only a
 * platform admin ever sees the console: the app shows it to nobody else, and the database
 * refuses every console call from anyone else.
 */
export function captureConsoleLink(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const section = params.get('console') ?? '';
    if (!TARGET_SECTIONS.includes(section)) return;
    const payment = params.get('payment') ?? '';
    const target: ConsoleTarget = { section, ...(UUID.test(payment) ? { payment } : {}) };
    sessionStorage.setItem(TARGET_KEY, JSON.stringify(target));
    sessionStorage.setItem(KEY, '1');
    params.delete('console');
    params.delete('payment');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  } catch {
    /* no storage or no window: the link just opens the app */
  }
}

/** The remembered link target, once (the console reads it as it opens). */
export function consumeConsoleTarget(): ConsoleTarget | null {
  try {
    const raw = sessionStorage.getItem(TARGET_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(TARGET_KEY);
    const parsed = JSON.parse(raw) as ConsoleTarget;
    return TARGET_SECTIONS.includes(parsed.section) ? parsed : null;
  } catch {
    return null;
  }
}

captureConsoleLink();

/** Answers per signed-in account, asked once per app run. */
const answers = new Map<string, boolean>();

/** Is this person a platform admin? (false until the server says yes) */
export function usePlatformAdmin(userId: string | null | undefined): boolean {
  const [yes, setYes] = useState(() => (userId ? answers.get(userId) ?? false : false));
  useEffect(() => {
    if (!userId) {
      setYes(false);
      return;
    }
    if (answers.has(userId)) {
      setYes(answers.get(userId)!);
      return;
    }
    let live = true;
    const sb = getSupabase();
    // An invitation is accepted or declined by the person (PlatformAdminInvitePrompt), never taken for them.
    sb.rpc('is_platform_admin')
      .then(({ data, error }) => {
        const v = !error && data === true;
        answers.set(userId, v);
        if (live) setYes(v);
      });
    return () => {
      live = false;
    };
  }, [userId]);
  return yes;
}

/** Forget the cached answer, e.g. after claiming the admin role. */
export function forgetPlatformAdmin(userId: string): void {
  answers.delete(userId);
}
