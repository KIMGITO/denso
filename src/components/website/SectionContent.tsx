// Website > Home page: what the owner writes for the sections that have no automatic content:
// occasions (tiles with a picture and link), brands (names), questions and answers, a countdown
// deal (product and end time) and a video address. Saved on the section (engine/layout.ts
// items, endsAt, video; database check 20261231020).
import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import SearchableDropdown from '../SearchableDropdown';
import { DateTimeInput, Field, TextArea, TextInput } from '../shared/Input';
import { useInventoryStore } from '../../stores/inventoryStore';
import { HomeItem, HomeSection, MAX_ITEMS, type SectionKind } from '../../../website/src/engine/layout';
import SpotPicks from './SpotPicks';

const NONE = '';
const MAX_LABEL = 40;
const MAX_TEXT = 500;
const MAX_VIDEO = 1000;

const ITEM_WORDS: Partial<Record<SectionKind, { add: string; fresh: string; label: string; text?: string }>> = {
  occasions: { add: 'Add a tile', fresh: 'New tile', label: 'Name, e.g. Braai night', text: 'A short line (optional)' },
  brands: { add: 'Add a brand', fresh: 'New brand', label: 'Brand or supplier name' },
  faq: { add: 'Add a question', fresh: 'New question', label: 'Question', text: 'Answer' },
};

const iconButton = 'grid size-9 shrink-0 place-items-center rounded-lg border border-app-border text-app-text hover:bg-app-bg';

export default function SectionContent({ section, onChange }: { section: HomeSection; onChange: (patch: Partial<HomeSection>) => void }) {
  const products = useInventoryStore((s) => s.products);
  const items = section.items ?? [];
  const productItems = useMemo(
    () => [{ id: NONE, label: 'No product' }, ...[...products].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, label: p.name, sublabel: p.category }))],
    [products],
  );
  const words = ITEM_WORDS[section.kind];

  if (section.kind === 'countdown') {
    return (
      <div className="space-y-2">
        <Field label="Deal ends" hint="The clock counts down to this time. When it passes, the section disappears by itself.">
          <DateTimeInput value={section.endsAt ? new Date(section.endsAt).toISOString() : null} onChange={(iso) => onChange({ endsAt: iso ?? undefined })} withTime />
        </Field>
        <SpotPicks label="Countdown deal" spots={['Deal product']} picks={section.picks} onChange={(picks) => onChange({ picks: picks.some((p) => p !== null) ? picks : undefined })} />
        <p className="text-xs text-app-text-muted">With no product chosen the website uses your first product on offer.</p>
      </div>
    );
  }

  if (section.kind === 'video') {
    return (
      <div className="space-y-2">
        <Field label="Video address" hint="An https address. A video file (.mp4 or .webm) plays on the page; a YouTube or Facebook address opens in its own tab.">
          <TextInput value={section.video ?? ''} maxLength={MAX_VIDEO} placeholder="https://" onChange={(e) => onChange({ video: e.target.value.trim() || undefined })} />
        </Field>
        <Field label="A line about the video (optional)">
          <TextInput value={items[0]?.text ?? ''} maxLength={MAX_TEXT} onChange={(e) => onChange({ items: e.target.value.trim() ? [{ label: 'Video', text: e.target.value }] : undefined })} />
        </Field>
      </div>
    );
  }

  if (!words) return null;
  const update = (index: number, patch: Partial<HomeItem>) => onChange({ items: items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={index} className="space-y-1.5 rounded-lg bg-app-bg p-2">
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1"><TextInput aria-label={words.label} placeholder={words.label} maxLength={MAX_LABEL} value={item.label} onChange={(e) => update(index, { label: e.target.value })} /></div>
              <button type="button" className={iconButton} aria-label={`Remove ${item.label || 'entry'}`} onClick={() => onChange({ items: items.filter((_, i) => i !== index) })}><Trash2 size={15} /></button>
            </div>
            {words.text && (
              section.kind === 'faq'
                ? <TextArea aria-label={words.text} placeholder={words.text} maxLength={MAX_TEXT} value={item.text ?? ''} onChange={(e) => update(index, { text: e.target.value })} />
                : <TextInput aria-label={words.text} placeholder={words.text} maxLength={MAX_TEXT} value={item.text ?? ''} onChange={(e) => update(index, { text: e.target.value })} />
            )}
            {section.kind === 'occasions' && (
              <SearchableDropdown items={productItems} selectedValue={item.product ?? NONE} onChange={(id) => update(index, { product: id || undefined })} placeholder="Picture and link from a product" searchPlaceholder="Find a product" />
            )}
          </li>
        ))}
      </ul>
      {items.length < MAX_ITEMS && (
        <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-app-border px-3 py-2 text-sm font-semibold text-app-text hover:bg-app-bg" onClick={() => onChange({ items: [...items, { label: words.fresh }] })}>
          <Plus size={15} /> {words.add}
        </button>
      )}
      {section.kind === 'occasions' && <p className="text-xs text-app-text-muted">A tile opens its product's page. Two or more tiles are needed for the section to show.</p>}
    </div>
  );
}
