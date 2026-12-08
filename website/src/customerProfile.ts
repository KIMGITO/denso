// The customer details every part of the business uses, shared by the website and the ISMS app
// (the app imports this file, like heroSlides.ts). The database applies the same rules
// (fn_normalize_phone, fn_customer_standard in 20261128001_customer_profile.sql).
//
// Needed to sign up: first name and phone number (last name optional). Everything else can be added later.

/** Labels and examples, so both apps ask in the same words. */
export const CUSTOMER_FIELDS = {
  name: { label: 'Full name', placeholder: 'e.g. Jane Wanjiru' },
  firstName: { label: 'First name', placeholder: 'e.g. Jane' },
  lastName: { label: 'Last name (optional)', placeholder: 'e.g. Wanjiru' },
  phone: { label: 'Phone number', placeholder: '0712 345 678' },
  email: { label: 'Email', placeholder: 'e.g. jane@gmail.com' },
  zone: { label: 'Delivery area', placeholder: 'Choose your area' },
  address: { label: 'Estate, street or road', placeholder: 'e.g. Kahawa West, Kamiti Road' },
  building: { label: 'Building and house no.', placeholder: 'e.g. Baraka Flats, House B4' },
  landmark: { label: 'Nearby landmark', placeholder: 'e.g. Opposite Shell petrol station' },
  notes: { label: 'Delivery instructions', placeholder: 'e.g. Call when you arrive at the gate' },
} as const;

export const NAME_MAX = 100;
export const LIMITS = { address: 200, building: 120, landmark: 120, notes: 300 } as const;

export const MESSAGES = {
  name: 'Please enter your full name.',
  firstName: 'Please enter your first name.',
  phone: 'Please enter a valid phone number, like 0712 345 678.',
} as const;

/** One space between words, trimmed, at most 100 characters. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
}

/** A person's name in two parts: first name (required) and last name (optional). */
export interface NameParts {
  firstName: string;
  lastName: string;
}

/** "First Last" from the parts, the way the database keeps `name` (20261231018_first_last_names.sql). */
export function joinName(firstName: string | null | undefined, lastName?: string | null): string {
  return [cleanName(firstName ?? ''), cleanName(lastName ?? '')].filter(Boolean).join(' ').slice(0, NAME_MAX);
}

/** Splits a full name the way the database does: first word = first name, the rest = last name. */
export function splitName(full: string | null | undefined): NameParts {
  const t = cleanName(full ?? '');
  const i = t.indexOf(' ');
  return i < 0 ? { firstName: t, lastName: '' } : { firstName: t.slice(0, i), lastName: t.slice(i + 1) };
}

/** The parts of a stored person: first_name/last_name when the row has them, else the full name split. */
export function nameParts(row: { first_name?: string | null; last_name?: string | null; name?: string | null } | null | undefined): NameParts {
  const first = cleanName(row?.first_name ?? '');
  if (first) return { firstName: first, lastName: cleanName(row?.last_name ?? '') };
  return splitName(row?.name);
}

/** The name parts a sign-up or Google left on the login: first_name/last_name, Google's given_name/family_name, else the full name split. */
export function namePartsFromMeta(meta: Record<string, unknown> | null | undefined): NameParts {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const first = str(meta?.first_name) || str(meta?.given_name);
  if (first) return { firstName: first, lastName: str(meta?.last_name) || str(meta?.family_name) };
  return splitName(str(meta?.name) || str(meta?.full_name));
}

/** A Kenyan mobile number (Safaricom, Airtel, Telkom; 07… or 01…) as +254…, or null. */
function kenyan(digits: string): string | null {
  if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
  if (/^[17]\d{8}$/.test(digits)) return `+254${digits}`;
  return null;
}

/**
 * Any phone number in the one stored form, or null when it can't be used.
 * Kenyan numbers work in every usual form. A number typed with its country code (+256…, 00256…)
 * is kept when it has 9 to 15 digits. `countryCode` is the country picked beside the box in the app.
 */
export function normalizePhone(input: string, countryCode = '+254'): string | null {
  let raw = (input ?? '').trim().replace(/^00/, '+');
  if (!raw.startsWith('+') && countryCode !== '+254') {
    raw = `${countryCode}${raw.replace(/\D/g, '').replace(/^0/, '')}`;
  }
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    if (digits.startsWith('254')) return kenyan(digits);
    return /^[1-9]\d{8,14}$/.test(digits) ? `+${digits}` : null;
  }
  return kenyan(digits);
}

export const isValidPhone = (input: string, countryCode = '+254') => normalizePhone(input, countryCode) !== null;

/** Shows +254712345678 as 0712 345 678; other countries as stored. */
export function displayPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const m = phone.match(/^\+254(\d{3})(\d{3})(\d{3})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : phone;
}

export interface DeliveryLocation {
  zoneName?: string | null;
  address?: string | null;
  building?: string | null;
  landmark?: string | null;
}

/** The delivery location as one line for orders, receipts and riders. */
export function formatLocation(loc: DeliveryLocation): string {
  return [loc.building, loc.address, loc.zoneName, loc.landmark]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

/** True when there is enough to find the door. */
export const hasLocation = (loc: DeliveryLocation) => Boolean((loc.address ?? '').trim() || (loc.building ?? '').trim());
