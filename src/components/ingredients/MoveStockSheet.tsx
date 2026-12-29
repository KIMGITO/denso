// Move stock between a product for sale and its kitchen copy (20261231082). "in": from the
// product into Ingredients; "out": back to the product. Value moves at the giver's cost, so the
// books' Stock doesn't change (the database posts any rounding cents).
import { useMemo, useState } from 'react';
import type { Product } from '../../types';
import { FormSheet, Field, primaryBtn } from '../shared/FormSheet';
import { NumberInput } from '../shared/Input';
import SearchableDropdown from '../SearchableDropdown';
import { moveFromIngredients, moveToIngredients } from '../../services/ingredients';
import { kitchenStockOf } from '../../utils/sellable';
import { toUserMessage } from '../../utils/userError';
import { QTY_DECIMALS, formatMoney, formatQty } from '../../utils/money';

interface Props {
  direction: 'in' | 'out';
  /** The product for sale (in), when it is already chosen. */
  product?: Product | null;
  /** The kitchen copy (out). */
  ingredient?: Product | null;
  products: Product[];
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function MoveStockSheet({ direction, product, ingredient, products, onClose, onDone }: Props) {
  const sellable = useMemo(
    () => products.filter((p) => p.soldToCustomers !== false && !p.madeToOrder),
    [products],
  );
  const [productId, setProductId] = useState(product?.id ?? (ingredient?.ingredientOf || ''));
  const [qty, setQty] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const chosen = products.find((p) => p.id === productId) ?? null;
  const kitchen = ingredient ?? (chosen ? kitchenStockOf(chosen.id, products) : undefined);
  const giver = direction === 'in' ? chosen : kitchen;
  const unit = chosen?.unit ?? kitchen?.unit ?? '';

  const save = async () => {
    if (!chosen && direction === 'in') { setErr('Choose the product to move from.'); return; }
    if (!qty || qty <= 0) { setErr('Type how much to move.'); return; }
    setBusy(true);
    setErr(null);
    try {
      if (direction === 'in') {
        await moveToIngredients(chosen!.id, qty);
        onDone(`${formatQty(qty)} ${unit} of ${chosen!.name} moved to ingredients.`);
      } else {
        await moveFromIngredients(kitchen!.id, qty);
        onDone(`${formatQty(qty)} ${unit} of ${kitchen!.name} moved back to the product.`);
      }
    } catch (e) {
      setErr(toUserMessage(e, 'Could not move the stock.'));
      setBusy(false);
    }
  };

  return (
    <FormSheet
      title={direction === 'in' ? 'Move to ingredients' : `Move ${kitchen?.name ?? ''} back`}
      subtitle={direction === 'in'
        ? 'Recipes use only what is moved here. The till sells the rest.'
        : 'Gives kitchen stock back to the product for sale.'}
      onClose={onClose}
      footer={<button className={primaryBtn} disabled={busy} onClick={() => void save()}>{busy ? 'Moving…' : 'Move'}</button>}
    >
      <div className="grid gap-3">
        {direction === 'in' && !product && (
          <Field label="Product for sale">
            <SearchableDropdown
              items={sellable.map((p) => ({ id: p.id, label: p.name, sublabel: `${formatQty(p.stock)} ${p.unit} in stock` }))}
              selectedValue={productId}
              onChange={setProductId}
              placeholder="Choose a product"
              searchPlaceholder="Search products..."
            />
          </Field>
        )}
        {giver && (
          <p className="text-sm text-app-text-muted">
            {direction === 'in' ? 'For sale' : 'In the kitchen'}: {formatQty(giver.stock)} {unit} at {formatMoney(giver.cost)} each
            {direction === 'in' && kitchen ? `   Kitchen now: ${formatQty(kitchen.stock)} ${unit}` : ''}
          </p>
        )}
        <Field label={`How much (${unit || 'unit'})`}>
          <NumberInput decimals={QTY_DECIMALS} min={0} max={giver?.stock} value={qty} onChange={setQty} autoFocus />
        </Field>
      </div>
      {err && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{err}</p>}
    </FormSheet>
  );
}
