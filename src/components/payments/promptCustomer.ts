// The two decisions behind the till prompt's customer handling (TillPromptPanel), kept pure so
// they're tested (src/test/promptCustomerTests.ts).
import { normalizeKenyanPhone } from '../../../supabase/functions/shared/kenyaPhone';
import type { Customer } from '../../types';

/** Customers by their number as 254XXXXXXXXX, for an instant match with no server call. */
export function customersByPhone(customers: readonly Customer[]): ReadonlyMap<string, readonly Customer[]> {
  const map = new Map<string, Customer[]>();
  for (const c of customers) {
    const n = normalizeKenyanPhone(c.phone);
    if (!n) continue;
    const list = map.get(n);
    if (list) list.push(c); else map.set(n, [c]);
  }
  return map;
}

/**
 * The sale's customer changed: the phone box takes their number, unless the cashier typed a
 * different one or a prompt is out (or paid). Returns the new box value, or null to leave it.
 */
export function promptPhoneAfterCustomerChange(s: {
  readonly phone: string;
  readonly prevDefault: string;
  readonly nextDefault: string;
  readonly promptOut: boolean;
}): string | null {
  if (s.promptOut || s.prevDefault === s.nextDefault) return null;
  if (s.phone.trim() !== '' && s.phone !== s.prevDefault) return null;
  return s.phone === s.nextDefault ? null : s.nextDefault;
}
