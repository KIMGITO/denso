/** The PostgREST `or` filter for finding shop orders by number, name or phone; null for no search. */
export function orderSearchFilter(query: string): string | null {
  const text = query.replace(/[^\p{L}\p{N} +\-']/gu, '').trim();
  if (!text) return null;
  const compact = text.replace(/[^\p{L}\p{N}]/gu, '');
  const digits = text.replace(/\D/g, '');
  const name = text.replace(/\+/g, '');
  const parts = [`order_number.ilike.*${compact}*`, `customer_name.ilike.*${name}*`];
  // The last 9 digits match a phone however it was stored or typed (0712…, +254712…).
  if (digits.length >= 7 && /^[\d +\-]+$/.test(text)) parts.push(`customer_phone.ilike.*${digits.slice(-9)}*`);
  return parts.join(',');
}
