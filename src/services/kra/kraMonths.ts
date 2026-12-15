// src/services/kra/kraMonths.ts
// Pure helpers for the KRA monthly file and tax status (20261231061): the PIN format, months in
// Kenya time, and the VAT rule (VAT once the business is VAT registered). No database here, so
// src/test/kraTaxTests.ts checks them directly; kraService.ts does the calls.

export interface TaxProfile {
  vatRegistered: boolean;
  kraPin?: string | null;
  /** Turnover Tax rate in percent (1.5 = 1.5%). */
  totRate?: number;
}

/** The default Turnover Tax rate, as kra_tax_profile.tot_rate. */
export const DEFAULT_TOT_RATE = 1.5;
const DEFAULT_VAT_PERCENT = 16;
const MONTH_DIGITS = 2;

// A KRA PIN: A or P, nine digits, one capital letter. Matches "P051234567X"; rejects "p051234567x".
// https://regex101.com/?regex=%5E%5BAP%5D%5B0-9%5D%7B9%7D%5BA-Z%5D%24&testString=P051234567X
const KRA_PIN = /^[AP][0-9]{9}[A-Z]$/;

export function isValidKraPin(pin: string): boolean {
  return KRA_PIN.test(pin);
}

/** YYYY-MM of a moment, in Kenya time. */
export function currentKraMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}`;
}

/** Only a month that has ended can be marked as submitted (the server checks the same). */
export function canSubmitMonth(month: string, now: Date = new Date()): boolean {
  return month < currentKraMonth(now);
}

/** "2026-11" as "November 2026". */
export function kraMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** The months to list, newest first: this month back to `count` months ago. */
export function recentKraMonths(count: number, now: Date = new Date()): string[] {
  const [y, m] = currentKraMonth(now).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(MONTH_DIGITS, '0')}`;
  });
}

/**
 * VAT a sale may charge, as a percent (16 = 16%): the business's rate once it is VAT registered,
 * else none. Unknown tax status (still loading) counts as not registered. The database applies the
 * same rule (vat_allowed), so an old app can't get VAT past it.
 */
export function vatPercentFromProfile(
  business: { taxPercentage?: number } | null | undefined,
  profile: Pick<TaxProfile, 'vatRegistered'> | null | undefined,
): number {
  if (!profile?.vatRegistered) return 0;
  return typeof business?.taxPercentage === 'number' ? business.taxPercentage : DEFAULT_VAT_PERCENT;
}
