// Website > Content > Footer: the layout, colours, link columns and contact lines of the website
// footer (website/src/siteLook.ts). The bottom line (copyright, Terms, Privacy, version, Powered by)
// is fixed on every site and is not editable here. Saved into the draft; the database checks it again
// (fn_valid_site_look, 20261231002).
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { Segmented } from '../shared/Choice';
import { Field, TextInput } from '../shared/Input';
import { Switch } from '../shared/Switch';
import { LookChoice } from './LookChoices';
import { footerColumns, footerTheme, type BuiltInColumns } from '../../../website/src/footerLook';
import {
  LOOK_LIMITS, LOOK_OPTIONS, safeFooterHref,
  type FooterColumn, type FooterContact, type FooterLook, type FooterSource, type SiteLook,
} from '../../../website/src/siteLook';

const primaryClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-brand-600 disabled:opacity-50';
const iconClass =
  'grid size-9 place-items-center rounded-lg border border-app-border text-app-text transition hover:bg-app-bg disabled:opacity-40';
const secondaryClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-app-border px-3 py-2 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:opacity-50';
const cardClass = 'rounded-xl border border-app-border bg-app-card p-4';

const LINK_PROBLEM = 'A link needs a name and an address starting with / or https://';

/** What is wrong with the footer, in words for staff; null when it can be saved. */
export function footerProblem(f: FooterLook): string | null {
  for (const col of f.columns) {
    for (const link of col.links ?? []) {
      if (!link.label.trim() || !safeFooterHref(link.href)) return LINK_PROBLEM;
    }
  }
  return null;
}

const SOURCES: { id: FooterSource; label: string }[] = [
  { id: 'shop', label: 'Shop' }, { id: 'care', label: 'Care' }, { id: 'account', label: 'Account' }, { id: 'company', label: 'Company' }, { id: 'own', label: 'Own links' },
];
const BUILT_IN: BuiltInColumns = {
  shop: { title: 'Shop', links: [{ label: 'All products', href: '/shop' }] },
  care: { title: 'Customer care', links: [{ label: 'Help', href: '/help' }] },
  account: { title: 'My account', links: [{ label: 'My orders', href: '/account' }] },
  company: { title: 'Company', links: [{ label: 'About us', href: '/about' }] },
};
const CONTACT: { key: keyof FooterContact; label: string }[] = [
  { key: 'phone', label: 'Phone' }, { key: 'whatsapp', label: 'WhatsApp' }, { key: 'email', label: 'Email' },
  { key: 'address', label: 'Address' }, { key: 'hours', label: 'Opening hours' }, { key: 'rating', label: 'Rating' },
];
const BAND = { dark: '#2b1409', light: '#ffffff', page: '#faf6f0' } as const;

/** A small copy of the footer: its band, the column titles, and the fixed bottom line. */
function FooterPreview({ f }: { f: FooterLook }) {
  const dark = f.background === 'dark';
  const cols = footerColumns(f, BUILT_IN);
  const color = dark ? '#ffffff' : '#23160e';
  const line = dark ? 'rgb(255 255 255 / 0.2)' : '#ead9c1';
  const centred = f.layout === 'centred';
  return (
    <div className="overflow-hidden rounded-xl border border-app-border" style={{ background: BAND[f.background], color, fontFamily: 'Poppins, ui-sans-serif, system-ui, sans-serif' }}>
      <div className="space-y-3 p-4" style={{ textAlign: centred ? 'center' : 'left' }}>
        <p style={{ fontSize: f.layout === 'bigname' ? 28 : 16, fontWeight: 600, lineHeight: 1.1 }}>Your shop</p>
        <p className="text-xs" style={{ opacity: 0.7 }}>{f.about || 'Your shop description appears here.'}</p>
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-xs" style={{ justifyContent: centred ? 'center' : 'flex-start' }}>
          {cols.length === 0 && <span style={{ opacity: 0.6 }}>No link columns.</span>}
          {cols.map((c, i) => (
            <div key={c.title + i} style={f.layout === 'light' && i > 0 ? { borderLeft: `1px solid ${line}`, paddingLeft: 16 } : undefined}>
              <p className="font-semibold">{c.title}</p>
              <p style={{ opacity: 0.6 }}>{c.links.length} {c.links.length === 1 ? 'link' : 'links'}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px]" style={{ borderTop: `1px solid ${line}`, opacity: 0.8 }}>
        <span>© Your shop · Terms · Privacy</span>
        <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: dark ? '#fff' : '#23160e', color: dark ? '#23160e' : '#fff' }}>Powered by</span>
      </div>
    </div>
  );
}

export default function FooterEditor({ look, onSave }: { look: SiteLook; onSave: (next: SiteLook) => Promise<boolean> }) {
  const [footer, setFooter] = useState<FooterLook>(look.footer);
  const [saving, setSaving] = useState(false);
  const savedFooter = JSON.stringify(look.footer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setFooter(look.footer), [savedFooter]);
  const dirty = JSON.stringify(footer) !== JSON.stringify(look.footer);
  const problem = footerProblem(footer);
  const set = (patch: Partial<FooterLook>) => setFooter((f) => ({ ...f, ...patch }));
  const setColumn = (i: number, patch: Partial<FooterColumn>) => set({ columns: footer.columns.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const move = (i: number, d: -1 | 1) => {
    const next = [...footer.columns];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ columns: next });
  };
  const setSource = (i: number, source: FooterSource) =>
    set({
      columns: footer.columns.map((c, j) => {
        if (j !== i) return c;
        const base: FooterColumn = { source, title: c.title, hidden: c.hidden };
        return source === 'own' ? { ...base, links: [{ label: '', href: '/' }] } : base;
      }),
    });
  const setLink = (i: number, k: number, patch: Partial<{ label: string; href: string }>) =>
    setColumn(i, { links: (footer.columns[i].links ?? []).map((l, j) => (j === k ? { ...l, ...patch } : l)) });
  const save = async () => {
    if (problem) return;
    setSaving(true);
    const tidy: FooterLook = { ...footer, columns: footer.columns.map((c) => (c.links ? { ...c, links: c.links.map((l) => ({ label: l.label.trim(), href: l.href.trim() })) } : c)) };
    try { await onSave({ ...look, footer: tidy }); } finally { setSaving(false); }
  };
  const o = LOOK_OPTIONS.footer;

  return (
    <div className="space-y-4">
      <section className={`${cardClass} space-y-4`}>
        <div>
          <h3 className="font-bold text-app-text">Footer</h3>
          <p className="text-sm text-app-text-muted">The block at the bottom of every page of your website.</p>
        </div>
        <FooterPreview f={footer} />
        <p className="text-xs text-app-text-muted">The bottom line (copyright, Terms, Privacy, Powered by) is the same on every site.</p>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <LookChoice label="Layout" value={footer.layout} options={o.layout} onChange={(layout) => set({ layout })} />
          <LookChoice label="Background" value={footer.background} options={o.background} onChange={(background) => set({ background })} />
        </div>
      </section>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="font-bold text-app-text">Link columns</h3>
        {footer.columns.length === 0 && <p className="text-sm text-app-text-muted">No columns. The footer shows your contact lines and the bottom line only.</p>}
        {footer.columns.map((col, i) => (
          <div key={i} className="space-y-3 rounded-lg border border-app-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-app-text">Column {i + 1}</p>
              <div className="flex gap-1.5">
                <button type="button" className={iconClass} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move column left"><ArrowUp size={16} /></button>
                <button type="button" className={iconClass} onClick={() => move(i, 1)} disabled={i === footer.columns.length - 1} aria-label="Move column right"><ArrowDown size={16} /></button>
                <button type="button" className={`${iconClass} text-red-500`} onClick={() => set({ columns: footer.columns.filter((_, j) => j !== i) })} aria-label="Delete column"><Trash2 size={16} /></button>
              </div>
            </div>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <Field label="Shows" group>
                <Segmented ariaLabel="Column content" size="sm" value={col.source} onChange={(v) => setSource(i, v)} options={SOURCES} />
              </Field>
              <Field label="Title" hint="Leave empty for the usual title">
                <TextInput value={col.title ?? ''} maxLength={LOOK_LIMITS.columnTitle} onChange={(e) => setColumn(i, { title: e.target.value })} placeholder={col.source === 'own' ? 'Links' : BUILT_IN[col.source].title} />
              </Field>
            </div>
            <Switch label="Show this column" checked={!col.hidden} onChange={(on) => setColumn(i, { hidden: on ? undefined : true })} />
            {col.source === 'own' && (
              <div className="space-y-2">
                {(col.links ?? []).map((link, k) => (
                  <div key={k} className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Field label="Link name">
                      <TextInput value={link.label} maxLength={LOOK_LIMITS.linkLabel} onChange={(e) => setLink(i, k, { label: e.target.value })} placeholder="Delivery times" />
                    </Field>
                    <Field label="Opens" hint="A page like /about, or https://…">
                      <TextInput value={link.href} maxLength={LOOK_LIMITS.href} onChange={(e) => setLink(i, k, { href: e.target.value })} placeholder="/about" />
                    </Field>
                    <button type="button" className={`${iconClass} mt-6 text-red-500`} aria-label="Delete link" onClick={() => setColumn(i, { links: (col.links ?? []).filter((_, j) => j !== k) })}><Trash2 size={16} /></button>
                  </div>
                ))}
                <button type="button" className={secondaryClass} disabled={(col.links ?? []).length >= LOOK_LIMITS.links} onClick={() => setColumn(i, { links: [...(col.links ?? []), { label: '', href: '/' }] })}>
                  <Plus size={15} /> Add link {(col.links ?? []).length >= LOOK_LIMITS.links ? `(up to ${LOOK_LIMITS.links})` : ''}
                </button>
              </div>
            )}
          </div>
        ))}
        <button type="button" className={secondaryClass} disabled={footer.columns.length >= LOOK_LIMITS.columns} onClick={() => set({ columns: [...footer.columns, { source: 'own', links: [{ label: '', href: '/' }] }] })}>
          <Plus size={15} /> Add column {footer.columns.length >= LOOK_LIMITS.columns ? `(up to ${LOOK_LIMITS.columns})` : ''}
        </button>
      </section>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="font-bold text-app-text">Contact lines and words</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {CONTACT.map((c) => (
            <Switch key={c.key} label={c.label} checked={footer.contact[c.key]} onChange={(on) => set({ contact: { ...footer.contact, [c.key]: on } })} />
          ))}
          <Switch label="Social media links (from Brand)" checked={footer.social} onChange={(social) => set({ social })} />
        </div>
        <Field label="About line" group>
          <Segmented
            ariaLabel="About line"
            size="sm"
            value={footer.about === undefined ? 'shop' : 'own'}
            onChange={(v) => set({ about: v === 'own' ? (footer.about ?? '') : undefined })}
            options={[{ id: 'shop', label: 'Shop description' }, { id: 'own', label: 'Own words' }]}
          />
        </Field>
        {footer.about !== undefined && (
          <Field label="Your words" hint={`Up to ${LOOK_LIMITS.about} letters`}>
            <TextInput value={footer.about} maxLength={LOOK_LIMITS.about} onChange={(e) => set({ about: e.target.value })} placeholder="Fresh groceries, delivered the same day." />
          </Field>
        )}
      </section>

      {problem && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">{problem}</p>}
      <button type="button" className={primaryClass} disabled={!dirty || saving || problem !== null} onClick={save}>
        <Save size={16} /> {saving ? 'Saving…' : 'Save footer to draft'}
      </button>
    </div>
  );
}
