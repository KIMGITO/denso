// src/components/products/ProductCodesSheet.tsx
// Every product's name and code, to look up, write on paper, or download as a picture or PDF.
import { useMemo, useState } from 'react';
import { FileText, ImageDown, Search } from 'lucide-react';
import type { Product } from '../../types';
import { CODES_PER_PAGE, saveCodesPdf, saveCodesPicture } from '../../services/productCodeSheet';
import { useNotificationStore } from '../../stores/notificationStore';
import { needsCode, showCode } from '../../utils/productCode';
import { searchMatch, titleCase } from '../../utils/stringUtils';
import { toUserMessage } from '../../utils/userError';
import SearchableDropdown from '../SearchableDropdown';
import FormSheet, { primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { TextInput } from '../shared/Input';

const ALL = 'All categories';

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

  const coded = useMemo(() => products.filter((p) => p.sku).sort((a, b) => a.name.localeCompare(b.name)), [products]);
  const categories = useMemo(() => [ALL, ...new Set(coded.map((p) => p.category))], [coded]);
  const shown = useMemo(
    () => coded.filter((p) => (category === ALL || p.category === category) && (searchMatch(p.name, query) || searchMatch(p.sku, query))),
    [coded, category, query],
  );
  const missing = products.filter((p) => needsCode(p.sku)).length;
  const pages = Math.ceil(shown.length / CODES_PER_PAGE);
  const title = `${titleCase(companyName)} product codes`.trim();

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
      subtitle={`${shown.length} ${shown.length === 1 ? 'product' : 'products'}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} disabled={busy || !shown.length} onClick={() => void save(() => saveCodesPdf(shown, title))}>
            <FileText size={15} aria-hidden /> PDF
          </button>
          <button type="button" className={primaryBtn} disabled={busy || !shown.length} onClick={() => void save(() => saveCodesPicture(shown, title, page))}>
            <ImageDown size={15} aria-hidden /> {busy ? 'Saving…' : 'Download picture'}
          </button>
        </>
      }
    >
      <TextInput icon={<Search />} type="search" aria-label="Search products" placeholder="Search name or code" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
      <div className={`grid gap-2 ${pages > 1 ? 'grid-cols-2' : ''}`}>
        <SearchableDropdown
          items={categories.map((c) => ({ id: c, label: c === ALL ? c : titleCase(c) }))}
          selectedValue={category}
          onChange={(v) => { setCategory(String(v)); setPage(0); }}
          placeholder="Category"
        />
        {pages > 1 && (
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
            <span className="shrink-0 font-mono text-sm font-bold">{showCode(p.sku)}</span>
          </li>
        ))}
      </ul>
      {!shown.length && !missing && <p className="text-sm text-app-text-muted">No products found.</p>}
    </FormSheet>
  );
}
