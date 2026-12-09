// Website > Home page: which of this shop's products goes in which picture spot of a section's
// look (for example the big one and the four small ones). Each spot is one product and, if the
// owner wants, another of the shop's photos in place of that product's own. A spot left on
// "Website chooses" is filled from the section's usual products. Only this business's products
// are offered. Saved as the section's `picks` (engine/layout.ts, database check 20261231020).
import { useMemo } from 'react';
import { X } from 'lucide-react';
import SearchableDropdown from '../SearchableDropdown';
import { useInventoryStore } from '../../stores/inventoryStore';
import { MAX_PICKS, normalisePicks, type SpotPick } from '../../../website/src/engine/layout';
import { shopPictures } from '../../../website/src/shopPictures';

const AUTO = '';
const OWN_PHOTO = 'own';
/** Most products offered in a list (the shop's own, in name order). */
const MAX_PRODUCTS = 2000;

export default function SpotPicks({ label, spots, picks, onChange }: {
  /** Section name, for screen readers. */
  label: string;
  /** One name per spot: "Big picture", "Small 1", or a category's name. */
  spots: readonly string[];
  picks: readonly (SpotPick | null)[] | undefined;
  onChange: (next: (SpotPick | null)[]) => void;
}) {
  const products = useInventoryStore((s) => s.products);
  const items = useMemo(
    () => [{ id: AUTO, label: 'Website chooses' }, ...[...products].slice(0, MAX_PRODUCTS).sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, label: p.name, sublabel: p.category }))],
    [products],
  );
  const photoItems = useMemo(
    () => [{ id: OWN_PHOTO, label: "This product's own photo" }, ...shopPictures(products, MAX_PRODUCTS).map((p) => ({ id: p.src, label: `Photo of ${p.label}` }))],
    [products],
  );
  const current = normalisePicks(picks);
  const set = (index: number, pick: SpotPick | null) => {
    const next = Array.from({ length: Math.min(MAX_PICKS, Math.max(spots.length, current.length)) }, (_, i) => current[i] ?? null);
    next[index] = pick;
    onChange(next);
  };

  if (products.length === 0) return <p className="text-xs text-app-text-muted">Add products in Stock to choose which one goes in each picture spot.</p>;

  return (
    <fieldset className="space-y-2 rounded-lg border border-app-border p-2.5">
      <legend className="px-1 text-xs font-semibold text-app-text">{label}: choose the pictures</legend>
      <ul className="grid gap-2 sm:grid-cols-2">
        {spots.slice(0, MAX_PICKS).map((name, index) => {
          const pick = current[index] ?? null;
          const product = pick ? products.find((p) => p.id === pick.product) : undefined;
          const shown = pick?.image ?? product?.image ?? null;
          return (
            <li key={`${name}-${index}`} className="flex items-start gap-2 rounded-lg bg-app-bg p-2">
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border border-app-border bg-app-card text-[0.65rem] text-app-text-muted">
                {shown ? <img src={shown} alt="" className="size-full object-contain" /> : 'Auto'}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-medium capitalize text-app-text">{name}</p>
                <SearchableDropdown
                  items={items}
                  selectedValue={pick?.product ?? AUTO}
                  onChange={(id) => set(index, id === AUTO ? null : { product: id })}
                  placeholder="Website chooses"
                  searchPlaceholder="Find a product"
                />
                {pick && (
                  <div className="flex items-center gap-1.5">
                    <div className="min-w-0 flex-1">
                      <SearchableDropdown
                        items={photoItems}
                        selectedValue={pick.image ?? OWN_PHOTO}
                        onChange={(src) => set(index, { product: pick.product, ...(src === OWN_PHOTO ? {} : { image: src }) })}
                        placeholder="Photo"
                        searchPlaceholder="Find a photo"
                      />
                    </div>
                    <button type="button" aria-label={`Clear ${name}`} onClick={() => set(index, null)} className="grid size-9 shrink-0 place-items-center rounded-lg border border-app-border text-app-text hover:bg-app-card">
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
