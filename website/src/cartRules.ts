// How much of a product a customer may put in the cart. The shop tells the website how much is
// left after other customers' 30-minute holds (Product.available, 20261218001); the server checks
// again when the order is placed, so this only saves the customer a refused checkout.
import type { CartLine, Product } from './api';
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

const normalise = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Moves cart lines from one branch's products to another's. Products are per branch, so a line is
 * matched to the new branch's product by name. A line the new branch has no product for is kept
 * (with its name) so switching back brings it back; nothing is ever dropped. Prices are never
 * stored on a line: they always come from the products being shown.
 */
export function rehomeCart(lines: CartLine[], from: Product[], to: Product[]): CartLine[] {
  const fromById = new Map(from.map((p) => [p.id, p]));
  const toByName = new Map(to.map((p) => [normalise(p.name), p.id]));
  const toIds = new Set(to.map((p) => p.id));
  return lines.map((line) => {
    const name = line.name ?? fromById.get(line.productId)?.name;
    if (toIds.has(line.productId)) return { ...line, name: name ?? line.name };
    const id = name ? toByName.get(normalise(name)) : undefined;
    return id ? { productId: id, quantity: line.quantity, name } : name ? { ...line, name } : line;
  });
}

/** Lines this branch can sell now, and lines it can't (no such product, or sold out). */
export function splitCart(lines: CartLine[], products: Product[]): { ready: { line: CartLine; product: Product }[]; missing: CartLine[] } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const ready: { line: CartLine; product: Product }[] = [];
  const missing: CartLine[] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (product && product.inStock) ready.push({ line, product });
    else missing.push(line);
  }
  return { ready, missing };
}

/**
 * At sign-in, the newer of this device's cart and the one saved on the server wins (20261231088).
 * A saved cart that is newer, even an empty one after an order on another device, replaces this
 * device's; otherwise this device's is saved. changedAt and updatedAt are milliseconds.
 */
export function pickCartOnSignIn(
  local: { lines: CartLine[]; changedAt: number },
  server: { lines: CartLine[]; updatedAt: number | null },
): { use: 'local' | 'server'; lines: CartLine[] } {
  if (server.updatedAt === null) return { use: 'local', lines: local.lines };
  if (!local.lines.length || server.updatedAt > local.changedAt) return { use: 'server', lines: server.lines };
  return { use: 'local', lines: local.lines };
}
