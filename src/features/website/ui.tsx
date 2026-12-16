// Shared pieces of the Website workspace: styles, a screen heading, saving into the draft with a
// message, and the live brand preview (the website's own design tokens on a small page).
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Save, Undo2 } from 'lucide-react';
import { buildTokens } from '../../../website/src/engine/tokens';
import { fontStack } from '../../../website/src/engine/brand';
import { menuLinks } from '../../../website/src/engine/navigation';
import { toPublicBrand } from '../../services/websiteBrand';
import type { WebsiteDocument, WebsitePart } from '../../services/websiteDraft';
import { useInventoryStore } from '../../stores/inventoryStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { formatMoney } from '../../utils/money';
import { useWebsiteDraft } from './useWebsiteDraft';
import { barButtonClass } from '../../components/shared/EditorActionBar';

export const inputClass =
  'w-full rounded-lg border border-app-border bg-app-bg px-3 py-2 text-sm text-app-text outline-none focus:border-brand-500';
export const primaryClass =
  'inline-flex w-full sm:w-auto min-h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-brand-600 disabled:opacity-50';
export const secondaryClass =
  'inline-flex w-full sm:w-auto min-h-10 items-center justify-center gap-2 rounded-lg border border-app-border px-4 py-2 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:opacity-50';
/** Icon-only buttons (move up/down, remove, show/hide) stay small on phones. */
export const iconButtonClass =
  'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-app-border px-3 py-2 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:opacity-50';
export const cardClass = 'rounded-xl border border-app-border bg-app-card p-4';
export const labelClass = 'block text-sm font-medium text-app-text';
export const hintClass = 'block font-normal text-app-text-muted';

export function ScreenHeading({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <h2 className="font-display text-lg font-bold text-app-text">{title}</h2>
        {children && <p className="mt-0.5 text-sm text-app-text-muted">{children}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto *:w-auto *:flex-auto *:whitespace-nowrap sm:*:flex-none">{actions}</div>}
    </div>
  );
}

/**
 * Where a screen's Undo / Save to draft buttons go. The Website workspace fills it with a spot in
 * its floating action bar (EditorActionBar), so saving stays in reach while the screen scrolls;
 * anywhere else it is empty and the buttons show in the page.
 */
export const SaveActionsSlot = createContext<HTMLElement | null>(null);

/**
 * Undo changes + Save to draft for a screen's form. Render it inside the <form>; Save submits
 * that form even when the buttons are shown up in the pinned bar. A screen with no form passes
 * onSave instead; one with nothing to undo leaves onUndo out.
 */
export function SaveActions({ onUndo, onSave, disabled, saving, label = 'Save to draft', auto = false }: {
  onUndo?: () => void;
  onSave?: () => void;
  disabled?: boolean;
  saving?: boolean;
  label?: string;
  /** A screen whose Save button only shows while it holds edits: they save to the draft by themselves a moment after typing stops. */
  auto?: boolean;
}) {
  const slot = useContext(SaveActionsSlot);
  const anchor = useRef<HTMLSpanElement>(null);
  // The bar sits outside the form, so a submit button there can't submit it by itself.
  const submit = () => (onSave ? onSave() : anchor.current?.closest('form')?.requestSubmit());
  const inBar = slot !== null;
  const busy = useWebsiteDraft((s) => s.busy);
  const savedAt = useWebsiteDraft((s) => s.draft?.savedAt);
  const autoProblem = useWebsiteDraft((s) => s.autoProblem);
  const setAutoProblem = useWebsiteDraft((s) => s.setAutoProblem);
  const words = saving ? 'Saving…' : label;
  // Runs after every render of the screen, so each edit starts the wait again; the screen's own
  // submit (its checks and clean-up) does the saving, and says so quietly in the chip below.
  // A box that isn't finished yet (the browser's own checks) skips the save without a pop-up:
  // the person may still be typing. Only pressing Save shows the browser's message.
  useEffect(() => {
    if (!auto || onSave || disabled || saving || busy) return undefined;
    const t = setTimeout(() => {
      const form = anchor.current?.closest('form');
      if (form && !form.checkValidity()) {
        setAutoProblem('a box is not finished yet.');
        return;
      }
      quietNext = true;
      submit();
      setTimeout(() => { quietNext = false; }, 0);
    }, AUTO_SAVE_MS);
    return () => clearTimeout(t);
  });
  // Leaving the screen forgets why its last automatic save waited.
  useEffect(() => () => setAutoProblem(null), [setAutoProblem]);
  const chipWords = saving || busy
    ? 'Saving draft…'
    : disabled
      ? 'Not saved yet: fix the box marked in red.'
      : autoProblem
        ? <span className="truncate">Not saved yet: {autoProblem.replace(/\.$/, '')}</span>
        : savedAt && !anchor.current ? <><Check size={12} /> Saved</> : 'Saves on its own…';
  const chip = auto && (
    <span role="status" title={autoProblem ?? undefined} className={`inline-flex min-w-0 max-w-[22rem] items-center gap-1 whitespace-nowrap px-1 text-xs ${inBar ? 'max-sm:hidden' : ''} ${autoProblem && !disabled && !saving && !busy ? 'text-amber-700 dark:text-amber-400' : 'text-app-text-muted'}`}>
      {chipWords}
    </span>
  );
  const buttons = (
    <>
      {chip}
      {onUndo && (
        <button type="button" className={inBar ? barButtonClass('secondary') : secondaryClass} onClick={onUndo} title="Undo changes" aria-label="Undo changes">
          <Undo2 size={15} /> <span className={inBar ? 'max-lg:sr-only' : 'max-sm:hidden'}>Undo changes</span>
        </button>
      )}
      <button type="button" className={inBar ? barButtonClass('primary') : primaryClass} disabled={disabled || saving} onClick={submit} aria-label={words} title={words}>
        <Save size={16} />
        {inBar
          ? <><span className="max-sm:hidden">{words}</span><span className="sm:hidden">{saving ? 'Saving…' : 'Save'}</span></>
          : words}
      </button>
    </>
  );
  return (
    <span ref={anchor} className="contents">
      {/* Keeps Enter in a text box saving, as before the buttons moved into the bar. */}
      {!onSave && <button type="submit" hidden disabled={disabled || saving} tabIndex={-1} aria-hidden />}
      {slot ? createPortal(buttons, slot) : <span className="flex flex-wrap justify-end gap-2">{buttons}</span>}
    </span>
  );
}

/** How long typing must stop before a screen saves to the draft by itself. */
const AUTO_SAVE_MS = 1500;
/** Set just before an automatic save so it doesn't pop a message on every pause. */
let quietNext = false;
const takeQuiet = () => { const q = quietNext; quietNext = false; return q; };

/** Saves parts into the draft and says so. Resolves true when saved. */
export function useSaveToDraft() {
  const savePart = useWebsiteDraft((s) => s.savePart);
  const setAutoProblem = useWebsiteDraft((s) => s.setAutoProblem);
  const showToast = useNotificationStore((s) => s.showToast);
  return async <K extends WebsitePart>(parts: Pick<WebsiteDocument, K>, what: string): Promise<boolean> => {
    const quiet = takeQuiet();
    const result = await savePart(parts);
    if (result.ok && quiet) return true;
    if (result.ok) showToast('Website', `${what} saved to draft. Publish to show.`, undefined, 'success');
    // An automatic save the server refused (often a half-typed box) waits quietly in the chip;
    // pressing Save shows the reason as a message.
    else if (quiet) setAutoProblem(result.message ?? 'Could not save.');
    else showToast('Website', result.message ?? 'Could not save.', undefined, 'error');
    return result.ok;
  };
}

/**
 * A screen's own copy of one part of the draft. It follows the draft when that changes (saved,
 * published, reloaded) and tells the workspace when it holds unsaved edits.
 */
export function useLocalPart<K extends WebsitePart>(part: K) {
  const saved = useWebsiteDraft((s) => s.draft!.document[part]);
  const setDirty = useWebsiteDraft((s) => s.setDirty);
  const [value, setValueRaw] = useState<WebsiteDocument[K]>(saved);
  // Typing that happens while a save is on its way must survive the draft coming back.
  const edits = useRef(0);
  const editsAtSave = useRef(0);
  const busy = useWebsiteDraft((s) => s.busy);
  useEffect(() => { if (busy) editsAtSave.current = edits.current; }, [busy]);
  const setValue = (v: React.SetStateAction<WebsiteDocument[K]>) => { edits.current += 1; setValueRaw(v); };
  useEffect(() => {
    if (edits.current !== editsAtSave.current) return;
    setValueRaw(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  useEffect(() => {
    setDirty(part, dirty);
    return () => setDirty(part, false);
  }, [part, dirty, setDirty]);
  useUnsavedWarning(dirty);
  return { value, setValue, dirty, saved, reset: () => { editsAtSave.current = edits.current; setValueRaw(saved); } };
}

/** Warns before leaving the app with unsaved edits on a screen. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

/** Loads the Google Fonts stylesheet the preview needs (the same one the website loads). */
function useFontSheet(href: string) {
  useEffect(() => {
    const id = 'website-preview-fonts';
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }, [href]);
}

/**
 * A small page in the shop's design, from the same buildTokens() the website uses: header and
 * menu, opening band, buttons and the first three real products. Colour notes (a colour made
 * deeper so text stays readable) are listed under it.
 */
export function BrandPreview({ doc, name }: { doc: WebsiteDocument; name: string }) {
  const brand = useMemo(() => toPublicBrand(doc.brand), [doc.brand]);
  const tokens = useMemo(() => buildTokens(doc.brand.primary_color, brand), [doc.brand.primary_color, brand]);
  useFontSheet(tokens.fontHref);
  const products = useInventoryStore((s) => s.products);
  const sample = useMemo(() => products.filter((p) => Number(p.price) > 0).slice(0, 3), [products]);
  const menu = menuLinks(doc.navigation, brand, false).slice(0, 5);
  const v = tokens.vars;
  const d = tokens.design;
  const heading: React.CSSProperties = { fontFamily: fontStack(d.headingFont), fontWeight: d.headingWeight, letterSpacing: v['--heading-tracking'] };
  const button: React.CSSProperties = {
    background: v['--btn-bg'], color: v['--btn-fg'], borderRadius: v['--btn-radius'],
    border: `1.5px solid ${v['--color-ember']}`, padding: '0.45rem 0.9rem', fontWeight: 600, fontSize: 13,
  };
  const words = doc.brand.tagline || doc.brand.description || name;

  return (
    <figure className="space-y-2">
      <div
        aria-label="Preview of the website design"
        className="overflow-hidden rounded-xl border border-app-border shadow-sm"
        style={{ background: v['--color-cream'], color: v['--color-ink'], fontFamily: fontStack(d.bodyFont) }}
      >
        <div className="flex items-center gap-3 border-b px-4 py-3" style={{ borderColor: v['--color-line'], background: '#fff' }}>
          {doc.brand.logo_url
            ? <img src={doc.brand.logo_url} alt="" className="h-7 w-auto max-w-[7rem] object-contain" />
            : <span style={{ ...heading, fontSize: 16 }}>{name}</span>}
          <span className="ml-auto hidden gap-3 text-xs sm:flex">
            {menu.map((m) => <span key={m.href + m.label}>{m.label}</span>)}
          </span>
        </div>
        <div className="m-3 px-5 py-6" style={{ background: v['--color-hero'], color: '#fff', borderRadius: v['--radius-xl'] }}>
          <p className="text-xs opacity-80">{name}</p>
          <p className="mt-1 max-w-[22ch] text-xl leading-tight" style={heading}>{words}</p>
          <span className="mt-4 inline-block" style={{ ...button, background: '#fff', color: v['--color-ink'], borderColor: '#fff' }}>Explore</span>
        </div>
        <div className="grid grid-cols-3 gap-2 px-3 pb-4">
          {sample.map((p) => (
            <div key={p.id} className="overflow-hidden border bg-white" style={{ borderColor: v['--color-line'], borderRadius: v['--radius-lg'] }}>
              <div className="aspect-square" style={{ background: v['--color-sand'] }}>
                {p.image && <img src={p.image} alt="" loading="lazy" className="size-full" style={{ objectFit: v['--img-fit'] as React.CSSProperties['objectFit'] }} />}
              </div>
              <div className="p-2">
                <p className="truncate text-xs">{p.name}</p>
                <p className="text-xs font-semibold" style={{ color: v['--color-ember'] }}>{formatMoney(Number(p.price))}</p>
              </div>
            </div>
          ))}
          {sample.length === 0 && <p className="col-span-3 text-xs" style={{ color: v['--color-muted'] }}>Your products appear once they have a price.</p>}
        </div>
        <div className="flex flex-wrap gap-2 px-3 pb-4">
          <span style={button}>Add to cart</span>
          <span style={{ ...button, background: 'transparent', color: v['--color-ink'], borderColor: v['--color-line'] }}>Contact us</span>
        </div>
      </div>
      <figcaption className="text-xs text-app-text-muted">
        {d.headingFont} headings, {d.bodyFont} text. {tokens.notes.map((n) => n.message).join(' ')}
      </figcaption>
    </figure>
  );
}
