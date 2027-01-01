// Editing one email's words, with a live preview on desktop and phone and as plain text.
// Only the words change: amounts, items, codes and dates are filled from the record when it is
// sent, and the preview fills them with example values. {{variables}} are checked as you type;
// an unknown one can't be saved. What is typed saves to a draft by itself (nothing sent changes);
// "Use these words" is what makes new emails use it. On phones a floating button flips to the preview. "Send me a test" goes to your own email only.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Monitor, RotateCcw, Send, Smartphone, Type } from 'lucide-react';
import { Segmented } from '../../components/shared/Choice';
import { Field } from '../../components/shared/Input';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { inputClass, ErrorBox } from '../marketing/shared';
import { iconButtonClass } from '../website/ui';
import { discardEmailTemplateDraft, loadEmailTemplateDraft, previewEmail, resetEmailTemplate, saveEmailTemplate, saveEmailTemplateDraft, type EmailKindInfo, type EmailPreview, type EmailTexts } from '../../services/emailAdmin';
import { TEXT_FIELDS, type TextKey } from './labels';
import { OnBadge } from './TemplatesScreen';
import { Loader } from '@/src/components/shared/Loader';
import { PreviewSwitcher } from '../../components/shared/PreviewSwitcher';
import { useAutoDraft } from '../../components/shared/useAutoDraft';
import { DraftStatus } from '../../components/shared/DraftStatus';
import { when } from './labels';

type View = 'desktop' | 'phone' | 'text';
type Texts = Record<TextKey, string>;

/** The main button: its own width on phones too, so it stays in the top row. */
export const liveButtonClass =
  'inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-brand-600 disabled:opacity-50';
const PREVIEW_DELAY_MS = 450;
const EMPTY: Texts = { subject: '', preheader: '', heading: '', intro: '', buttonLabel: '', note: '' };
// A placeholder: matches "{{amount}}" in "Paid {{amount}}", not "{amount}".
// https://regex101.com/?regex=%5C%7B%5C%7B%5Cs*(%5B%5E%7D%5D*%3F)%5Cs*%5C%7D%5C%7D&testString=Paid%20%7B%7Bamount%7D%7D
const PLACEHOLDER = /\{\{\s*([^}]*?)\s*\}\}/g;

/** Names in the text that this email doesn't know. */
function unknownIn(texts: Texts, known: string[]): string[] {
  const used = Object.values(texts).flatMap((t) => [...t.matchAll(PLACEHOLDER)].map((m) => m[1]));
  return [...new Set(used.filter((v) => !known.includes(v)))];
}

/** Only what differs from the default is saved; the rest follows future improvements. */
function changedFrom(texts: Texts, defaults: Texts): EmailTexts {
  return Object.fromEntries((Object.keys(texts) as TextKey[]).map((k) => [k, texts[k].trim() && texts[k] !== defaults[k] ? texts[k] : null])) as EmailTexts;
}

export default function TemplateEditor({ businessId, info, canEdit, onClose, onSaved }: {
  businessId: string | null;
  info: EmailKindInfo;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [defaults, setDefaults] = useState<Texts | null>(null);
  const [texts, setTexts] = useState<Texts>(EMPTY);
  const [preview, setPreview] = useState<EmailPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('desktop');
  const [busy, setBusy] = useState<'save' | 'reset' | 'test' | null>(null);
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const focused = useRef<{ key: TextKey; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  /** The business's saved words over the defaults: what "no changes" means. */
  const savedOver = (d: Texts): Texts =>
    ({ ...d, ...Object.fromEntries(Object.entries(info.override ?? {}).filter(([, v]) => v)) }) as Texts;

  // First load: the defaults, then this business's own words over them.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const p = await previewEmail(businessId, info.kind, info.override ?? {});
        if (!live) return;
        const d = { ...EMPTY, ...(p.defaults ?? {}) } as Texts;
        // A draft left earlier comes back over the live words.
        const draft = canEdit ? await loadEmailTemplateDraft(businessId, info.kind).catch(() => null) : null;
        if (!live) return;
        const over = Object.fromEntries(Object.entries(draft?.fields ?? {}).filter(([, v]) => v));
        setDraftAt(draft ? draft.updatedAt : null);
        setDefaults(d);
        setTexts(draft ? ({ ...d, ...over } as Texts) : savedOver(d));
        setPreview(p);
      } catch (e) {
        if (live) setLoadError(toUserMessage(e, 'The preview could not be loaded.'));
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, info.kind, info.override]);

  const unknown = useMemo(() => unknownIn(texts, info.variables), [texts, info.variables]);
  const dirty = !!defaults && JSON.stringify(texts) !== JSON.stringify(savedOver(defaults));

  const draft = useAutoDraft<Texts>({
    value: texts,
    enabled: !!defaults && canEdit,
    save: (t) => saveEmailTemplateDraft(businessId, info.kind, changedFrom(t, defaults!)),
  });

  const close = async () => { await draft.flush(); onClose(); };

  const discardDraft = async () => {
    if (!defaults) return;
    try {
      await discardEmailTemplateDraft(businessId, info.kind);
      setTexts(savedOver(defaults));
      setDraftAt(null);
      showToast('Email', 'Draft discarded. Back to the live words.', undefined, 'success');
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not discard the draft.'), undefined, 'error');
    }
  };

  // The preview follows the words, a moment after typing stops.
  useEffect(() => {
    if (!defaults || unknown.length) return undefined;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const p = await previewEmail(businessId, info.kind, changedFrom(texts, defaults));
        if (live) setPreview(p);
      } catch {
        // The last good preview stays; the next keystroke tries again.
      }
    }, PREVIEW_DELAY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [texts, defaults, unknown.length, businessId, info.kind]);

  const insert = (name: string) => {
    const target = focused.current;
    const token = `{{${name}}}`;
    if (!target) {
      setTexts((t) => ({ ...t, intro: `${t.intro}${t.intro.endsWith(' ') || !t.intro ? '' : ' '}${token}` }));
      return;
    }
    const { key, el } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setTexts((t) => ({ ...t, [key]: t[key].slice(0, start) + token + t[key].slice(end) }));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  };

  const run = async (what: 'save' | 'reset' | 'test') => {
    if (!defaults) return;
    setBusy(what);
    try {
      if (what === 'save') {
        await saveEmailTemplate(businessId, info.kind, changedFrom(texts, defaults));
        setDraftAt(null);
        showToast('Email', `"${info.label}" is live. New emails use these words.`, undefined, 'success');
        onSaved();
      } else if (what === 'reset') {
        await resetEmailTemplate(businessId, info.kind);
        await discardEmailTemplateDraft(businessId, info.kind);
        setDraftAt(null);
        setTexts(defaults);
        showToast('Email', `"${info.label}" is back to the default words.`, undefined, 'success');
        onSaved();
      } else {
        const r = await previewEmail(businessId, info.kind, changedFrom(texts, defaults), true);
        if (r.error) throw new Error(r.error);
        showToast('Email', `Test sent to ${r.to}. It can take a minute.`, undefined, 'success');
      }
    } catch (e) {
      showToast('Email', toUserMessage(e, 'That did not work. Try again.'), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };

  if (loadError) return <ErrorBox message={loadError} onRetry={onClose} />;

  return (
    <div className="space-y-4">
      {/* The buttons have the top row to themselves, so the title below never gets squeezed. */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={close} className={iconButtonClass} aria-label="Back to templates" title="Back to templates">
          <ArrowLeft size={16} /> <span className="max-sm:hidden">Templates</span>
        </button>
        {canEdit && (
          <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
            {info.override && (
              <button type="button" className={iconButtonClass} disabled={!!busy} onClick={() => run('reset')} aria-label="Restore default" title="Restore default">
                <RotateCcw size={15} /> <span className="max-sm:hidden">Restore default</span>
              </button>
            )}
            <button type="button" className={iconButtonClass} disabled={!!busy || unknown.length > 0} onClick={() => run('test')} aria-label="Send me a test" title="Send me a test">
              <Send size={15} /> <span className="max-sm:hidden">{busy === 'test' ? 'Sending...' : 'Send me a test'}</span>
            </button>
            <button type="button" className={liveButtonClass} disabled={!!busy || !dirty || unknown.length > 0} onClick={() => run('save')}>
              {busy === 'save' ? 'Going live...' : 'Use these words'}
            </button>
          </div>
        )}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-bold text-app-text">{info.label}</h2>
          <OnBadge info={info} />
        </div>
        <p className="text-sm text-app-text-muted">{info.trigger} To: {info.recipient}.{info.attachment === 'pdf' ? ' The PDF is attached.' : ''}</p>
        {canEdit && defaults && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <DraftStatus state={draft} />
            {draftAt && draft.status === 'idle' && (
              <>
                <span className="text-xs text-app-text-muted">Continuing your draft. New emails use earlier words.</span>
                <button type="button" className="text-xs font-medium text-brand-600 underline" onClick={discardDraft}>Discard draft</button>
              </>
            )}
          </div>
        )}
      </div>

      <PreviewSwitcher
        id={`email-${info.kind}`}
        editor={(
        <div className="space-y-3">
          {!defaults && <Loader label="Loading the words…" />}
          {defaults && TEXT_FIELDS.map((f) => {
            const common = {
              className: `${inputClass} mt-0`,
              value: texts[f.key],
              maxLength: f.max,
              disabled: !canEdit,
              placeholder: defaults[f.key] || 'Not used',
              onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { focused.current = { key: f.key, el: e.currentTarget }; },
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setTexts((t) => ({ ...t, [f.key]: e.target.value })),
            };
            return (
              <Field key={f.key} label={f.label} hint={'hint' in f ? f.hint : undefined}>
                {f.rows > 1 ? <textarea rows={f.rows} {...common} /> : <input type="text" {...common} />}
              </Field>
            );
          })}
          {defaults && canEdit && (
            <div className="rounded-xl border border-app-border bg-app-card p-3">
              <p className="text-xs font-medium text-app-text-muted">Insert a value where the cursor is</p>
              <div className="mt-2 flex scroll-row gap-1.5">
                {info.variables.map((v) => (
                  <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v)}
                    className="rounded-md border border-app-border bg-app-bg px-2 py-1 font-mono text-[11px] text-app-text hover:border-brand-500">
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}
          {unknown.length > 0 && (
            <ErrorBox message={`This email doesn't know ${unknown.map((u) => `{{${u}}}`).join(', ')}. Pick one.`} />
          )}
          {preview?.error && !unknown.length && <ErrorBox message={`${preview.error} With real records this email wouldn't send.`} />}
        </div>
        )}
        preview={(
        <div className="min-w-0 space-y-2 lg:sticky lg:top-0 lg:self-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<View>
              ariaLabel="Preview"
              value={view}
              onChange={setView}
              size="sm"
              className="w-full sm:w-auto"
              options={[
                { id: 'desktop', label: 'Desktop', icon: <Monitor size={14} /> },
                { id: 'phone', label: 'Phone', icon: <Smartphone size={14} /> },
                { id: 'text', label: 'Plain text', icon: <Type size={14} /> },
              ]}
            />
            <span className="text-xs text-app-text-muted">Example values, your real branding</span>
          </div>
          {preview?.subject && (
            <div className="rounded-xl border border-app-border bg-app-card px-3 py-2 text-sm">
              <div className="truncate font-semibold text-app-text">{preview.subject}</div>
              <div className="truncate text-xs text-app-text-muted">{preview.preheader}</div>
            </div>
          )}
          <PreviewFrame preview={preview} view={view} />
        </div>
        )}
      />
    </div>
  );
}

const FRAME_HEIGHT = 'h-[38rem]';

export function PreviewFrame({ preview, view }: { preview: EmailPreview | null; view: View }) {
  if (!preview?.html) return <div className={`${FRAME_HEIGHT} animate-pulse rounded-xl border border-app-border bg-app-bg`} />;
  if (view === 'text') {
    return <pre className={`${FRAME_HEIGHT} overflow-auto whitespace-pre-wrap rounded-xl border border-app-border bg-app-card p-4 font-mono text-xs leading-relaxed text-app-text`}>{preview.text}</pre>;
  }
  return (
    <div className={`flex justify-center overflow-hidden rounded-xl border border-app-border bg-[#F2F3F5] ${view === 'phone' ? 'py-4' : ''}`}>
      <iframe
        title="Email preview"
        // No scripts, no forms, no navigation: just the page.
        sandbox=""
        srcDoc={preview.html}
        className={`${FRAME_HEIGHT} bg-white ${view === 'phone' ? 'w-[375px] max-w-full rounded-[1.5rem] border-8 border-slate-800' : 'w-full'}`}
      />
    </div>
  );
}
