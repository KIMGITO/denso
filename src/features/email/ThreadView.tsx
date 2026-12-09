// One email conversation: every message, oldest first, then the reply box. Opening it marks it
// read. A received email shows formatted by default: the sender's HTML in a sealed frame (no
// scripts, no forms, and no pictures from the internet unless asked, since they can tell the
// sender the email was opened), with our own reading styles. Earlier messages quoted under a
// reply are folded away until asked for, so a long back-and-forth stays short.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Ban, CheckCircle2, Download, Inbox, MailOpen, Paperclip, Send } from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { useEmailInboxStore } from '../../stores/emailInboxStore';
import { toUserMessage } from '../../utils/userError';
import { ErrorBox, inputClass, primaryClass } from '../marketing/shared';
import {
  fileLink, markUnread, openThread, sendReply, setThreadStatus,
  type MessageFile, type Thread, type ThreadMessage, type ThreadStatus,
} from '../../services/emailInbox';
import { STATUS_INFO, when } from './labels';

const REPLY_MAX = 10000;
const REPLY_ROWS = 5;
const KB = 1024;
/** The tallest a formatted email grows before it scrolls inside its frame. */
const FRAME_MAX_PX = 1600;
const FRAME_MIN_PX = 80;
/** The frame's body padding, top and bottom. */
const FRAME_PADDING_PX = 4;

/** Where mail programs put the earlier messages under a reply (Gmail, Apple Mail, Outlook, Yahoo). */
const QUOTE_SELECTORS = '.gmail_quote, .gmail_extra, blockquote[type="cite"], #appendonsend ~ *, #divRplyFwdMsg, #divRplyFwdMsg ~ *, .yahoo_quoted, .moz-cite-prefix, .moz-cite-prefix ~ blockquote';
const QUOTE_MARKERS = /gmail_quote|type="?cite|appendonsend|divRplyFwdMsg|yahoo_quoted|moz-cite-prefix/i;

/** Reading styles for a received email: a calm body text, tidy links, quotes, tables and code. */
const READING_CSS = [
  'html{color-scheme:light}',
  'body{margin:0;padding:2px 4px;font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fff;word-break:break-word;overflow-wrap:anywhere}',
  'p{margin:0 0 .75em}',
  'a{color:#b45309;text-decoration:underline;text-underline-offset:2px}',
  'img{max-width:100%;height:auto}',
  'table{max-width:100%!important;border-collapse:collapse}',
  'td,th{vertical-align:top}',
  'h1,h2,h3{line-height:1.3;margin:.6em 0 .4em;color:#111827}',
  'blockquote{margin:.5em 0;padding:.25em 0 .25em .9em;border-left:3px solid #e5e7eb;color:#4b5563}',
  'pre,code{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;background:#f3f4f6;border-radius:6px}',
  'pre{padding:.6em .8em}',
  'hr{border:0;border-top:1px solid #e5e7eb;margin:1em 0}',
].join('');

/** The sender's HTML, sealed: nothing loads from the internet unless pictures are allowed. */
function sealed(html: string, pictures: boolean, hideQuotes: boolean): string {
  const images = pictures ? 'data: cid: https: http:' : 'data: cid:';
  const fold = hideQuotes ? `${QUOTE_SELECTORS}{display:none!important}` : '';
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${images}; font-src data:">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${READING_CSS}${fold}</style>`
    + html;
}

function FoldButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={open ? 'Hide earlier messages' : 'Show earlier messages'}
      aria-label={open ? 'Hide earlier messages' : 'Show earlier messages'}
      className="inline-flex items-center rounded-full bg-app-bg px-2.5 py-0.5 text-xs font-bold tracking-widest text-app-text-muted ring-1 ring-app-border hover:text-app-text cursor-pointer"
    >
      {open ? 'Hide earlier' : '...'}
    </button>
  );
}

function FormattedBody({ html }: { html: string }) {
  const [pictures, setPictures] = useState(false);
  const hasQuotes = QUOTE_MARKERS.test(html);
  const [showQuotes, setShowQuotes] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FRAME_MIN_PX);
  const watcher = useRef<ResizeObserver | null>(null);
  useEffect(() => () => watcher.current?.disconnect(), []);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const measure = () => setHeight(Math.min(FRAME_MAX_PX, Math.max(FRAME_MIN_PX, doc.documentElement.scrollHeight + FRAME_PADDING_PX)));
    measure();
    // Pictures and fonts arrive after load: grow with them.
    watcher.current?.disconnect();
    if (typeof ResizeObserver !== 'undefined') {
      watcher.current = new ResizeObserver(measure);
      watcher.current.observe(doc.body);
    }
  };
  return (
    <div className="space-y-2">
      <iframe
        ref={frame}
        title="Email"
        // Same origin only so the frame's height can be read; without allow-scripts nothing in it runs.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={sealed(html, pictures, hasQuotes && !showQuotes)}
        onLoad={fit}
        style={{ height }}
        className="block w-full rounded-lg bg-white"
      />
      {(hasQuotes || !pictures) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {hasQuotes && <FoldButton open={showQuotes} onClick={() => setShowQuotes((v) => !v)} />}
          {!pictures && (
            <button type="button" className="text-xs font-medium text-brand-500 hover:underline cursor-pointer" onClick={() => setPictures(true)}>
              Show pictures (the sender may see that you opened it)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Splits a plain-text email into what was written now and the quoted earlier messages. */
export function splitQuoted(text: string): { main: string; quoted: string } {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const header = /^(On .{4,200}wrote:|-{2,}\s*Original Message\s*-{2,}|From: .+|_{5,})\s*$/i;
  const onlyQuotesAfter = (i: number) => lines.slice(i).every((l) => !l.trim() || l.startsWith('>'));
  let cut = lines.findIndex((line, i) => header.test(line.trim()) || (line.startsWith('>') && onlyQuotesAfter(i)));
  // "On <date>, <name> <address>" then "wrote:" on the next line (long headers wrap).
  const wrapped = lines.findIndex((line, i) => i > 0 && /wrote:\s*$/i.test(line.trim()) && /^On /i.test(lines[i - 1].trim()));
  if (wrapped > 0 && (cut < 0 || wrapped - 1 < cut)) cut = wrapped - 1;
  if (cut <= 0) return { main: text.trim(), quoted: '' };
  return { main: lines.slice(0, cut).join('\n').trim(), quoted: lines.slice(cut).join('\n').trim() };
}

const LINK = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]|[\w.+-]+@[\w-]+\.[\w.-]+\w)/g;

/** Plain text with web and email addresses turned into links. */
function Linked({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const href = m[0].includes('@') && !m[0].startsWith('http') ? `mailto:${m[0]}` : m[0];
    parts.push(
      <a key={at} href={href} target="_blank" rel="noopener noreferrer" className="text-brand-500 underline underline-offset-2 [overflow-wrap:anywhere]">
        {m[0]}
      </a>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function PlainBody({ text }: { text: string }) {
  const { main, quoted } = splitQuoted(text);
  const [showQuoted, setShowQuoted] = useState(false);
  const paragraphs = (main || '(No text)').split(/\n{2,}/);
  return (
    <div className="space-y-2">
      <div className="space-y-3 text-[15px] leading-relaxed text-app-text [overflow-wrap:anywhere]">
        {paragraphs.map((p, i) => <p key={i} className="whitespace-pre-wrap"><Linked text={p} /></p>)}
      </div>
      {quoted && (
        <>
          <FoldButton open={showQuoted} onClick={() => setShowQuoted((v) => !v)} />
          {showQuoted && (
            <p className="whitespace-pre-wrap border-l-[3px] border-app-border pl-3 text-sm leading-relaxed text-app-text-muted [overflow-wrap:anywhere]">
              <Linked text={quoted.replace(/^> ?/gm, '')} />
            </p>
          )}
        </>
      )}
    </div>
  );
}

function FileChip({ file }: { file: MessageFile }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const open = async () => {
    try {
      window.open(await fileLink(file.path), '_blank', 'noopener');
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The file could not be opened.'), undefined, 'error');
    }
  };
  const size = file.bytes ? ` (${Math.max(1, Math.round(file.bytes / KB)).toLocaleString()} KB)` : '';
  if (!file.stored) {
    return (
      <span
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-app-bg px-2.5 py-1.5 text-xs text-app-text-muted"
        title={file.reason ?? undefined}
      >
        <Paperclip size={12} className="shrink-0" />
        <span className="truncate">
          {file.filename}
          {size}
        </span>
        <span className="shrink-0"> not kept</span>
      </span>
    );
  }
  return (
    <button type="button" onClick={open} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-app-bg px-2.5 py-1.5 text-xs text-app-text ring-1 ring-app-border hover:ring-brand-500 cursor-pointer">
      <Download size={12} className="shrink-0" /><span className="truncate">{file.filename}{size}</span>
    </button>
  );
}

function initials(name: string): string {
  const words = name.replace(/[<>"@].*$/, '').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase();
}

function MessageCard({ m }: { m: ThreadMessage }) {
  const [formatted, setFormatted] = useState(!!m.html);
  const out = m.direction === 'out';
  const status = out && m.status ? STATUS_INFO[m.status] : null;
  const name = out ? `${m.sentBy ?? 'Staff'} replied` : (m.fromName || m.fromEmail);
  return (
    <li className={`min-w-0 overflow-hidden rounded-2xl border ${out ? 'border-brand-500/30 bg-brand-500/5' : 'border-app-border bg-app-card'}`}>
      <div className="flex items-start gap-3 px-3 pt-3 sm:px-4 sm:pt-4">
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${out ? 'bg-brand-500 text-slate-950' : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'}`}
        >
          {initials(out ? (m.sentBy ?? 'Staff') : (m.fromName || m.fromEmail || '?'))}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-sm font-semibold text-app-text">{name}</p>
            <span className="shrink-0 text-xs text-app-text-muted">{when(m.at)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 truncate text-xs text-app-text-muted">{out ? `To ${m.toEmail}` : m.fromEmail}</p>
            {m.autoReply && <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] text-app-text-muted">Automatic</span>}
            {status && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`} title={status.help}>{status.label}</span>}
          </div>
        </div>
      </div>
      <div className="min-w-0 px-3 pb-3 pt-3 sm:px-4 sm:pb-4">
        {formatted && m.html ? <FormattedBody html={m.html} /> : <PlainBody text={m.text || ''} />}
        {m.html && m.text && (
          <button type="button" className="mt-2 text-xs font-medium text-app-text-muted hover:text-app-text hover:underline cursor-pointer" onClick={() => setFormatted((f) => !f)}>
            {formatted ? 'Show as plain text' : 'Show formatted'}
          </button>
        )}
        {m.error && out && <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">{m.error}</p>}
        {m.files.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">{m.files.map((f) => <FileChip key={f.id} file={f} />)}</div>
        )}
      </div>
    </li>
  );
}

/** The conversation's action buttons: one row, each with its own colour. */
const ACTION_BASE = 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const ACTION_TONE = {
  done: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/30 hover:bg-emerald-500/20 dark:text-emerald-300',
  inbox: 'bg-sky-500/10 text-sky-700 ring-sky-500/30 hover:bg-sky-500/20 dark:text-sky-300',
  unread: 'bg-amber-500/10 text-amber-700 ring-amber-500/30 hover:bg-amber-500/20 dark:text-amber-300',
  spam: 'bg-red-500/10 text-red-700 ring-red-500/30 hover:bg-red-500/20 dark:text-red-300',
} as const;

function ReplyBox({ thread, onSent }: { thread: Thread; onSent: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await sendReply(thread.id, body);
      if (r.status === 'skipped') {
        showToast('Email', r.message || 'This address does not take emails.', undefined, 'error');
      } else {
        showToast('Email', `Reply sent to ${thread.contactEmail}.`, undefined, 'success');
      }
      setBody('');
      onSent();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The reply could not be sent. Try again.'), undefined, 'error');
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-app-border bg-app-card p-3 sm:p-4">
      <label htmlFor="inbox-reply" className="block text-sm font-medium text-app-text">Reply to {thread.contactName || thread.contactEmail}</label>
      <textarea
        id="inbox-reply"
        rows={REPLY_ROWS}
        maxLength={REPLY_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write your reply"
        className={inputClass}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-app-text-muted">Goes from the {thread.mailbox} address; their answer comes back here.</p>
        <button type="button" className={primaryClass} disabled={sending || !body.trim()} onClick={send}>
          <Send size={14} /> {sending ? 'Sending...' : 'Send reply'}
        </button>
      </div>
    </div>
  );
}

export default function ThreadView({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const refreshBadge = useEmailInboxStore((s) => s.refresh);
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const t = await openThread(id);
        if (!live) return;
        setThread(t);
        setError(null);
        refreshBadge();
        onChanged();
      } catch (e) {
        if (live) setError(toUserMessage(e, 'Could not open the conversation.'));
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, n]);

  const act = async (run: () => Promise<void>, done: string, leave = false) => {
    setBusy(true);
    try {
      await run();
      showToast('Email', done, undefined, 'success');
      refreshBadge();
      onChanged();
      if (leave) onBack(); else setN((x) => x + 1);
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not change it.'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  const status = (s: ThreadStatus, done: string) => act(() => setThreadStatus(id, s), done, s !== 'open');

  if (error) return <ErrorBox message={error} onRetry={() => setN((x) => x + 1)} />;
  if (!thread) return <p className="text-sm text-app-text-muted">Opening...</p>;

  const who = thread.contactName || thread.contactEmail;
  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-app-text-muted hover:text-app-text cursor-pointer lg:hidden"
        >
          <ArrowLeft size={16} /> All conversations
        </button>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-app-text [overflow-wrap:anywhere]">
            {thread.subject || '(No subject)'}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-app-text-muted">
            {who !== thread.contactEmail && <span className="font-medium text-app-text">{who}</span>}
            <span className="min-w-0 [overflow-wrap:anywhere]">{thread.contactEmail}</span>
            {thread.customerId && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Customer</span>}
            {!thread.customerId && thread.supplierId && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">Supplier</span>}
            <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-app-border">{thread.mailbox}</span>
          </div>
        </div>
        {thread.canReply && (
          <div className="-mx-0.5 flex flex-nowrap gap-2 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none]">
            {thread.status === 'open' && (
              <button type="button" className={`${ACTION_BASE} ${ACTION_TONE.done}`} disabled={busy} onClick={() => status('closed', 'Marked as done.')}>
                <CheckCircle2 size={14} /> Done
              </button>
            )}
            {thread.status !== 'open' && (
              <button type="button" className={`${ACTION_BASE} ${ACTION_TONE.inbox}`} disabled={busy} onClick={() => status('open', 'Moved back to the inbox.')}>
                <Inbox size={14} /> Back to inbox
              </button>
            )}
            <button type="button" className={`${ACTION_BASE} ${ACTION_TONE.unread}`} disabled={busy} onClick={() => act(() => markUnread(id), 'Marked as unread.', true)}>
              <MailOpen size={14} /> Unread
            </button>
            {thread.status !== 'spam' && (
              <button
                type="button"
                className={`${ACTION_BASE} ${ACTION_TONE.spam}`}
                disabled={busy}
                onClick={() => status('spam', `Marked as spam. Mail from ${thread.contactEmail} is no longer kept.`)}
              >
                <Ban size={14} /> Spam
              </button>
            )}
          </div>
        )}
      </div>
      <ol className="space-y-3">
        {thread.messages.map((m) => (
          <MessageCard key={m.id} m={m} />
        ))}
      </ol>
      {thread.canReply && thread.status !== 'spam' && (
        <ReplyBox
          thread={thread}
          onSent={() => {
            setN((x) => x + 1);
            onChanged();
            refreshBadge();
          }}
        />
      )}
      {!thread.canReply && (
        <p className="text-xs text-app-text-muted">
          You can read this mailbox but not answer from it.
        </p>
      )}
    </div>
  );
}
