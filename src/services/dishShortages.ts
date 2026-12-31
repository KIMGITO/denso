// Made-to-order dishes whose ingredients can't make one more (dish_shortages, 20261231100). The
// till warns but still sells: the sale takes what is there and the stock report shows it as
// "short for dishes", so the kitchen count can catch it.
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';
import { formatQty } from '../utils/money';

export interface DishShortage {
  dishId: string;
  ingredient: string;
  unit: string;
  need: number;
  have: number;
}

export async function fetchDishShortages(businessId: string): Promise<Map<string, DishShortage>> {
  const { data, error } = await getSupabase().rpc('dish_shortages', { p_business_id: toUuid(businessId) });
  if (error) throw error;
  const out = new Map<string, DishShortage>();
  for (const r of (data as any[]) || []) {
    out.set(r.dishId, { dishId: r.dishId, ingredient: r.ingredient || 'An ingredient', unit: r.unit || '', need: Number(r.need) || 0, have: Number(r.have) || 0 });
  }
  return out;
}

/** "One Plate of chips needs 0.3 kg of Potatoes, 0.1 kg left. It still sells." */
export function dishShortText(dish: string, s: DishShortage): string {
  const u = s.unit ? ` ${s.unit}` : '';
  return `One ${dish} needs ${formatQty(s.need)}${u} of ${s.ingredient}, ${formatQty(s.have)}${u} left. It still sells; count the kitchen when you can.`;
}
