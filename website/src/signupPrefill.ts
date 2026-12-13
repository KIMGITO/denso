// What a guest gave at checkout, carried to the sign-up form when they ask for an account. Kept in
// this tab only, and read once.
const STORAGE_KEY = 'kkm_signup_prefill_v1'; // gitleaks:allow

export interface Prefill { firstName: string; lastName: string; phone: string; email: string }

export function savePrefill(p: Prefill): void {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* the form starts empty */ }
}

export function takePrefill(): Prefill | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && typeof p.firstName === 'string' ? p : null;
  } catch {
    return null;
  }
}
