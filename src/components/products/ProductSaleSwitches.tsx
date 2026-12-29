// How a product is sold (20261231078): sold as it is, kept only as an ingredient, or a dish
// made to order. Any product, sold or not, can be an ingredient in a recipe.
import { Switch } from '../shared/Switch';

interface Props {
  soldToCustomers: boolean;
  madeToOrder: boolean;
  /** Stock now: a counted product with stock can't become made to order (the database refuses). */
  stock: number;
  unit?: string;
  onChange: (next: { soldToCustomers: boolean; madeToOrder: boolean }) => void;
}

export function ProductSaleSwitches({ soldToCustomers, madeToOrder, stock, unit, onChange }: Props) {
  const blockMto = !madeToOrder && stock > 0;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-app-border p-3">
      <Switch
        checked={soldToCustomers}
        onChange={(on) => onChange({ soldToCustomers: on, madeToOrder: on ? madeToOrder : false })}
        label="Sold to customers"
        description={soldToCustomers
          ? 'Shows on the till and, if chosen, the website.'
          : 'Ingredient only (raw rice, flour). Hidden from the till and website, still in stock and recipes.'}
      />
      {soldToCustomers && (
        <Switch
          checked={madeToOrder}
          disabled={blockMto}
          onChange={(on) => onChange({ soldToCustomers, madeToOrder: on })}
          label="Made to order"
          description={blockMto
            ? `Count its stock to 0 first (${stock} ${unit ?? ''} now), then switch this on.`
            : 'A dish (plate of pilau). Not counted: each sale takes its recipe off the ingredients.'}
        />
      )}
    </div>
  );
}
