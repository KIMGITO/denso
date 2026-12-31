// One cart line as a sale line, for every till path: paid sales (record_till_sale), offline sales
// (transaction_items insert) and credit sales (process_customer_transaction). A pack line sends the
// pack's id and price and the number of packs; the database fills the pack's name and size and takes
// quantity x size pieces off stock (20261231090). Money: line total = price x quantity x (1 - discount).
import type { CartItem } from "../types";
import { roundMoney } from "../utils/money";
import { toUuid } from "../utils/idUtils";

export interface SaleLinePayload {
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  discount_percentage: number;
  line_total: number;
  pack_id: string | null;
}

export function saleLinePayload(item: CartItem): SaleLinePayload {
  // The line's price: for a pack line product.price is the pack's price, already with VAT taken
  // out by cartForSale or set to a quoted price (cartStore addToCart, quoteCart).
  const unitPrice = item.product.price;
  return {
    product_id: toUuid(item.product.id),
    product_name: item.product.name,
    unit_price: unitPrice,
    quantity: item.quantity,
    discount_percentage: item.discountPercentage,
    line_total: roundMoney(unitPrice * (1 - item.discountPercentage / 100) * item.quantity),
    pack_id: item.pack ? toUuid(item.pack.id) : null,
  };
}
