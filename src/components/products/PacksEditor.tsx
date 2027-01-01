// Packs on a product (20261231090): the other ways it is sold, e.g. Tray of 30 eggs at KSh 450.00.
// Stock stays counted in the product's own unit (the piece); each pack has its own price and may
// have its own barcode, which can be changed or cleared later. Saved straight to product_packs; the database refuses bad sizes, a name
// used twice and a barcode another product or pack already has.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import { packCostsMore, type Pack } from '../../../supabase/functions/shared/packs';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { findUnit, unitKind, unitLabel } from '../../utils/units';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { NumberInput, TextInput } from '../shared/Input';

/** The smaller unit to count in so a part of one unit is a whole pack: a Quarter litre is 250 ml.
 *  Quantities keep 1 decimal (number rules), so packs are 2 or more whole units, never 0.25 L. */
export function smallerUnit(unit: string | null | undefined): { unit: string; per: number } | null {
  const key = findUnit(unit)?.key;
  return key === 'L' ? { unit: 'ml', per: 1000 } : key === 'kg' ? { unit: 'g', per: 1000 } : null;
}

/** Packs need stock counted in single pieces, or by weight or volume. A product counted in trays,
 *  boxes or dozens is switched to pieces first, so stock, cost and price scale together. */
export function packsAllowed(unit: string | null | undefined): boolean {
  const kind = unitKind(unit);
  return findUnit(unit)?.key === 'piece' || kind === 'mass' || kind === 'volume';
}

interface Draft { name: string; size: number | null; price: number | null; barcode: string }
const EMPTY: Draft = { name: '', size: null, price: null, barcode: '' };

export default function PacksEditor({ productId, unit, piecePrice, onChange }: {
  productId: string;
  unit: string;
  piecePrice: number;
  /** Called with the live packs after every change, so the screen can show them. */
  onChange?: (packs: Pack[]) => void;
}) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  // A typed price, saved when its box is left (like the website "was" price).
  const priceDraft = useRef<Record<string, number | null>>({});
  // The screen's callback, read when packs load, so a new function each render doesn't reload them.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const piece = unitLabel(unit) || 'piece';
  // Only while it has no packs: the unit can't change once it has some.
  const smaller = packs.length === 0 ? smallerUnit(unit) : null;

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from('product_packs')
      .select('id, name, size, price, barcode').eq('product_id', productId).is('deleted_at', null).order('size');
    if (error) return; // an older database without packs: nothing to show
    const list = (data ?? []).map((p) => ({ id: p.id, name: p.name, size: Number(p.size), price: Number(p.price), barcode: p.barcode }));
    setPacks(list);
    onChangeRef.current?.(list);
  }, [productId]);
  useEffect(() => { void load(); }, [load]);

  const fail = (err: unknown) => showToast('Packs', toUserMessage(err, 'Could not save the pack.'), undefined, 'error');

  const add = async () => {
    if (!draft.name.trim() || !draft.size || !draft.price) return;
    setBusy(true);
    const { error } = await getSupabase().from('product_packs').insert({
      product_id: productId, name: draft.name.trim(), size: draft.size, price: draft.price, barcode: draft.barcode.trim() || null,
    } as never);
    setBusy(false);
    if (error) return fail(error);
    setDraft(EMPTY);
    void load();
  };

  const update = async (pack: Pack, patch: Partial<Pick<Pack, 'name' | 'price' | 'barcode'>>) => {
    const { error } = await getSupabase().from('product_packs').update(patch as never).eq('id', pack.id);
    if (error) fail(error);
    void load();
  };

  const remove = async (pack: Pack) => {
    const { error } = await getSupabase().from('product_packs').update({ deleted_at: new Date().toISOString() } as never).eq('id', pack.id);
    if (error) return fail(error);
    void load();
  };

  if (!packsAllowed(unit)) {
    return (
      <div className="rounded-xl border border-app-border p-3 text-sm text-app-text-muted">
        <p className="flex items-center gap-2 font-semibold text-app-text"><Package size={15} /> Packs</p>
        <p className="mt-1">
          To sell this in packs and pieces, first change its unit to piece above (1 {unitLabel(unit)} = how many pieces).
          Stock, cost and price change with it.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-app-border p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-app-text"><Package size={15} /> Packs</p>
      <p className="mt-0.5 text-xs text-app-text-muted">Stock is counted in {piece}. A single {piece} sells at {formatCurrency(piecePrice)}.</p>
      {smaller && (
        <p className="mt-1 text-xs text-app-text-muted">
          To sell a half or a quarter {piece}, change the unit above to {smaller.unit} first (1 {piece} = {smaller.per.toLocaleString('en-KE')} {smaller.unit};
          stock, cost and price change with it). Then add packs of {smaller.per.toLocaleString('en-KE')}, {smaller.per / 2} and {smaller.per / 4} {smaller.unit}.
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {packs.map((pack) => (
          <li key={`${pack.id}:${pack.barcode ?? ''}`} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 text-sm">
            <TextInput defaultValue={pack.name} maxLength={30} size="sm" aria-label="Pack name"
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v && v !== pack.name) void update(pack, { name: v }); }} />
            <span className="whitespace-nowrap text-xs text-app-text-muted">{pack.size} {piece}</span>
            <NumberInput value={pack.price} min={0} size="sm" className="w-28" aria-label={`Price of ${pack.name}`}
              onChange={(v) => { priceDraft.current[pack.id] = v; }}
              onBlur={() => {
                if (!(pack.id in priceDraft.current)) return;
                const v = priceDraft.current[pack.id];
                delete priceDraft.current[pack.id];
                if (v && v !== pack.price) void update(pack, { price: v });
              }} />
            <button type="button" onClick={() => void remove(pack)} aria-label={`Remove ${pack.name}`} className="grid size-9 place-items-center rounded-lg text-app-text-muted hover:text-red-600">
              <Trash2 size={15} />
            </button>
            <TextInput defaultValue={pack.barcode ?? ''} maxLength={60} size="sm" placeholder="Barcode (optional)" aria-label={`Barcode of ${pack.name}`}
              className="col-span-4"
              onBlur={(e) => {
                const v = e.currentTarget.value.trim();
                if (v !== (pack.barcode ?? '')) void update(pack, { barcode: v || null });
              }} />
            {packCostsMore(pack, piecePrice) && (
              <p className="col-span-4 text-xs text-amber-600">A {pack.name} costs more than {pack.size} single {piece}.</p>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_6rem_7rem_1fr_auto]">
        <TextInput value={draft.name} maxLength={30} size="sm" placeholder="Name, e.g. Tray" aria-label="New pack name"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <NumberInput value={draft.size} min={2} decimals={0} size="sm" placeholder={`${piece} in it`} aria-label={`How many ${piece} in the pack`}
          onChange={(v) => setDraft({ ...draft, size: v })} />
        <NumberInput value={draft.price} min={0} size="sm" placeholder="Price" aria-label="Pack price"
          onChange={(v) => setDraft({ ...draft, price: v })} />
        <TextInput value={draft.barcode} maxLength={60} size="sm" placeholder="Barcode (optional)" aria-label="Pack barcode"
          onChange={(e) => setDraft({ ...draft, barcode: e.target.value })} />
        <button type="button" disabled={busy || !draft.name.trim() || !draft.size || !draft.price} onClick={() => void add()}
          className="col-span-2 flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white disabled:opacity-40 sm:col-span-1">
          <Plus size={15} /> Add pack
        </button>
      </div>
      {draft.size && draft.price && packCostsMore({ size: draft.size, price: draft.price }, piecePrice) ? (
        <p className="mt-1 text-xs text-amber-600">This pack costs more than {draft.size} single {piece}.</p>
      ) : null}
    </div>
  );
}
