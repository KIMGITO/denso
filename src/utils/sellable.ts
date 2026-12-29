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
 * Ingredients screen, never on Products. A product for sale can have one kitchen copy
 * (`ingredientOf` = its id) that stock is moved into for recipes.
 */
export function isIngredient(p: Pick<Product, 'soldToCustomers'>): boolean {
  return p.soldToCustomers === false;
}

/** The kitchen copy of a product for sale, if it has one. */
export function kitchenStockOf(productId: string, products: Product[]): Product | undefined {
  return products.find((p) => p.ingredientOf === productId);
}

/** What the Products screen or the Ingredients screen lists. */
export function listFor<T extends Pick<Product, 'soldToCustomers'>>(kind: 'products' | 'ingredients', products: T[]): T[] {
  return products.filter((p) => (kind === 'ingredients') === isIngredient(p));
}
