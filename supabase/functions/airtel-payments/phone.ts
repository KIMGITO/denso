// supabase/functions/airtel-payments/phone.ts
// Airtel Money's number format. Which network a number is on lives in shared/kenyaPhone.ts.

import { kenyaLocal } from "../shared/kenyaPhone.ts";

export { networkOf, type KenyaNetwork } from "../shared/kenyaPhone.ts";

/** Airtel wants the number without the country code: 7XXXXXXXX or 1XXXXXXXX. */
export function toAirtelMsisdn(phone: string): string | null {
  return kenyaLocal(phone);
}
