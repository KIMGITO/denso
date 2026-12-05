// The store picker: each branch is its own shop with its own products, prices and stock.
// Changing store loads that branch's shop, moves a signed-in customer's account there (so orders,
// points and messages go to that branch), and keeps cart items the new branch also sells.
import { fetchStorefront, rememberStore, Storefront, switchMyStore, WEBSITE_SLUG } from './api';
import { useAuth, useCart, useSite } from './store';
import { rehomeCart, splitCart } from './cartRules';
import { applyBrand } from './engine/apply';

/** The branches a customer can pick from. The picker only shows with two or more. */
export const storesOf = (site: Pick<Storefront, 'stores'> | null | undefined) => site?.stores ?? [];
export const hasStorePicker = (site: Pick<Storefront, 'stores'> | null | undefined) => storesOf(site).length >= 2;

/**
 * Switches to another branch. Returns how many cart lines the new branch doesn't sell (they stay
 * in the cart, flagged), so the page can say so. Throws a customer-ready error when it can't switch.
 */
export async function changeStore(slug: string): Promise<{ missing: number }> {
  const current = useSite.getState().site;
  const next = await fetchStorefront(slug);
  if (!next) {
    throw Object.assign(new Error('Store unavailable'), { customerMessage: 'That branch isn\'t taking online orders right now. Please pick another.' });
  }
  // The account moves first: if that fails, the customer stays where they were.
  if (useAuth.getState().account) await switchMyStore(slug);
  rememberStore(slug);

  // Products are per branch: lines are matched to the new branch's products by name, and the
  // ones it doesn't sell stay in the cart, flagged there, so switching back restores them.
  const { lines } = useCart.getState();
  const moved = rehomeCart(lines, current?.products ?? [], next.products);
  useCart.setState({ lines: moved });
  const missing = splitCart(moved, next.products).missing.length;

  applyBrand(next);
  useSite.getState().setSite(next);
  return { missing };
}

/**
 * Loads the shop this device last picked, falling back to the website's own when that branch is
 * gone or isn't one of this shop's branches.
 */
export async function loadStartingStore(load: (slug: string) => Promise<Storefront | null>, picked: string): Promise<Storefront | null> {
  if (picked !== WEBSITE_SLUG) {
    // A network error throws (the page retries); only a branch that is really gone is forgotten.
    const site = await load(picked);
    if (site && storesOf(site).some((s) => s.slug === WEBSITE_SLUG)) return site;
    rememberStore(WEBSITE_SLUG);
  }
  return load(WEBSITE_SLUG);
}
