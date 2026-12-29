// What a batch takes from stock: the same sums as fn_create_production_batch (20261231074), so the
// Recipes screen shows before saving exactly what the database will take.
//   * A recipe is for one batch that makes yieldQty yieldUnit. Making N takes each line x N / yield.
//   * A line's unit is turned into its ingredient's stock unit (500 g of flour counted in kg = 0.5 kg).
//   * The waste % is extra, and is recorded as waste.
//   * Quantities have one decimal. An amount that would round more than 5% is refused (tooSmall).
import { roundQty } from './money';
import { convertQty } from './units';

/** How far a rounded amount may be from the exact one before the batch is refused. */
export const ROUNDING_LIMIT = 0.05;
const PERCENT = 100;

export interface RecipeLine {
  quantityRequired: number;
  wastePercentage?: number;
  unit: string;
}

export interface BatchNeed {
  /** Taken as used, in the ingredient's stock unit. */
  use: number;
  /** Taken as expected waste. */
  waste: number;
  /** use + waste: what leaves the shelf. */
  total: number;
  /** The exact amount before rounding to one decimal. */
  exact: number;
  /** The amount can't be taken to one decimal: count this ingredient in a smaller unit. */
  tooSmall: boolean;
}

/**
 * One recipe line for a batch, or null when a unit doesn't convert (the database refuses those
 * when the recipe is saved).
 */
export function batchNeed(
  line: RecipeLine,
  recipe: { yieldQuantity: number; yieldUnit: string },
  made: { quantity: number; unit: string },
  stockUnit: string,
): BatchNeed | null {
  const madeInYield = convertQty(made.quantity, made.unit || recipe.yieldUnit, recipe.yieldUnit);
  if (madeInYield == null || !(recipe.yieldQuantity > 0)) return null;
  const need = convertQty(line.quantityRequired * (madeInYield / recipe.yieldQuantity), line.unit, stockUnit);
  if (need == null) return null;
  const wasteExact = (need * (line.wastePercentage || 0)) / PERCENT;
  const exact = need + wasteExact;
  const total = roundQty(exact);
  const waste = Math.min(roundQty(wasteExact), total);
  return {
    use: roundQty(total - waste),
    waste,
    total,
    exact,
    tooSmall: exact > 0 && Math.abs(total - exact) > exact * ROUNDING_LIMIT,
  };
}
