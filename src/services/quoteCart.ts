// "Sell in POS" from a quote: the quote's lines as till cart lines (review fix, 20261231090).
// A pack line stays a pack line at its quoted price; every line of a product shares the shelf in
// pieces; a line whose product or pack is gone is skipped and named.
import { linePieces } from '../../supabase/functions/shared/packs';
import { displayName } from '../utils/stringUtils';
import { isSoldAtTill, sellLimit } from '../utils/sellable';
import type { CartItem, Product } from '../types';
import type { DraftLine } from './salesDocs';

type QuoteLine = Pick<DraftLine, 'productId' | 'name' | 'quantity' | 'unitPrice' | 'discountPct' | 'packId'>;

type Built = { items: CartItem[]; skipped: string[]; used: Map<string, number> };

/** One quote line onto the cart being built: skipped when its product or pack is gone, cut to the stock left. */
function addLine(acc: Built, line: QuoteLine, products: Product[]): Built {
  const product = line.productId ? products.find((p) => p.id === line.productId) : undefined;
  const pack = line.packId ? product?.packs?.find((k) => k.id === line.packId) ?? null : null;
  const skip = (why: string): Built => ({ ...acc, skipped: [...acc.skipped, why] });
  if (!product || !isSoldAtTill(product) || (line.packId && !pack)) return skip(displayName(line.name));
  const taken = acc.used.get(product.id) ?? 0;
  const left = sellLimit(product) - taken;
  const quantity = Math.max(0, Math.min(line.quantity, pack ? Math.floor(left / pack.size) : left));
  if (quantity <= 0) return skip(displayName(line.name));
  const cut = quantity < line.quantity ? [`${displayName(line.name)} (only ${quantity} fit the stock)`] : [];
  // The quoted price is honoured even if the shelf or pack price has changed since.
  const item: CartItem = { product: { ...product, price: line.unitPrice, priceIncludesVat: false }, quantity, discountPercentage: line.discountPct || 0, pack };
  return {
    items: [...acc.items, item],
    skipped: [...acc.skipped, ...cut],
    used: new Map(acc.used).set(product.id, taken + linePieces(quantity, pack?.size)),
  };
}

export function quoteToCartItems(lines: QuoteLine[], products: Product[]): { items: CartItem[]; skipped: string[] } {
  const { items, skipped } = lines.reduce<Built>((acc, line) => addLine(acc, line, products), { items: [], skipped: [], used: new Map() });
  return { items, skipped };
}
