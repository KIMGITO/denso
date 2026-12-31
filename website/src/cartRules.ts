// How much of a product a customer may put in the cart. The shop tells the website how much is
// left after other customers' 30-minute holds (Product.available, 20261218001); the server checks
// again when the order is placed, so this only saves the customer a refused checkout.
import type { CartLine, Product, StorefrontPack } from './api';
import { roundQty } from './numbers';

/** The most of one product in one order (the server's limit too). */
export const MAX_QUANTITY = 1000;
/** The storefront shows at most this many left (fn_public_storefront_data). */
const SHOWN_CAP = 100;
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

// ── Packs (20261231093) ─────────────────────────────────────────────────────────────────────
// A tray of 30 and loose eggs are two lines of one product. They share what is left, counted in
// pieces; the server checks again when the order is placed.

/** The pack a line is sold in, or undefined for pieces (or a pack the product no longer has). */
export const packOf = (product: Pick<Product, 'packs'> | undefined, packId?: string | null): StorefrontPack | undefined =>
  packId ? product?.packs?.find((k) => k.id === packId) : undefined;

/** Is this the line for that product in that pack (no pack = pieces)? */
export const isLine = (l: CartLine, productId: string, packId?: string | null): boolean =>
  l.productId === productId && (l.packId ?? null) === (packId ?? null);

/** Pieces a line takes from the shelf. */
const piecesOf = (l: CartLine, product: Product | undefined): number => l.quantity * (packOf(product, l.packId)?.size ?? 1);

/**
 * The most this line can hold: pieces up to what is left, or whole packs up to the packs left.
 * Other lines of the product take their pieces first, when the count is exact (under the shown cap).
 */
export function capLine(product: Product | undefined, packId: string | null | undefined, wanted: number, lines: CartLine[]): number {
  const others = lines.filter((l) => product && l.productId === product.id && !isLine(l, product.id, packId))
    .reduce((n, l) => n + piecesOf(l, product), 0);
  const pieceMax = maxQuantity(product);
  const exact = typeof product?.available === 'number' && pieceMax < SHOWN_CAP;
  if (!packId) return Math.max(0, Math.min(roundQty(wanted), exact ? roundQty(pieceMax - others) : pieceMax));
  const pack = packOf(product, packId);
  if (!pack || pack.inStock === false || !product?.inStock) return 0;
  const packsLeft = typeof pack.available === 'number' ? pack.available : MAX_QUANTITY;
  const fromPieces = exact ? Math.floor((pieceMax - others) / pack.size) : MAX_QUANTITY;
  return Math.max(0, Math.min(Math.floor(wanted), packsLeft, fromPieces, MAX_QUANTITY));
}

/** True when this line can't be ordered now: the product is sold out, or its pack (no whole tray
 *  left, or the pack was removed). Loose pieces of a product can still sell when its tray can't. */
export function lineSoldOut(product: Product | undefined, packId: string | null | undefined): boolean {
  if (!product?.inStock) return true;
  if (!packId) return false;
  const pack = packOf(product, packId);
  return !pack || pack.inStock === false || pack.available === 0;
}

/** Adds to the line for this product and pack (a new line if there is none), within what is left. */
export function addToLines(lines: CartLine[], product: Product | undefined, packId: string | null | undefined, quantity: number): CartLine[] {
  if (!product) return lines;
  const existing = lines.find((l) => isLine(l, product.id, packId));
  const next = capLine(product, packId, (existing?.quantity ?? 0) + quantity, lines);
  if (next <= 0 || next === existing?.quantity) return lines;
  if (existing) return lines.map((l) => (l === existing ? { ...l, quantity: next } : l));
  const pack = packOf(product, packId);
  return [...lines, { productId: product.id, quantity: next, name: product.name, ...(pack ? { packId: pack.id, packName: pack.name } : {}) }];
}

/** Sets one line's amount, within what is left. Unchanged when that leaves nothing. */
export function setLineQuantity(lines: CartLine[], product: Product | undefined, packId: string | null | undefined, quantity: number): CartLine[] {
  if (!product) return lines;
  const next = capLine(product, packId, quantity, lines);
  if (next <= 0) return lines;
  return lines.map((l) => (isLine(l, product.id, packId) ? { ...l, quantity: next } : l));
}

/** The most a line can be raised to (for the + button and the amount box). */
export const lineMax = (product: Product, line: CartLine, lines: CartLine[]): number => capLine(product, line.packId, MAX_QUANTITY, lines);

/** "Tray (30)", as the app and the receipt name a pack. */
export const packText = (pack: Pick<StorefrontPack, 'name' | 'size'>): string => `${pack.name} (${pack.size})`;

/** A line's price each: the pack's price, or the piece price. */
export const linePrice = (product: Pick<Product, 'price' | 'packs'>, line: CartLine): number => packOf(product, line.packId)?.price ?? product.price;

/** A cart line as it was saved on the server; carts saved before packs have no packId (pieces). */
export interface SavedCartLine {
  productId: string;
  quantity: number | string;
  packId?: string | null;
}

export const fromSavedLines = (lines: SavedCartLine[]): CartLine[] =>
  lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity), ...(l.packId ? { packId: l.packId } : {}) }));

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
  const toById = new Map(to.map((p) => [p.id, p]));
  return lines.map((line) => {
    const name = line.name ?? fromById.get(line.productId)?.name;
    if (toIds.has(line.productId)) return { ...line, name: name ?? line.name };
    const id = name ? toByName.get(normalise(name)) : undefined;
    if (!id) return name ? { ...line, name } : line;
    if (!line.packId) return { productId: id, quantity: line.quantity, name };
    // A pack is per branch too: the same pack name there, or the line waits (kept, not sold here).
    const packName = line.packName ?? packOf(fromById.get(line.productId), line.packId)?.name;
    const there = packName ? toById.get(id)?.packs?.find((k) => normalise(k.name) === normalise(packName)) : undefined;
    return there ? { productId: id, quantity: line.quantity, name, packId: there.id, packName: there.name } : { ...line, name, packName };
  });
}

/** Lines this branch can sell now, and lines it can't (no such product, or sold out). */
export function splitCart(lines: CartLine[], products: Product[]): { ready: { line: CartLine; product: Product }[]; missing: CartLine[] } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const ready: { line: CartLine; product: Product }[] = [];
  const missing: CartLine[] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    // A pack line needs its pack still sold, and in stock.
    const pack = packOf(product, line.packId);
    const packOk = !line.packId || (!!pack && pack.inStock !== false);
    if (product && product.inStock && packOk) ready.push({ line, product });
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
