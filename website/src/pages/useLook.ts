import { siteLookFor, type SiteLook } from '../siteLook';
import { useStorefront } from '../store';
import { presetFor } from '../engine/tokens';

/** The shop's look: saved, else today's look (original design) or a starting look picked from the seed. */
export function useSiteLook(): SiteLook {
  const { look, lookSeed, brand } = useStorefront();
  return siteLookFor(look, lookSeed, presetFor(brand));
}
