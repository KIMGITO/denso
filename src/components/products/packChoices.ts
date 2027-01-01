// The till's "Piece or pack?" choices (20261231090). Pieces always sell; a pack is greyed when the
// shelf, less what the cart already takes, cannot fill one whole pack.
import { linePieces, packLabel, type Pack } from '../../../supabase/functions/shared/packs';
import { formatMoney } from '../../utils/money';
import { sellLimit } from '../../utils/sellable';
import { findUnit, unitLabel } from '../../utils/units';
import type { ChoiceOption } from '../shared/Choice';
import type { CartItem, Product } from '../../types';

/** Pieces of a product the cart already takes, over all its lines (a tray and loose pieces). */
export const piecesInCart = (cart: Pick<CartItem, 'product' | 'quantity' | 'pack'>[], productId: string): number =>
  cart.filter((i) => i.product.id === productId).reduce((n, i) => n + linePieces(i.quantity, i.pack?.size), 0);

export function packChoices(
  product: Pick<Product, 'price' | 'stock' | 'madeToOrder'> & { unit?: string; packs?: Pack[] },
  inCart: number,
): ChoiceOption<string>[] {
  const left = sellLimit(product) - inCart;
  // A product counted in litres or kilos sells "1 L"; one counted in pieces sells a "Piece".
  const single = !product.unit || findUnit(product.unit)?.key === 'piece' ? 'Piece' : `1 ${unitLabel(product.unit)}`;
  return [
    { id: 'piece', label: single, hint: formatMoney(product.price), disabled: left < 1 },
    ...(product.packs ?? []).map((p) => ({ id: p.id, label: packLabel(p), hint: formatMoney(p.price), disabled: left < p.size })),
  ];
}
