/** Where "Open in maps" goes: the shop's own Google Maps link when set, else a search for the
 * name and address. Null when there is neither. */
export function mapLink(mapUrl: string | null | undefined, query: string | null | undefined): string | null {
  const own = mapUrl?.trim();
  if (own) return own;
  const q = query?.trim();
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}
