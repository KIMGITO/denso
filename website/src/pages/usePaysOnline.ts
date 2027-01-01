import { useEffect, useState } from 'react';
import { paysOnline, storeSlug } from '../api';

/** One check per shop per page load: the trust strip, cart and order pages all ask. */
const asked = new Map<string, Promise<boolean>>();

/**
 * Whether the shop takes any payment online (M-Pesa, Airtel Money or card): null while checking.
 * Without one the server refuses website orders (20261231104), so the cart and checkout say so
 * before the customer fills anything in, and no page offers "Pay now" or promises M-Pesa.
 */
export function usePaysOnline(): boolean | null {
  const [pays, setPays] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const slug = storeSlug();
    const check = async () => {
      if (!asked.has(slug)) asked.set(slug, paysOnline());
      const answer = await asked.get(slug)!;
      if (alive) setPays(answer);
    };
    void check();
    return () => { alive = false; };
  }, []);
  return pays;
}
