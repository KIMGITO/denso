// supabase/functions/mpesa-payments/phone.ts

import { normalizeKenyanPhone } from "../shared/kenyaPhone.ts";

/** Daraja wants 2547XXXXXXXX or 2541XXXXXXXX. */
export function toMsisdn(phone: string): string | null {
  return normalizeKenyanPhone(phone);
}
