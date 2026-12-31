// Tapping a product that has packs asks "Piece or pack?" (20261231090). One tap adds one and closes.
import { FormSheet } from '../shared/FormSheet';
import { ChoiceGrid } from '../shared/Choice';
import { titleCase } from '../../utils/stringUtils';
import { packChoices } from './packChoices';
import type { Pack } from '../../../supabase/functions/shared/packs';
import type { Product } from '../../types';

export default function PackPicker({ product, inCart, onPick, onClose }: {
  product: Product;
  /** Pieces of this product the cart already takes. */
  inCart: number;
  onPick: (pack: Pack | null) => void;
  onClose: () => void;
}) {
  const choices = packChoices(product, inCart);
  return (
    <FormSheet title={titleCase(product.name)} subtitle="Sell a piece or a pack" onClose={onClose}>
      <ChoiceGrid
        options={choices}
        value=""
        columns="grid-cols-2"
        ariaLabel="Piece or pack"
        onChange={(id) => {
          onPick(id === 'piece' ? null : product.packs?.find((p) => p.id === id) ?? null);
          onClose();
        }}
      />
    </FormSheet>
  );
}
