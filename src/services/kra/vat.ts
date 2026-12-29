// src/services/kra/vat.ts
// VAT per product (20261231058_product_vat_type.sql). Each product has a KRA eTIMS tax type and the
// cart works VAT out line by line, never on the whole receipt. The server's fn_vat_rate holds the same
// rates. VAT is charged at all only while KRA eTIMS is connected (useVatPercent / vat_allowed).
import { roundMoney } from '../../utils/money';

export type VatType = 'B' | 'E' | 'C' | 'A';

export const DEFAULT_VAT_TYPE: VatType = 'B';

const STANDARD_RATE = 16;
const REDUCED_RATE = 8;
const PERCENT = 100;

export const VAT_TYPES: { type: VatType; label: string; rate: number; hint: string }[] = [
  { type: 'B', label: 'VAT 16%', rate: STANDARD_RATE, hint: 'Most goods: sodas, snacks, toiletries, electronics.' },
  { type: 'C', label: 'Zero-rated', rate: 0, hint: 'No VAT charged, for goods the law zero-rates (check the current Finance Act).' },
  { type: 'A', label: 'Exempt', rate: 0, hint: 'Outside VAT, such as unprocessed farm produce.' },
  { type: 'E', label: 'VAT 8%', rate: REDUCED_RATE, hint: 'Goods taxed at the reduced 8% rate, such as fuel.' },
];

export function vatRateOf(type: VatType | null | undefined): number {
  return VAT_TYPES.find((v) => v.type === (type ?? DEFAULT_VAT_TYPE))?.rate ?? STANDARD_RATE;
}

export function isVatType(v: unknown): v is VatType {
  return VAT_TYPES.some((t) => t.type === v);
}

/** A price that includes VAT, as the price before VAT. */
export function priceBeforeVat(shelfPrice: number, type: VatType): number {
  return roundMoney(shelfPrice / (1 + vatRateOf(type) / PERCENT));
}

/** What the customer pays for one, VAT included. */
export function priceWithVat(price: number, type: VatType): number {
  return roundMoney(price * (1 + vatRateOf(type) / PERCENT));
}

/**
 * A cart line priced for the sale (20261231080_price_includes_vat.sql). A product keeps the price
 * the owner typed. When that price already includes VAT and VAT is on for this sale, the line is
 * sold at the price before VAT and remembers the shelf price (`shelfPrice`), so the VAT on the
 * line is shelf price minus price before VAT and the customer pays exactly the shelf price.
 * With VAT off (no KRA eTIMS, or No VAT on the till) the customer pays the price as typed.
 */
export function priceForSale<T extends { product: { price: number; vatType?: VatType | null; priceIncludesVat?: boolean } }>(
  item: T,
  vatOn: boolean,
): T & { shelfPrice?: number } {
  const p = item.product;
  if (!vatOn || !p.priceIncludesVat || vatRateOf(p.vatType) <= 0) return item;
  return { ...item, product: { ...p, price: priceBeforeVat(p.price, p.vatType ?? DEFAULT_VAT_TYPE), priceIncludesVat: false }, shelfPrice: p.price };
}

/** Every line of a cart priced for the sale (see priceForSale). */
export function cartForSale<T extends { product: { price: number; vatType?: VatType | null; priceIncludesVat?: boolean } }>(
  cart: T[],
  vatOn: boolean,
): (T & { shelfPrice?: number })[] {
  return cart.map((i) => priceForSale(i, vatOn));
}

/**
 * VAT on a cart: each line's amount after its own discount, at its product's rate, scaled by the
 * share of the cart left after cart-wide discounts (discount, points, promo code).
 * `subtotal` is the cart after every discount, before VAT and delivery.
 * A line with `shelfPrice` (a price that includes VAT) carries shelf price minus price before VAT,
 * so subtotal + VAT comes back to the shelf price to the cent.
 */
export function cartVat(
  lines: { price: number; quantity: number; discountPercentage: number; vatType?: VatType | null; shelfPrice?: number }[],
  subtotal: number,
): number {
  const nets = lines.map((l) => {
    const share = l.quantity * (1 - l.discountPercentage / PERCENT);
    const net = l.price * share;
    const vat = l.shelfPrice !== undefined ? roundMoney(l.shelfPrice * share) - roundMoney(net) : (net * vatRateOf(l.vatType)) / PERCENT;
    return { net, vat };
  });
  const base = nets.reduce((s, l) => s + l.net, 0);
  if (base <= 0 || subtotal <= 0) return 0;
  const scale = subtotal / base;
  return roundMoney(nets.reduce((s, l) => s + l.vat * scale, 0));
}

/** The cart lines cartVat reads. */
export function vatLines(cart: { product: { price: number; vatType?: VatType | null }; quantity: number; discountPercentage: number; shelfPrice?: number }[]) {
  return cart.map((i) => ({ price: i.product.price, quantity: i.quantity, discountPercentage: i.discountPercentage, vatType: i.product.vatType, shelfPrice: i.shelfPrice }));
}
