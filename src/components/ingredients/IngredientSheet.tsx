// Add or edit an ingredient (20261231082): only what a recipe and restocking need. No price,
// picture, category, VAT or website: an ingredient is never sold. A kitchen copy of a product for
// sale keeps the product's name and unit (the database copies them).
import { useEffect, useState } from 'react';
import type { Product } from '../../types';
import { FormSheet, Field, primaryBtn } from '../shared/FormSheet';
import { NumberInput, TextInput } from '../shared/Input';
import UnitInput from '../shared/UnitInput';
import SearchableDropdown from '../SearchableDropdown';
import { ProductRepository } from '../../services/repositories';
import { listSuppliers, type Supplier } from '../../services/operations';
import { toUserMessage } from '../../utils/userError';
import { QTY_DECIMALS, roundMoney, roundQty } from '../../utils/money';
import { ingredientEdit } from '../../utils/sellable';

interface Props {
  ingredient?: Product | null;
  /** The product for sale a kitchen copy comes from, shown instead of name and unit boxes. */
  from?: Product | null;
  businessId: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export default function IngredientSheet({ ingredient, from, businessId, onClose, onSaved }: Props) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  useEffect(() => {
    if (!businessId) return;
    let live = true;
    // Someone without the suppliers list (kitchen staff) just gets no choices.
    listSuppliers(businessId).then((l) => { if (live) setSuppliers(l); }).catch(() => {});
    return () => { live = false; };
  }, [businessId]);
  const editing = !!ingredient;
  const linked = !!ingredient?.ingredientOf;
  const [name, setName] = useState(ingredient?.name ?? '');
  const [unit, setUnit] = useState(ingredient?.unit ?? 'kg');
  const [cost, setCost] = useState<number | null>(ingredient ? ingredient.cost : null);
  const [minStock, setMinStock] = useState<number | null>(ingredient ? ingredient.minStock : null);
  const [reorderQty, setReorderQty] = useState<number | null>(ingredient?.reorderQty ?? null);
  const [supplierId, setSupplierId] = useState(ingredient?.preferredSupplierId ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (!linked && !name.trim()) { setErr('Name the ingredient.'); return; }
    if (!linked && !unit.trim()) { setErr('Choose a unit.'); return; }
    setBusy(true);
    setErr(null);
    const common = {
      cost: roundMoney(cost ?? 0),
      minStock: roundQty(minStock ?? 0),
      reorderQty: reorderQty && reorderQty > 0 ? roundQty(reorderQty) : null,
      preferredSupplierId: supplierId || null,
    };
    try {
      if (editing) {
        await ProductRepository.update(ingredient!.id, ingredientEdit(ingredient!, { ...common, name: name.trim(), unit: unit.trim() }));
        onSaved(`${ingredient!.name} saved.`);
      } else {
        await ProductRepository.add({
          name: name.trim(), unit: unit.trim(), category: 'Ingredients', price: 0, image: '', sku: '',
          // Always 0: stock comes in by Restock, which records what it cost (owner 2026-12-31).
          stock: 0,
          soldToCustomers: false, madeToOrder: false,
          ...common,
        });
        onSaved(`${name.trim()} added to ingredients.`);
      }
    } catch (e) {
      setErr(toUserMessage(e, 'Could not save the ingredient.'));
      setBusy(false);
    }
  };

  const shownUnit = linked ? ingredient!.unit : unit;
  const hasStock = editing && ingredient!.stock > 0;
  return (
    <FormSheet
      title={editing ? `Edit ${ingredient!.name}` : 'Add ingredient'}
      subtitle={linked ? `Kitchen stock of ${from?.name ?? ingredient!.name}. Name and unit follow the product.` : 'Kept for recipes. Never sold at the till or online.'}
      onClose={onClose}
      footer={<button className={primaryBtn} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!linked && (
          <>
            <Field label="Name">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Rice" autoFocus={!editing} />
            </Field>
            <Field label="Unit" hint={hasStock ? 'Can change when its stock is 0' : undefined}>
              <UnitInput value={unit} onChange={setUnit} disabled={hasStock} />
            </Field>
          </>
        )}
        <Field label={`Cost per ${shownUnit || 'unit'} (KSh)`} hint={hasStock ? 'Set by restocking while it has stock' : undefined}>
          <NumberInput value={cost} onChange={setCost} min={0} disabled={hasStock} />
        </Field>
        {!editing && (
          <div className="flex flex-col gap-1 rounded-lg border border-app-border bg-app-bg px-3 py-2">
            <span className="text-[10px] font-bold text-app-text-muted">Stock</span>
            <span className="text-xs text-app-text">Starts at 0. After saving, Adjust stock, then Restock.</span>
          </div>
        )}
        <Field label={`Low-stock level (${shownUnit || 'unit'})`} hint="Warn me at or below this">
          <NumberInput decimals={QTY_DECIMALS} min={0} value={minStock} onChange={setMinStock} />
        </Field>
        <Field label={`Reorder amount (${shownUnit || 'unit'})`} hint="Empty orders up to twice the level">
          <NumberInput decimals={QTY_DECIMALS} min={0} value={reorderQty} onChange={setReorderQty} />
        </Field>
        <Field label="Main supplier">
          <SearchableDropdown
            items={[{ id: '', label: 'None' }, ...suppliers.map((s) => ({ id: s.id, label: s.company || s.name, sublabel: s.company ? s.name : undefined }))]}
            selectedValue={supplierId}
            onChange={setSupplierId}
            placeholder="Choose a supplier"
            searchPlaceholder="Search suppliers..."
          />
        </Field>
      </div>
      {err && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{err}</p>}
    </FormSheet>
  );
}
