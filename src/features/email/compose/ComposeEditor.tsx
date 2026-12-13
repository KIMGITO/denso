// Writing one email: who gets it and what it says on the left, the email as one of them will see it
// on the right. Typing saves a draft by itself; nothing goes until Send. "Send me a test" goes to
// your own address only.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookmarkPlus, MailCheck, Monitor, Send, Smartphone } from 'lucide-react';
import { Segmented } from '../../../components/shared/Choice';
import { Field, TextInput } from '../../../components/shared/Input';
import { FormSheet, primaryBtn, secondaryBtn } from '../../../components/shared/FormSheet';
import SearchableDropdown from '../../../components/SearchableDropdown';
import { PreviewSwitcher } from '../../../components/shared/PreviewSwitcher';
import { useAutoDraft } from '../../../components/shared/useAutoDraft';
import { DraftStatus } from '../../../components/shared/DraftStatus';
import { useNotificationStore } from '../../../stores/notificationStore';
import { toUserMessage } from '../../../utils/userError';
import { ErrorBox } from '../../marketing/shared';
import { iconButtonClass } from '../../website/ui';
import {
  OWNER_VALUES, WORKER_VALUES, checkBroadcast, forPeople, loadPeople, loadPlanNames, previewBroadcast, problemsIn, saveBroadcast, sendBroadcast, waits,
  type BroadcastFields, type ComposedPreview, type Person, type SendCheck,
} from '../../../services/emailBroadcasts';
import { PreviewFrame, liveButtonClass } from '../TemplateEditor';
import BlockEditor from './BlockEditor';
import PeoplePicker from './PeoplePicker';
import SendSheet from './SendSheet';

const PREVIEW_DELAY_MS = 450;
const COUNT_DELAY_MS = 300;
const NAME_MAX = 80;

export const NEW_EMAIL: BroadcastFields = {
  subject: '',
  blocks: [{ t: 'text', text: 'Hello {{first_name}},\n\n' }],
  audience: { mode: 'all' },
};

export default function ComposeEditor({ businessId, id, start, onClose, onSent }: {
  businessId: string | null;
  /** The draft being continued; null for a new email. */
  id: string | null;
  start: BroadcastFields;
  onClose: () => void;
  onSent: (later: boolean) => void;
}) {
  const owners = businessId === null;
  const showToast = useNotificationStore((s) => s.showToast);
  const values = owners ? OWNER_VALUES : WORKER_VALUES;
  const [fields, setFields] = useState<BroadcastFields>(start);
  const draftId = useRef(id);
  const [everyone, setEveryone] = useState<Person[]>([]);
  const [plans, setPlans] = useState<{ code: string; name: string }[]>([]);
  const [chosen, setChosen] = useState<Person[] | null>(null);
  const [seenBy, setSeenBy] = useState('');
  const [preview, setPreview] = useState<ComposedPreview | null>(null);
  const [view, setView] = useState<'desktop' | 'phone'>('desktop');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'test' | 'send' | 'template' | null>(null);
  const [sheet, setSheet] = useState<{ check: SendCheck | null } | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const leaveAnyway = useRef(false);

  const { subject, blocks, audience } = fields;
  const set = (p: Partial<BroadcastFields>) => { leaveAnyway.current = false; setFields((f) => ({ ...f, ...p })); };
  const fail = (e: unknown, words: string) => showToast('Email', toUserMessage(e, words), undefined, 'error');

  const save = async (f: BroadcastFields) => { draftId.current = await saveBroadcast(businessId, draftId.current, f, 'draft'); };
  const draft = useAutoDraft<BroadcastFields>({ value: fields, save });

  useEffect(() => {
    let live = true;
    Promise.all([loadPeople(businessId, { mode: 'all' }), owners ? loadPlanNames() : Promise.resolve([])]).then(
      ([p, pl]) => { if (live) { setEveryone(p); setPlans(pl); setError(null); } },
      (e) => { if (live) setError(toUserMessage(e, 'The people could not be loaded.')); },
    );
    return () => { live = false; };
  }, [businessId, owners]);

  useEffect(() => {
    let live = true;
    setChosen(null);
    const timer = setTimeout(() => {
      loadPeople(businessId, audience).then(
        (p) => { if (live) { setChosen(p); setError(null); } },
        (e) => { if (live) setError(toUserMessage(e, 'The people could not be counted.')); },
      );
    }, COUNT_DELAY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [businessId, audience]);

  // Whose copy is shown: the one picked, else the first chosen, else anyone.
  const person = useMemo(
    () => chosen?.find((p) => p.id === seenBy) ?? chosen?.[0] ?? everyone.find((p) => p.id === seenBy) ?? everyone[0] ?? null,
    [chosen, everyone, seenBy],
  );
  const problems = useMemo(() => problemsIn(subject, blocks, values.map((v) => v.key)), [subject, blocks, values]);

  useEffect(() => {
    if (!person) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      previewBroadcast(businessId, subject, blocks, person).then(
        (p) => { if (live) setPreview((old) => (p.error ? { ...old, error: p.error } : p)); },
        () => undefined, // The last good preview stays; the next change tries again.
      );
    }, PREVIEW_DELAY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [businessId, subject, blocks, person]);

  const close = async () => {
    if (draft.dirty && !leaveAnyway.current) {
      await draft.flush();
      try {
        await save(fields);
      } catch (e) {
        leaveAnyway.current = true;
        fail(e, 'The draft could not be saved. Press back again to leave without it.');
        return;
      }
    }
    onClose();
  };

  const test = async () => {
    setBusy('test');
    try {
      const r = await previewBroadcast(businessId, subject, blocks, person, true);
      if (r.error) throw new Error(r.error);
      showToast('Email', `Test sent to ${r.to}. It can take a minute.`, undefined, 'success');
    } catch (e) {
      fail(e, 'The test could not be sent. Try again.');
    } finally {
      setBusy(null);
    }
  };

  // The database checks what is saved, so the newest words are saved first.
  const review = async () => {
    setSheet({ check: null });
    try {
      await draft.flush();
      await save(fields);
      const check = await checkBroadcast(draftId.current!, null);
      if (check.problem) throw new Error(check.problem);
      setSheet((s) => s && { check });
    } catch (e) {
      setSheet(null);
      fail(e, 'Could not check who gets it. Try again.');
    }
  };

  // Another time was chosen in the sheet; the last one asked for wins.
  const timeAsked = useRef(0);
  const checkTime = useCallback((sendAt: string | null) => {
    const seq = ++timeAsked.current;
    checkBroadcast(draftId.current!, sendAt).then(
      (check) => { if (seq === timeAsked.current) setSheet((s) => s && { check }); },
      () => undefined, // The people stay as checked; sending checks again.
    );
  }, []);

  const send = async (sendAt: string | null) => {
    setBusy('send');
    try {
      const r = await sendBroadcast(draftId.current!, sendAt);
      showToast('Email', sendAt
        ? `It goes on ${new Date(sendAt).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}.`
        : waits(r, new Date()) ?? `On its way to ${forPeople(r.willGet)}.`, undefined, 'success');
      onSent(!!sendAt);
    } catch (e) {
      fail(e, 'The email was not sent. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const keepTemplate = async () => {
    setBusy('template');
    try {
      await saveBroadcast(businessId, null, { ...fields, name: templateName }, 'template');
      setTemplateName(null);
      showToast('Email', 'Saved as a template.', undefined, 'success');
    } catch (e) {
      fail(e, 'The template could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* One row on top, like the template editor: on phones the small buttons show as icons. */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={close} className={iconButtonClass} aria-label="Back" title="Back"><ArrowLeft size={16} /> <span className="max-sm:hidden">Back</span></button>
        <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
          <button type="button" className={iconButtonClass} disabled={!!busy || !blocks.length} onClick={() => setTemplateName(subject.slice(0, NAME_MAX))} aria-label="Save as template" title="Save as template">
            <BookmarkPlus size={15} /> <span className="max-sm:hidden">Save as template</span>
          </button>
          <button type="button" className={iconButtonClass} disabled={!!busy || problems.length > 0} onClick={test} aria-label="Send me a test" title="Send me a test">
            <MailCheck size={15} /> <span className="max-sm:hidden">{busy === 'test' ? 'Sending...' : 'Send me a test'}</span>
          </button>
          <button type="button" className={`${liveButtonClass} gap-2`} disabled={!!busy || problems.length > 0 || !chosen?.length} onClick={review}><Send size={15} /> Send</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-bold text-app-text">{owners ? 'Email to company owners' : 'Email to workers'}</h2>
        <DraftStatus state={draft} />
      </div>
      {error && <ErrorBox message={error} />}

      <PreviewSwitcher
        id="email-compose"
        editor={(
          <div className="space-y-4">
            <PeoplePicker owners={owners} audience={audience} everyone={everyone} plans={plans} count={chosen ? chosen.length : null} onChange={(a) => set({ audience: a })} />
            <BlockEditor subject={subject} blocks={blocks} values={values} onSubject={(s) => set({ subject: s })} onBlocks={(b) => set({ blocks: b })} />
            {problems.length > 0 && (
              <div className="rounded-xl bg-app-bg p-3 text-sm text-app-text-muted ring-1 ring-app-border">
                <p className="font-medium text-app-text">Before it can be sent</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            )}
          </div>
        )}
        preview={(
          <div className="min-w-0 space-y-2 lg:sticky lg:top-0 lg:self-start">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<'desktop' | 'phone'>
                ariaLabel="Preview" value={view} onChange={setView} size="sm" className="w-full sm:w-auto"
                options={[{ id: 'desktop', label: 'Desktop', icon: <Monitor size={14} /> }, { id: 'phone', label: 'Phone', icon: <Smartphone size={14} /> }]}
              />
              {person && (
                <SearchableDropdown
                  className="min-w-0 flex-1"
                  items={(chosen?.length ? chosen : everyone).map((p) => ({ id: p.id, label: p.name, sublabel: p.detail }))}
                  selectedValue={person.id}
                  onChange={setSeenBy}
                  placeholder="As seen by"
                  searchPlaceholder="Find a person"
                />
              )}
            </div>
            {preview?.error && !problems.length && <ErrorBox message={`${person?.name ?? 'This person'} would not get it: ${preview.error}`} />}
            {preview?.subject && <div className="truncate rounded-xl border border-app-border bg-app-card px-3 py-2 text-sm font-semibold text-app-text">{preview.subject}</div>}
            <PreviewFrame preview={preview} view={view} />
          </div>
        )}
      />

      {sheet && (
        <SendSheet
          check={sheet.check}
          valueLabels={Object.fromEntries(values.map((v) => [v.key, v.label]))}
          sending={busy === 'send'}
          onTime={checkTime}
          onSend={send}
          onClose={() => setSheet(null)}
        />
      )}
      {templateName !== null && (
        <FormSheet
          title="Save as a template"
          subtitle="Use the same words again later."
          onClose={() => setTemplateName(null)}
          footer={(
            <>
              <button type="button" className={secondaryBtn} onClick={() => setTemplateName(null)}>Cancel</button>
              <button type="button" className={primaryBtn} disabled={!templateName.trim() || busy === 'template'} onClick={keepTemplate}>{busy === 'template' ? 'Saving...' : 'Save template'}</button>
            </>
          )}
        >
          <Field label="Name"><TextInput value={templateName} maxLength={NAME_MAX} placeholder="Weekly meeting" onChange={(e) => setTemplateName(e.target.value)} /></Field>
        </FormSheet>
      )}
    </div>
  );
}
