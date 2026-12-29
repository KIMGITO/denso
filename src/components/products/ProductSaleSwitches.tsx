// How a product for sale is sold (20261231078): counted, or a dish made to order. Ingredients
// (not sold to customers) are added on the Ingredients screen (20261231082), so this form no
// longer offers "Sold to customers".
import { Switch } from '../shared/Switch';

interface Props {
  soldToCustomers: boolean;
  madeToOrder: boolean;
  /** Stock now: a counted product with stock can't become made to order (the database refuses). */
  stock: number;
  unit?: string;
  onChange: (next: { soldToCustomers: boolean; madeToOrder: boolean }) => void;
}

export function ProductSaleSwitches({ madeToOrder, stock, unit, onChange }: Props) {
  const blockMto = !madeToOrder && stock > 0;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-app-border p-3">
      <Switch
        checked={madeToOrder}
        disabled={blockMto}
        onChange={(on) => onChange({ soldToCustomers: true, madeToOrder: on })}
        label="Made to order"
        description={blockMto
          ? `Count its stock to 0 first (${stock} ${unit ?? ''} now), then switch this on.`
          : 'A dish (plate of pilau). Not counted: each sale takes its recipe off the ingredients.'}
      />
    </div>
  );
}
