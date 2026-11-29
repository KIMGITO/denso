// How much of a product a customer may put in the cart. The shop tells the website how much is
// left after other customers' 30-minute holds (Product.available, 20261218001); the server checks
// again when the order is placed, so this only saves the customer a refused checkout.
import type { Product } from './api';
import { roundQty } from './numbers';

/** The most of one product in one order (the server's limit too). */
export const MAX_QUANTITY = 1000;
/** "Only N left" shows at this many or fewer. */
export const LOW_STOCK_NOTE_AT = 10;

/** The most this product can be ordered now. A shop on an older database sends no number. */
export function maxQuantity(product: Pick<Product, 'available' | 'inStock'> | undefined): number {
  if (!product) return MAX_QUANTITY;
  if (!product.inStock) return 0;
  const left = product.available;
  return typeof left === 'number' ? Math.min(MAX_QUANTITY, Math.max(0, roundQty(left))) : MAX_QUANTITY;
}

/** The wanted amount, kept within what is left (1 decimal place). */
export function capQuantity(product: Pick<Product, 'available' | 'inStock'> | undefined, wanted: number): number {
  return Math.min(roundQty(wanted), maxQuantity(product));
}

/** How many are left when it is worth telling the customer, otherwise null. */
export function lowStockLeft(product: Pick<Product, 'available' | 'inStock'>): number | null {
  const max = maxQuantity(product);
  return product.inStock && typeof product.available === 'number' && max > 0 && max <= LOW_STOCK_NOTE_AT ? max : null;
}
