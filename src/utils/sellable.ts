import type { Product } from '../types';

/**
 * Ingredients and made-to-order dishes (20261231078).
 * - Not sold (raw rice, flour): kept in stock and recipes, never offered on the till.
 * - Made to order (a plate of pilau): not counted, so the till never caps it by stock; each sale
 *   takes its recipe off the ingredients in the database.
 */

/** Whether the till may offer this product at all. */
export function isSoldAtTill(p: Pick<Product, 'soldToCustomers'>): boolean {
  return p.soldToCustomers !== false;
}

/** The most of this product a cart may hold: its stock, or no limit for a made-to-order dish. */
export function sellLimit(p: Pick<Product, 'stock' | 'madeToOrder'>): number {
  return p.madeToOrder ? Number.POSITIVE_INFINITY : Number(p.stock) || 0;
}

/**
 * Ingredients section (20261231082): an ingredient is a row not sold to customers. It lives on the
 * Ingredients screen, never on Products. A recipe takes any counted product, sold or not: mala
 * takes milk straight from the milk the till sells (one shared stock, 20261231100).
 */
export function isIngredient(p: Pick<Product, 'soldToCustomers'>): boolean {
  return p.soldToCustomers === false;
}

/** What the Products screen or the Ingredients screen lists. */
export function listFor<T extends Pick<Product, 'soldToCustomers'>>(kind: 'products' | 'ingredients', products: T[]): T[] {
  return products.filter((p) => (kind === 'ingredients') === isIngredient(p));
}

export interface IngredientForm {
  cost: number;
  minStock: number;
  reorderQty: number | null;
  preferredSupplierId: string | null;
  name: string;
  unit: string;
}

/**
 * What an ingredient edit may send. Cost and unit change only while nothing is on the shelf:
 * typing a new cost over stock would change the shelf value with no books entry (restocking sets
 * the cost instead).
 */
export function ingredientEdit(
  current: Pick<Product, 'stock'>,
  form: IngredientForm,
): Partial<Product> {
  const empty = !(Number(current.stock) > 0);
  const out: Partial<Product> = {
    minStock: form.minStock,
    reorderQty: form.reorderQty,
    preferredSupplierId: form.preferredSupplierId,
  };
  if (empty) out.cost = form.cost;
  out.name = form.name;
  if (empty) out.unit = form.unit;
  return out;
}

/**
 * What a recipe line may use: any counted product (sold or an ingredient), never a made-to-order
 * dish (it has no stock) or the product the recipe makes. The database checks the same
 * (fn_bom_line_rules, 20261231100).
 */
export function recipeIngredientChoices<T extends Pick<Product, 'id' | 'madeToOrder'>>(products: T[], makingId?: string | null): T[] {
  return products.filter((p) => !p.madeToOrder && p.id !== makingId);
}
