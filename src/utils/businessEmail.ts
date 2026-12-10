// Plain-language helpers for the business email add-ons (20261231030): the handle on the platform
// domain (kaykays@denso.co.ke) and receiving on the business's own domain.

const FALLBACK = 'That did not work. Please try again.';

/** The database's own sentences pass through; raw database errors become one. */
export function describeHandleError(message: string): string {
  const m = (message || '').trim();
  if (!m) return FALLBACK;
  if (/duplicate key|unique/i.test(m)) return 'That name is taken. Choose another.';
  return m;
}

/** handle@domain, as the database lower-cases it; null until both exist. */
export function handleAddress(handle: string | null | undefined, domain: string | null | undefined): string | null {
  const h = (handle ?? '').trim().toLowerCase();
  const d = (domain ?? '').trim().toLowerCase();
  return h && d ? `${h}@${d}` : null;
}

const KNOWN_HOSTS: Array<[RegExp, string]> = [
  [/google(mail)?\.com$|googlemail/i, 'Google (Gmail or Workspace)'],
  [/outlook\.com$|protection\.outlook|microsoft/i, 'Microsoft 365'],
  [/zoho\./i, 'Zoho Mail'],
  [/titan\.email|hostinger/i, 'Titan or Hostinger'],
];

/**
 * Said before the business adds the receiving record: when the domain already has mail somewhere,
 * pointing it at us would stop that mail. Null when the domain has no mail records yet.
 */
export function receivingWarning(existingMx: string[]): string | null {
  if (!existingMx.length) return null;
  const known = KNOWN_HOSTS.find(([re]) => existingMx.some((h) => re.test(h)))?.[1];
  const where = known ?? existingMx.join(', ');
  return `This domain already receives mail through ${where}. Adding our record would stop that mail. `
    + 'Use a sub-domain instead (for example mail.yourdomain.co.ke), or keep using your current mail and forward what you want here.';
}
