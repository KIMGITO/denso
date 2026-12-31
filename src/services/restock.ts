// Restock from supplier (20261229001): stock that was bought always goes in with who supplied it,
// what one unit cost and how it was paid (or that it is owed). The database records it as a
// purchase, goods received, a supplier bill and, when paid, the payment, so the books' Stock, the
// supplier debt and the Payments balance all move with the count.
import { getSupabase } from './supabaseClient';
import { echoChange } from './realtimeHub';
import { ProductRepository } from './repositories';
import { toUuid } from '../utils/idUtils';
import { roundMoney } from '../utils/money';
import type { MoneyMethod } from '../types';

export interface RestockInput {
  productId: string;
  quantity: number;
  unitCost: number;
  /** A saved supplier, or null with supplierName for someone without a record. */
  supplierId: string | null;
  supplierName: string;
  /** null = not paid yet (owed to the supplier). */
  paidMethod: MoneyMethod | null;
  reference?: string;
  note?: string;
  /** Make this the product's cost price. */
  updateCost?: boolean;
}

export interface RestockResult {
  purchaseId: string;
  receipt: string;
  billId: string;
  bill: string;
  paymentId: string | null;
  total: number;
  owed: boolean;
}

export async function restockFromSupplier(r: RestockInput): Promise<RestockResult> {
  const { data, error } = await getSupabase().rpc('restock_from_supplier', {
    p_product_id: toUuid(r.productId),
    p_quantity: r.quantity,
    p_unit_cost: roundMoney(r.unitCost),
    p_supplier_id: r.supplierId ? toUuid(r.supplierId) : null,
    p_supplier_name: r.supplierName.trim(),
    p_paid_method: r.paidMethod,
    p_reference: r.reference?.trim() || null,
    p_note: r.note?.trim() || null,
    p_update_cost: r.updateCost ?? true,
  });
  if (error) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('network-action-failed'));
    throw error;
  }
  // Show the new count, the history line and the money balance now, not when the live changes
  // arrive (or never, if the connection dropped).
  await ProductRepository.refreshRows([r.productId]);
  echoChange('inventory_adjustments');
  echoChange('money_assets');
  return data as RestockResult;
}
