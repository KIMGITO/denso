// src/app/auth/pendingCode.ts
/**
 * A code that was emailed and not used yet: which screen takes it and for which email. Kept on
 * the device (never the code or a password) because some phones close the app while the person
 * reads the email in another app, and it then starts again from the beginning (owner, 2026-12-19).
 */
export interface PendingCodeStep {
  screen: 'verify' | 'verify-reset-code';
  email: string;
  sentAt: number;
}
const PENDING_CODE_KEY = 'kkm_pending_code_v1';
/** Codes stop working long before this; after it the step is forgotten. */
const PENDING_CODE_MAX_MS = 30 * 60 * 1000;

export function readPendingCodeStep(now = Date.now()): PendingCodeStep | null {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_CODE_KEY) ?? 'null') as PendingCodeStep | null;
    const ok = !!v && (v.screen === 'verify' || v.screen === 'verify-reset-code') && typeof v.email === 'string'
      && !!v.email.trim() && typeof v.sentAt === 'number' && now - v.sentAt < PENDING_CODE_MAX_MS;
    if (!ok) {
      if (v) localStorage.removeItem(PENDING_CODE_KEY);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

export function savePendingCodeStep(screen: PendingCodeStep['screen'], email: string): void {
  try {
    const old = readPendingCodeStep();
    const same = old && old.screen === screen && old.email === email;
    const step: PendingCodeStep = { screen, email, sentAt: same ? old.sentAt : Date.now() };
    localStorage.setItem(PENDING_CODE_KEY, JSON.stringify(step));
  } catch { /* storage blocked: the step just isn't kept */ }
}

export function clearPendingCodeStep(): void {
  try { localStorage.removeItem(PENDING_CODE_KEY); } catch { /* nothing kept */ }
}
