// Saved items on the device (20261231089): one list per shop, so switching branch never loses a
// guest's saves. A signed-in shopper's list is also kept on the server; the device merges into the
// account once per shop, and after that the account's list wins (an item removed on another
// device must not come back from this one).

/** Product ids per shop slug, newest first. */
export type SavedLists = Record<string, string[]>;

/** The most saved items kept, the same as the server's limit. */
export const SAVED_MAX = 100;

export const listFor = (lists: SavedLists, slug: string): string[] => lists[slug] ?? [];

export const withList = (lists: SavedLists, slug: string, ids: string[]): SavedLists => ({ ...lists, [slug]: ids });

/** Saves or removes one product: new ones first, at most SAVED_MAX. */
export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids].slice(0, SAVED_MAX);
}

/** The single list kept before lists were per shop ({ ids }) becomes the current shop's. */
export function migrateOldList(old: unknown, slug: string): SavedLists {
  const ids = old && typeof old === 'object' && Array.isArray((old as { ids?: unknown }).ids) ? (old as { ids: unknown[] }).ids : null;
  if (!ids) return {};
  return { [slug]: ids.filter((id): id is string => typeof id === 'string') };
}

/** Whether this device's list for the shop still has to be merged into this account. */
export const needsMerge = (syncedFor: Record<string, string>, slug: string, accountId: string): boolean => syncedFor[slug] !== accountId;

/** Saves or removes one product in a shop's own list (read from the lists, never a stale copy). */
export const toggleInShop = (lists: SavedLists, slug: string, id: string): SavedLists => withList(lists, slug, toggleId(listFor(lists, slug), id));

/** On sign-out: lists that came from an account leave the device (the next person must not get
 *  them merged into theirs); a guest's own lists stay. */
export function forgetAccountLists(lists: SavedLists, syncedFor: Record<string, string>): { lists: SavedLists; syncedFor: Record<string, string> } {
  const kept: SavedLists = {};
  for (const [slug, ids] of Object.entries(lists)) if (!syncedFor[slug]) kept[slug] = ids;
  return { lists: kept, syncedFor: {} };
}
