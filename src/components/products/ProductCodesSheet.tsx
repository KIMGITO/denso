// src/components/products/ProductCodesSheet.tsx
// Every product's name and code, to look up, write on paper, or download as a picture or PDF.
// Stickers: how many of each product, laid out on A4 to print and cut (src/services/productStickers.ts).
import { useMemo, useState } from 'react';
import { FileText, ImageDown, Search, Tags } from 'lucide-react';
import type { Product } from '../../types';
import { CODES_PER_PAGE, saveCodesPdf, saveCodesPicture } from '../../services/productCodeSheet';
import { MAX_STICKERS, isLabel, saveStickersPdf, stickerPages, stickersPerPage, type StickerMarks, type StickerSize } from '../../services/productStickers';
import { useNotificationStore } from '../../stores/notificationStore';
import { needsCode, showCode } from '../../utils/productCode';
import { searchMatch, titleCase } from '../../utils/stringUtils';
import { toUserMessage } from '../../utils/userError';
import SearchableDropdown from '../SearchableDropdown';
import FormSheet, { primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { Segmented } from '../shared/Choice';
import { NumberInput, TextInput } from '../shared/Input';
import { Switch } from '../shared/Switch';

const ALL = 'All categories';
type Mode = 'list' | 'stickers';
const SIZES: { id: StickerSize; label: string }[] = [
  { id: 'small', label: `Small, ${stickersPerPage('small')} a page` },
  { id: 'medium', label: `Medium, ${stickersPerPage('medium')}` },
  { id: 'large', label: `Large, ${stickersPerPage('large')}` },
];
type Paper = 'a4' | 'label';
const PAPERS: { id: Paper; label: string }[] = [
  { id: 'a4', label: 'A4 sheet' },
  { id: 'label', label: 'Label printer' },
];
const LABEL_SIZES: { id: StickerSize; label: string }[] = [
  { id: 'label_bar', label: 'Bar code 50 x 25 mm' },
  { id: 'label_qr', label: 'QR code 25 x 25 mm' },
];
const MARKS: { id: StickerMarks; label: string }[] = [
  { id: 'both', label: 'QR + bar code' },
  { id: 'qr', label: 'QR code' },
  { id: 'bar', label: 'Bar code' },
];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function ProductCodesSheet({ products, companyName, onGiveCodes, onClose }: {
  products: Product[];
  companyName: string;
  /** Makes short codes for products that need one; left out when the person may not edit products. */
  onGiveCodes?: () => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>('list');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [size, setSize] = useState<StickerSize>('medium');
  const [marks, setMarks] = useState<StickerMarks>('both');
  const [withPrice, setWithPrice] = useState(false);

  const coded = useMemo(() => products.filter((p) => p.sku).sort((a, b) => a.name.localeCompare(b.name)), [products]);
  const categories = useMemo(() => [ALL, ...new Set(coded.map((p) => p.category))], [coded]);
  const shown = useMemo(
    () => coded.filter((p) => (category === ALL || p.category === category) && (searchMatch(p.name, query) || searchMatch(p.sku, query))),
    [coded, category, query],
  );
  const missing = products.filter((p) => needsCode(p.sku)).length;
  const pages = Math.ceil(shown.length / CODES_PER_PAGE);
  const title = `${titleCase(companyName)} product codes`.trim();
  // Counts stay when the search changes, so stickers for products from several searches print together.
  const orders = useMemo(() => coded.filter((p) => (counts[p.id] ?? 0) > 0).map((p) => ({ product: p, count: counts[p.id] })), [coded, counts]);
  const stickers = orders.reduce((n, o) => n + o.count, 0);
  const sheets = stickerPages(orders, size).length;
  const setCount = (id: string, n: number | null) => setCounts((c) => ({ ...c, [id]: Math.min(MAX_STICKERS, Math.max(0, Math.floor(n ?? 0))) }));

  const save = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      useNotificationStore.getState().showToast('Not saved', toUserMessage(err, 'Could not make the file.'), undefined, 'error');
    }
    setBusy(false);
  };

  return (
    <FormSheet
      title="Product codes"
      subtitle={mode === 'stickers'
        ? `${plural(stickers, 'sticker', 'stickers')}${sheets && !isLabel(size) ? `, ${plural(sheets, 'A4 page', 'A4 pages')}` : ''}`
        : plural(shown.length, 'product', 'products')}
      onClose={onClose}
      footer={mode === 'stickers' ? (
        <>
          <button type="button" className={secondaryBtn} disabled={busy || !stickers} onClick={() => setCounts({})}>Clear</button>
          <button
            type="button"
            className={primaryBtn}
            disabled={busy || !stickers}
            onClick={() => void save(() => saveStickersPdf(orders, { size, marks, withPrice, fileName: `${titleCase(companyName)} stickers` }))}
          >
            <Tags size={15} aria-hidden /> {busy ? 'Saving…' : 'Download stickers'}
          </button>
        </>
      ) : (
        <>
          <button type="button" className={secondaryBtn} disabled={busy || !shown.length} onClick={() => void save(() => saveCodesPdf(shown, title))}>
            <FileText size={15} aria-hidden /> PDF
          </button>
          <button type="button" className={primaryBtn} disabled={busy || !shown.length} onClick={() => void save(() => saveCodesPicture(shown, title, page))}>
            <ImageDown size={15} aria-hidden /> {busy ? 'Saving…' : 'Download picture'}
          </button>
        </>
      )}
    >
      <Segmented
        ariaLabel="Codes list or stickers"
        options={[{ id: 'list', label: 'Codes list' }, { id: 'stickers', label: 'Stickers' }]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'stickers' && (
        <div className="space-y-2">
          <Segmented
            ariaLabel="Paper"
            size="sm"
            options={PAPERS}
            value={isLabel(size) ? 'label' : 'a4'}
            onChange={(p) => setSize(p === 'label' ? 'label_bar' : 'medium')}
          />
          {isLabel(size) ? (
            <Segmented ariaLabel="Label" size="sm" options={LABEL_SIZES} value={size} onChange={setSize} />
          ) : (
            <>
              <Segmented ariaLabel="Sticker size" size="sm" options={SIZES} value={size} onChange={setSize} />
              <Segmented ariaLabel="On each sticker" size="sm" options={MARKS} value={marks} onChange={setMarks} />
            </>
          )}
          {size !== 'label_qr' && <Switch label="Show price" checked={withPrice} onChange={setWithPrice} />}
          <p className="text-xs text-app-text-muted">Type how many stickers each product needs.</p>
        </div>
      )}
      <TextInput icon={<Search />} type="search" aria-label="Search products" placeholder="Search name or code" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
      <div className={`grid gap-2 ${pages > 1 && mode === 'list' ? 'grid-cols-2' : ''}`}>
        <SearchableDropdown
          items={categories.map((c) => ({ id: c, label: c === ALL ? c : titleCase(c) }))}
          selectedValue={category}
          onChange={(v) => { setCategory(String(v)); setPage(0); }}
          placeholder="Category"
        />
        {pages > 1 && mode === 'list' && (
          <SearchableDropdown
            items={Array.from({ length: pages }, (_, i) => ({ id: String(i), label: `Picture ${i + 1} of ${pages}` }))}
            selectedValue={String(page)}
            onChange={(v) => setPage(Number(v))}
            placeholder="Picture"
          />
        )}
      </div>
      {missing > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-500/10 px-3 py-2.5">
          <p className="text-xs font-semibold">{missing} {missing === 1 ? 'product needs' : 'products need'} a short code</p>
          {onGiveCodes && <button type="button" className={`${secondaryBtn} shrink-0 whitespace-nowrap`} disabled={busy} onClick={() => void save(onGiveCodes)}>Make codes</button>}
        </div>
      )}
      <ul className="divide-y divide-app-border/60">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 truncate text-sm">{titleCase(p.name)}</span>
            {mode === 'stickers' ? (
              <span className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-xs font-bold text-app-text-muted">{showCode(p.sku)}</span>
                <NumberInput
                  className="w-20"
                  aria-label={`Stickers of ${titleCase(p.name)}`}
                  placeholder="0"
                  decimals={0}
                  min={0}
                  max={MAX_STICKERS}
                  value={counts[p.id] || null}
                  onChange={(n) => setCount(p.id, n)}
                />
              </span>
            ) : (
              <span className="shrink-0 font-mono text-sm font-bold">{showCode(p.sku)}</span>
            )}
          </li>
        ))}
      </ul>
      {!shown.length && !missing && <p className="text-sm text-app-text-muted">No products found.</p>}
    </FormSheet>
  );
}
