// Website product options (20261231089): a button per option of a group, and the "Choose size"
// sheet a group's card opens so nobody adds the wrong size from a list.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X } from 'lucide-react';
import { Product } from '../api';
import { capLine, isLine, MAX_QUANTITY, packOf, packText } from '../cartRules';
import { optionLabel, ShopItem } from '../productGroups';
import { useCart, useStorefront } from '../store';
import { formatPrice, perUnit, primaryButton, ProductImage } from '../ui';
import { PriceLine, useAddToCart } from './ProductCard';
import { StockAlertButton } from './StockAlertButton';

/** One button per option. Sold-out options are greyed but can still be picked (to ask for an alert). */
export function OptionButtons({ options, selectedId, onPick }: { options: Product[]; selectedId: string; onPick: (product: Product) => void }) {
  return (
    <div role="radiogroup" aria-label="Options" className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.id === selectedId;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onPick(option)}
            className={`min-h-10 rounded-full border px-4 text-sm font-medium transition ${
              selected ? 'border-ember bg-ember text-[var(--color-on-ember)]' : 'border-line bg-white hover:border-ember'
            } ${option.inStock ? '' : 'opacity-55'}`}
          >
            {optionLabel(option)}
            {!option.inStock && <span className={selected ? '' : 'text-muted'}>, sold out</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Piece or pack (20261231093): one button per way the product is sold, each with its price.
 * A pack with too few pieces left is greyed and can't be picked.
 */
export function PackButtons({ product, packId, onPick, currency }: { product: Product; packId: string | null; onPick: (packId: string | null) => void; currency: string }) {
  if (!product.packs?.length) return null;
  const choices = [
    { id: null as string | null, label: `Single ${perUnit(product.unit)}`, price: product.price, open: product.inStock },
    ...product.packs.map((k) => ({ id: k.id as string | null, label: packText(k), price: k.price, open: product.inStock && k.inStock !== false })),
  ];
  return (
    <div role="radiogroup" aria-label="Sold as" className="flex flex-wrap gap-2">
      {choices.map((c) => {
        const selected = c.id === packId;
        return (
          <button
            key={c.id ?? 'piece'}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!c.open}
            onClick={() => onPick(c.id)}
            className={`flex min-h-12 flex-col items-start justify-center rounded-2xl border px-4 py-1.5 text-left text-sm leading-tight transition disabled:cursor-not-allowed disabled:opacity-45 ${
              selected ? 'border-ember bg-ember text-[var(--color-on-ember)]' : 'border-line bg-white hover:border-ember'
            }`}
          >
            <span className="font-medium">{c.label}</span>
            <span className={selected ? '' : 'text-muted'}>{c.open ? formatPrice(currency, c.price) : 'Sold out'}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The sheet a group's card opens: pick the option and amount, then add. */
export function ChooseOptionSheet({ item, onClose }: { item: ShopItem; onClose: () => void }) {
  const { business } = useStorefront();
  const [picked, setPicked] = useState<Product>(item.options.find((o) => o.id === item.id) ?? item.options[0]);
  const [quantity, setQuantity] = useState(1);
  /** The pack picked (a tray of 30), or null for single pieces. */
  const [packId, setPackId] = useState<string | null>(null);
  const pack = packOf(picked, packId);
  const lines = useCart((s) => s.lines);
  const inCart = lines.find((l) => isLine(l, picked.id, pack?.id ?? null))?.quantity ?? 0;
  const addToCart = useAddToCart();
  const roomLeft = Math.max(0, capLine(picked, pack?.id ?? null, MAX_QUANTITY, lines) - inCart);
  const shown = Math.max(1, Math.min(quantity, roomLeft));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const add = () => {
    if (roomLeft <= 0) return;
    addToCart(picked, shown, pack?.id ?? null);
    onClose();
  };

  // On the page body, so no card or carousel around it can clip or move it.
  return createPortal(
    <div className="signin-sheet fixed inset-0 z-[80] flex items-end justify-center lg:items-center" role="presentation">
      <button type="button" aria-label="Close" onClick={onClose} className="signin-sheet-backdrop absolute inset-0 bg-black/45" />
      <div role="dialog" aria-modal="true" aria-labelledby="choose-option-title" className="signin-sheet-panel relative w-full max-w-md rounded-t-3xl bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-6 shadow-2xl lg:rounded-3xl">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid size-11 place-items-center rounded-full text-muted hover:bg-sand"><X size={20} /></button>
        <div className="flex gap-4 pr-10">
          <span className="size-20 shrink-0 overflow-hidden rounded-lg bg-shell"><ProductImage product={picked} width={160} fit="cover" /></span>
          <div className="min-w-0">
            <h2 id="choose-option-title" className="text-xl font-semibold first-letter:uppercase">{item.name}</h2>
            <PriceLine product={pack ? { price: pack.price, wasPrice: null } : picked} currency={business.currency} />
            <p className="text-sm text-muted">per {pack ? packText(pack) : perUnit(picked.unit)}</p>
          </div>
        </div>
        {item.options.length > 1 && (
          <div className="mt-5"><OptionButtons options={item.options} selectedId={picked.id} onPick={(o) => { setPicked(o); setPackId(null); setQuantity(1); }} /></div>
        )}
        {!!picked.packs?.length && (
          <div className="mt-4"><PackButtons product={picked} packId={pack?.id ?? null} currency={business.currency} onPick={(id) => { setPackId(id); setQuantity(1); }} /></div>
        )}
        {picked.inStock ? (
          <div className="mt-5 flex items-center gap-3">
            <div className="flex h-12 items-center rounded-full border border-line" role="group" aria-label="Amount">
              <button type="button" aria-label="Less" disabled={shown <= 1} onClick={() => setQuantity(shown - 1)} className="grid size-12 place-items-center disabled:opacity-40"><Minus size={17} aria-hidden /></button>
              <span className="min-w-8 text-center font-semibold" aria-live="polite">{shown}</span>
              <button type="button" aria-label="More" disabled={shown + 1 > roomLeft} onClick={() => setQuantity(shown + 1)} className="grid size-12 place-items-center disabled:opacity-40"><Plus size={17} aria-hidden /></button>
            </div>
            <button type="button" onClick={add} disabled={roomLeft <= 0} className={`${primaryButton} min-h-12 flex-1`}>
              {roomLeft <= 0 ? 'All we have is in your cart' : 'Add to cart'}
            </button>
          </div>
        ) : (
          <div className="mt-5 rounded-xl bg-sand p-4">
            <p className="font-semibold">Sold out</p>
            <StockAlertButton product={picked} />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** "Choose size" on a group's card or list row: opens the sheet. */
export function ChooseSizeButton({ item, className = '' }: { item: ShopItem; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={item.options.length > 1 ? `Choose size of ${item.name}` : `Choose how to buy ${item.name}`}
        className={`rounded-[var(--btn-radius,999px)] border border-ember bg-transparent text-sm font-semibold text-ember transition hover:bg-ember hover:text-[var(--color-on-ember)] ${className}`}
      >
        {item.options.length > 1 ? 'Choose size' : 'Choose'}
      </button>
      {open && <ChooseOptionSheet item={item} onClose={() => setOpen(false)} />}
    </>
  );
}
