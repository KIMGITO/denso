// Status links seen on this device (guest orders). After signing in to an account, those orders
// move to it (claim_guest_orders): having the link is the proof they are yours.
const KEY = 'kkm_order_links_v1';
const KEEP = 20;

export function rememberedTokens(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

function save(list: string[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private window: the link still works */ }
}

export const rememberToken = (token: string): void => save([...rememberedTokens().filter((t) => t !== token), token].slice(-KEEP));
export const forgetTokens = (tokens: string[]): void => save(rememberedTokens().filter((t) => !tokens.includes(t)));
