// The pieces of an email being written: add, fill in, move, remove. A value tapped in the list goes
// in where the cursor last was. Links and pictures are checked when it is sent (problemsIn).
import { useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Bold, Heading as HeadingIcon, Image as ImageIcon, Megaphone, MousePointerClick, Trash2, Type,
} from 'lucide-react';
import { Field, TextArea, TextInput } from '../../../components/shared/Input';
import UnifiedUploader from '../../../components/shared/UnifiedUploader';
import {
  EMAIL_PICTURES, MAX_BLOCKS, MAX_HEADING, MAX_LABEL, MAX_SUBJECT, MAX_TEXT, moveBlock, type BroadcastBlock,
} from '../../../services/emailBroadcasts';

const PIECES: Record<BroadcastBlock['t'], { label: string; icon: React.ElementType; start: BroadcastBlock }> = {
  heading: { label: 'Heading', icon: HeadingIcon, start: { t: 'heading', text: '' } },
  text: { label: 'Text', icon: Type, start: { t: 'text', text: '' } },
  image: { label: 'Picture', icon: ImageIcon, start: { t: 'image', url: '', alt: '' } },
  button: { label: 'Button', icon: MousePointerClick, start: { t: 'button', label: '', url: 'https://' } },
  notice: { label: 'Notice', icon: Megaphone, start: { t: 'notice', text: '' } },
};
/** Pictures are saved at twice the email's width, so they stay sharp on phones. */
const PICTURE_WIDTH = 1200;
const TEXT_ROWS = 5;
const NOTICE_ROWS = 2;
const SUBJECT = -1;

const iconClass = 'grid size-9 shrink-0 place-items-center rounded-lg text-app-text-muted transition hover:bg-app-bg hover:text-app-text disabled:opacity-30 cursor-pointer disabled:cursor-default';

type Box = HTMLInputElement | HTMLTextAreaElement;
type Key = 'text' | 'label' | 'alt';

export function BlockEditor({ subject, blocks, values, onSubject, onBlocks }: {
  subject: string;
  blocks: BroadcastBlock[];
  values: { key: string; label: string }[];
  onSubject: (s: string) => void;
  onBlocks: (b: BroadcastBlock[]) => void;
}) {
  // Where the cursor last was: the subject (-1) or a piece, and which of its boxes.
  const last = useRef<{ at: number; key: Key; el: Box } | null>(null);
  // Each piece keeps its own identity when moved, so a box never takes over another's cursor.
  const nextId = useRef(blocks.length);
  const [ids, setIds] = useState(() => blocks.map((_, i) => i));

  const patch = (i: number, p: Partial<Record<Key | 'url', string>>) =>
    onBlocks(blocks.map((b, j) => (j === i ? ({ ...b, ...p } as BroadcastBlock) : b)));
  const restructure = (b: BroadcastBlock[], k: number[]) => { last.current = null; setIds(k); onBlocks(b); };
  const add = (t: BroadcastBlock['t']) => restructure([...blocks, { ...PIECES[t].start }], [...ids, nextId.current++]);
  const remove = (i: number) => restructure(blocks.filter((_, j) => j !== i), ids.filter((_, j) => j !== i));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    const k = [...ids];
    const [id] = k.splice(i, 1);
    k.splice(to, 0, id);
    restructure(moveBlock(blocks, i, to), k);
  };

  /** Puts text around (or in place of) what is selected in the last used box. */
  const write = (before: string, after = '') => {
    const t = last.current;
    if (!t) {
      // No box used yet: the first text piece, or a new one.
      const i = blocks.findIndex((b) => b.t === 'text');
      if (i >= 0) patch(i, { text: `${(blocks[i] as { text: string }).text}${before}${after}`.slice(0, MAX_TEXT) });
      else restructure([...blocks, { t: 'text', text: before + after }], [...ids, nextId.current++]);
      return;
    }
    const start = t.el.selectionStart ?? t.el.value.length;
    const end = t.el.selectionEnd ?? start;
    const picked = after ? t.el.value.slice(start, end) : '';
    const next = t.el.value.slice(0, start) + before + picked + after + t.el.value.slice(end);
    if (t.el.maxLength > 0 && next.length > t.el.maxLength) return;
    if (t.at === SUBJECT) onSubject(next); else patch(t.at, { [t.key]: next });
    const cursor = start + before.length + picked.length;
    requestAnimationFrame(() => { t.el.focus(); t.el.setSelectionRange(cursor, cursor); });
  };
  const track = (at: number, key: Key) => ({
    onFocus: (e: React.FocusEvent<Box>) => { last.current = { at, key, el: e.currentTarget }; },
  });

  const fields = (b: BroadcastBlock, i: number) => {
    switch (b.t) {
      case 'heading':
        return <TextInput aria-label="Heading" value={b.text} maxLength={MAX_HEADING} placeholder="Meeting on Friday" onChange={(e) => patch(i, { text: e.target.value })} {...track(i, 'text')} />;
      case 'text':
        return <TextArea aria-label="Text" rows={TEXT_ROWS} value={b.text} maxLength={MAX_TEXT} placeholder="Write here. Leave an empty line between paragraphs." onChange={(e) => patch(i, { text: e.target.value })} {...track(i, 'text')} />;
      case 'notice':
        return <TextArea aria-label="Notice" rows={NOTICE_ROWS} value={b.text} maxLength={MAX_TEXT} placeholder="Something that must not be missed" onChange={(e) => patch(i, { text: e.target.value })} {...track(i, 'text')} />;
      case 'button':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Words on the button"><TextInput value={b.label} maxLength={MAX_LABEL} placeholder="Open the app" onChange={(e) => patch(i, { label: e.target.value })} {...track(i, 'label')} /></Field>
            <Field label="Opens this link"><TextInput type="url" inputMode="url" value={b.url} maxLength={1000} placeholder="https://" onChange={(e) => patch(i, { url: e.target.value.trim() })} /></Field>
          </div>
        );
      case 'image':
        return (
          <div className="space-y-3">
            {b.url && <img src={b.url} alt={b.alt} className="max-h-48 rounded-lg border border-app-border" />}
            <UnifiedUploader
              allowedTypes={['image']}
              bucketName={EMAIL_PICTURES}
              cropAspect="original"
              outputWidth={PICTURE_WIDTH}
              title="Picture for the email"
              buttonText={b.url ? 'Change picture' : 'Choose picture'}
              onUploadSuccess={(url) => patch(i, { url })}
            />
            <Field label="What it shows" hint="Read out, and shown when pictures are blocked.">
              <TextInput value={b.alt} maxLength={MAX_HEADING} placeholder="The new shop front" onChange={(e) => patch(i, { alt: e.target.value })} {...track(i, 'alt')} />
            </Field>
          </div>
        );
    }
  };

  return (
    <div className="space-y-3">
      <Field label="Subject">
        <TextInput value={subject} maxLength={MAX_SUBJECT} placeholder="What is it about?" onChange={(e) => onSubject(e.target.value)} {...track(SUBJECT, 'text')} />
      </Field>

      <div className="rounded-xl border border-app-border bg-app-card p-3">
        <p className="text-xs font-medium text-app-text-muted">Tap a value to put it where the cursor is. Each person sees their own.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <button
              key={v.key}
              type="button"
              // Keeps the cursor in the box being written in.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => write(`{{${v.key}}}`)}
              className="rounded-md border border-app-border bg-app-bg px-2.5 py-1.5 text-xs font-medium text-app-text hover:border-brand-500 cursor-pointer"
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <ol className="space-y-3">
        {blocks.map((b, i) => {
          const { label, icon: Icon } = PIECES[b.t];
          return (
            <li key={ids[i]} className="rounded-xl border border-app-border bg-app-card p-3">
              <div className="mb-2 flex items-center gap-1">
                <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-app-text"><Icon size={15} className="text-app-text-muted" /> {label}</span>
                {(b.t === 'text' || b.t === 'notice') && (
                  <button type="button" className={iconClass} aria-label="Bold" title="Make the selected words bold" onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { if (last.current?.at === i) write('**', '**'); }}>
                    <Bold size={15} />
                  </button>
                )}
                <button type="button" className={iconClass} aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp size={16} /></button>
                <button type="button" className={iconClass} aria-label={`Move ${label} down`} disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={16} /></button>
                <button type="button" className={`${iconClass} hover:!text-red-600`} aria-label={`Remove ${label}`} onClick={() => remove(i)}><Trash2 size={15} /></button>
              </div>
              {fields(b, i)}
            </li>
          );
        })}
      </ol>

      <div role="group" aria-label="Add a piece" className="flex flex-wrap gap-2">
        {(Object.keys(PIECES) as BroadcastBlock['t'][]).map((t) => {
          const { label, icon: Icon } = PIECES[t];
          return (
            <button key={t} type="button" disabled={blocks.length >= MAX_BLOCKS} onClick={() => add(t)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-app-border px-3 text-sm font-medium text-app-text transition hover:border-brand-500 hover:bg-app-card disabled:opacity-50 cursor-pointer">
              <Icon size={15} className="text-app-text-muted" /> {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default BlockEditor;
