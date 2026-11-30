// src/services/joinCodes.ts
// The one "Enter your code" box: a personal invitation or a business join code, both 8
// letters/numbers (ABCD-EFGH). The server works out which it is (check_code before sign-in,
// use_code after, 20261219001). Every code works once.
//
// A code entered before the person has an account is kept in this tab (sessionStorage) while
// they create the account and confirm the email, then used once they are signed in. The server
// checks it again then, so nothing here is trusted.

import { getSupabase } from './supabaseClient';
import { useAuthStore } from '../stores/authStore';
import { useNotificationStore } from '../stores/notificationStore';
import { toUserMessage } from '../utils/userError';

export const CODE_LENGTH = 8;
/** Codes are shown in two halves of this many characters: ABCD-EFGH. */
export const CODE_HALF = CODE_LENGTH / 2;
// Anything that is not a letter or number: "abcd-efgh" -> "abcdefgh", "AB 12" -> "AB12".
// https://regex101.com/?regex=%5B%5EA-Za-z0-9%5D&testString=abcd-efgh%0AAB%2012
const NOT_CODE_CHAR = /[^A-Za-z0-9]/g;
// The old "INV-" prefix at the start: matches "INV-ABCD", "inv-abcd"; rejects "ABINV-CD".
// https://regex101.com/?regex=%5E%5Cs*INV-&flags=i&testString=INV-ABCD%0Ainv-abcd%0AABINV-CD
const OLD_PREFIX = /^\s*INV-/i;
const PENDING_KEY = 'kkm_join_code';

/** What a code is for, before using it. No personal details. */
export interface CodeCheck {
  kind: 'invite' | 'join';
  business_name: string;
  role?: string;
  supplier?: boolean;
  /** The invited email, masked: "ja***@gmail.com". */
  email_hint?: string;
  /** A join code this account already used: its request is waiting. */
  already_sent?: boolean;
}

export interface CodeUse {
  kind: 'invite' | 'join';
  /** already_member: an invitation to a business they are already in; it is used up and their role there is unchanged. */
  status: 'joined' | 'requested' | 'already_sent' | 'already_member';
  business_name: string;
  business_id?: string;
  /** Their role there (already_member). */
  role?: string;
}

/** Letters and numbers only, upper case: "abcd-efgh" -> "ABCDEFGH". */
export const cleanCode = (text: string): string => text.replace(NOT_CODE_CHAR, '').toUpperCase();

/** "ABCDEFGH" -> "ABCD-EFGH". */
export const showCode = (code: string): string =>
  code.length === CODE_LENGTH ? `${code.slice(0, CODE_HALF)}-${code.slice(CODE_HALF)}` : code;

/** The code in whatever was scanned, pasted or opened: a ?join= / ?invite= link or the code itself. */
export function codeFrom(text: string): string | null {
  const raw = text.trim();
  try {
    const url = new URL(raw);
    const inLink = url.searchParams.get('join') ?? url.searchParams.get('invite') ?? url.searchParams.get('code');
    if (inLink) return codeFrom(inLink);
  } catch {
    /* not a link */
  }
  const code = cleanCode(raw.replace(OLD_PREFIX, ''));
  return code.length === CODE_LENGTH ? code : null;
}

/** Does this email fit an invitation's masked one ("ja***@gmail.com")? No hint: any email. */
export function fitsEmailHint(email: string, hint?: string): boolean {
  if (!hint) return true;
  const [start, domain] = hint.toLowerCase().split('***@');
  const e = email.trim().toLowerCase();
  return e.startsWith(start) && e.endsWith(`@${domain}`);
}

export function savePendingCode(code: string): void {
  try {
    sessionStorage.setItem(PENDING_KEY, cleanCode(code));
  } catch {
    /* they type it again after signing in */
  }
}

export function readPendingCode(): string {
  try {
    return sessionStorage.getItem(PENDING_KEY) ?? '';
  } catch {
    return '';
  }
}

export function clearPendingCode(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* nothing saved */
  }
}

type Answer<T> = { ok: true; data: T } | { ok: false; error: string };

async function call<T>(fn: 'check_code' | 'use_code', code: string): Promise<Answer<T>> {
  const { data, error } = await getSupabase().rpc(fn, { p_code: cleanCode(code) });
  if (error) return { ok: false, error: toUserMessage(error, 'Could not check the code. Check your connection and try again.') };
  // A wrong code is an answer, not an error, so the guess stays counted on the server.
  if (data?.error) return { ok: false, error: String(data.error) };
  return { ok: true, data: data as T };
}

/** What the code is for (works before sign-in). */
export const checkCode = (code: string): Promise<Answer<CodeCheck>> => call<CodeCheck>('check_code', code);

/** Join (invitation) or ask to join (join code). Signed in, email confirmed. */
export const useCode = (code: string): Promise<Answer<CodeUse>> => call<CodeUse>('use_code', code);

/** The sentence shown after a code was used. */
export function codeUseMessage(u: CodeUse): string {
  if (u.status === 'joined') return `You joined ${u.business_name}.`;
  if (u.status === 'already_sent') return `Request already sent to ${u.business_name}. Wait for approval.`;
  if (u.status === 'already_member') return `You're already in ${u.business_name}${u.role ? ` as ${u.role}` : ''}. Nothing was changed.`;
  return `Request sent to ${u.business_name}. You can open it once a manager lets you in.`;
}

/**
 * Uses the code kept from before sign-in, if any (after the account is made or signed in).
 * Joined: the account is reloaded, so the business opens. Returns what happened, or null.
 */
export async function applyPendingCode(): Promise<Answer<CodeUse> | null> {
  const code = readPendingCode();
  if (!code) return null;
  const res = await useCode(code);
  clearPendingCode();
  const toast = useNotificationStore.getState().showToast;
  if (res.ok) {
    const titles: Record<CodeUse['status'], string> = { joined: 'Joined', requested: 'Request sent', already_sent: 'Request sent', already_member: 'Already a member' };
    toast(titles[res.data.status], codeUseMessage(res.data), undefined, res.data.status === 'joined' ? 'success' : 'info');
    if (res.data.status === 'joined') await useAuthStore.getState().refreshSession();
  } else {
    toast('Code not used', res.error, undefined, 'error');
  }
  return res;
}
