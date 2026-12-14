// What a guest gave at checkout, carried to the sign-up form when they ask for an account. Kept in
// this tab only, and read once.
const KEY = 'kkm_signup_prefill_v1';

export interface Prefill { firstName: string; lastName: string; phone: string; email: string }

export function savePrefill(p: Prefill): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* the form starts empty */ }
}

export function takePrefill(): Prefill | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && typeof p.firstName === 'string' ? p : null;
  } catch {
    return null;
  }
}
