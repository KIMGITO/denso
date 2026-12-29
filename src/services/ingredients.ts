// Moving stock between a product for sale and its kitchen copy on the Ingredients screen
// (20261231082 move_to_ingredients / move_from_ingredients). The database checks
// ingredients.edit, refuses more than is in stock and keeps the books equal to the shelf.
import { getSupabase } from './supabaseClient';
import { roundQty } from '../utils/money';

export interface MoveResult {
  reference: string;
  productId: string;
  ingredientId: string;
  productStock: number;
  ingredientStock: number;
}

async function move(fn: string, args: Record<string, unknown>): Promise<MoveResult> {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) throw error;
  return {
    reference: data?.reference ?? '',
    productId: data?.productId ?? '',
    ingredientId: data?.ingredientId ?? '',
    productStock: Number(data?.productStock ?? 0),
    ingredientStock: Number(data?.ingredientStock ?? 0),
  };
}

/** Takes qty off a product for sale and puts it on its kitchen copy (made on first use). */
export const moveToIngredients = (productId: string, qty: number) =>
  move('move_to_ingredients', { p_product_id: productId, p_qty: roundQty(qty) });

/** Gives qty of a kitchen copy back to the product it came from. */
export const moveFromIngredients = (ingredientId: string, qty: number) =>
  move('move_from_ingredients', { p_ingredient_id: ingredientId, p_qty: roundQty(qty) });
