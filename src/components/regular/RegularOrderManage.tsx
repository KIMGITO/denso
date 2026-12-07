// Pause, resume and history for regular orders (20261224002). Pausing never deletes or
// cancels an order: the chosen days just stop being due, so no sale, debt, invoice, payment
// prompt or rider job is made for them. Days already delivered stay as they are.
import { useEffect, useState } from 'react';
import { MessageCircle, Pause, Play, Smartphone, X } from 'lucide-react';
import { FormSheet, Field, primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { NumberInput, TextInput } from '../shared/Input';
import { Segmented } from '../shared/Choice';
import { useNotificationStore } from '../../stores/notificationStore';
import { ReceiptShareService } from '../../services/receipt/ReceiptShareService';
import { toUserMessage } from '../../utils/userError';
import {
  addDays, dayLabel, loadRegularHistory, pauseRegularOrders, pauseText, qtyText, removeRegularPause, resumeRegularOrders, weekText,
  type PauseKind, type PauseResult, type RegularHistoryEntry, type RegularOrder,
} from '../../services/regularOrders';
import { Loader } from '@/src/components/shared/Loader';

const toast = (title: string, msg: string, kind: 'success' | 'error' = 'success') =>
  useNotificationStore.getState().showToast(title, msg, undefined, kind);

const MODES: { id: PauseKind; label: string }[] = [
  { id: 'range', label: 'Dates' },
  { id: 'days', label: 'Days' },
  { id: 'dates', label: 'Pick days' },
  { id: 'indefinite', label: 'Until resumed' },
];

/** A week's pause is the usual starting point. */
const DEFAULT_PAUSE_DAYS = 7;

const whoText = (orders: RegularOrder[]) =>
  orders.length === 1 ? `${orders[0].customerName}   ${orders[0].productName}` : `${orders.length} regular orders`;

/** Pause one order, or several chosen in the list (bulk). */
export function PauseSheet({ businessId, orders, today, onClose, onDone }: {
  businessId: string; orders: RegularOrder[]; today: string; onClose: () => void; onDone: () => void;
}) {
  const [mode, setMode] = useState<PauseKind>('range');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, DEFAULT_PAUSE_DAYS - 1));
  const [days, setDays] = useState<number | null>(DEFAULT_PAUSE_DAYS);
  const [dates, setDates] = useState<string[]>([]);
  const [pick, setPick] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<PauseResult | null>(null);

  const summaries: Record<PauseKind, () => string> = {
    indefinite: () => pauseText({ startsOn: from, endsOn: null }),
    range: () => pauseText({ startsOn: from, endsOn: to }),
    days: () => `${days ?? 0} days from ${dayLabel(from, today).toLowerCase()}`,
    dates: () => `${dates.length} chosen day${dates.length === 1 ? '' : 's'}`,
  };
  const summary = summaries[mode]();

  const save = async () => {
    // Bulk changes need a second, clear tap.
    if (orders.length > 1 && !confirming) { setConfirming(true); return; }
    setBusy(true);
    try {
      const r = await pauseRegularOrders(businessId, orders.map((o) => o.id), { mode, from, to, dates, days, reason, message });
      onDone();
      const notInApp = r.tell.filter((t) => !t.inApp);
      if (r.text && notInApp.length) { setResult(r); return; }
      toast('Paused', `${r.paused} paused${r.alreadyPaused ? `, ${r.alreadyPaused} already paused` : ''}${r.deliveredInside ? `. ${r.deliveredInside} day(s) already delivered stay as sales` : ''}.`);
      onClose();
    } catch (e) {
      toast('Not paused', toUserMessage(e, 'Could not pause. Check your connection.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <FormSheet title="Tell the customers" subtitle="Paused. These customers have no app account, so send the message yourself." onClose={onClose}
        footer={<button className={primaryBtn} onClick={onClose}>Done</button>}>
        {result.tell.filter((t) => !t.inApp).map((t) => (
          <div key={t.customerId} className="flex flex-wrap items-center gap-2">
            <span className="text-sm flex-1 min-w-0 truncate">{t.name}</span>
            <button className={secondaryBtn} onClick={() => void ReceiptShareService.shareTextViaWhatsApp(t.phone || '', result.text || '')}><MessageCircle size={15} /> WhatsApp</button>
            <button className={secondaryBtn} onClick={() => void ReceiptShareService.openExternalUrl(`sms:${t.phone || ''}?body=${encodeURIComponent(result.text || '')}`)}><Smartphone size={15} /> SMS</button>
          </div>
        ))}
      </FormSheet>
    );
  }

  return (
    <FormSheet title={`Pause ${whoText(orders)}`} subtitle="The order stays. Deliveries in the pause are skipped: no sale, debt or rider job."
      onClose={onClose}
      footer={<>
        <button className={secondaryBtn} onClick={onClose}>Cancel</button>
        <button className={primaryBtn} onClick={save} disabled={busy || (mode === 'dates' && dates.length === 0)}>
          <Pause size={15} /> {confirming ? `Yes, pause ${orders.length} orders` : 'Pause'}
        </button>
      </>}>
      <Segmented<PauseKind> options={MODES} value={mode} onChange={(m) => { setMode(m); setConfirming(false); }} size="sm" ariaLabel="How to pause" />
      {mode !== 'dates' && (
        <div className="grid gap-3 grid-cols-2">
          <Field label="First day paused"><TextInput type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} /></Field>
          {mode === 'range' && <Field label="Last day paused"><TextInput type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>}
          {mode === 'days' && <Field label="Number of days"><NumberInput value={days} onChange={setDays} min={1} max={366} /></Field>}
        </div>
      )}
      {mode === 'dates' && (
        <Field label="Days to pause">
          <div className="flex gap-2">
            <TextInput type="date" value={pick} min={today} onChange={(e) => setPick(e.target.value)} className="flex-1" />
            <button type="button" className={secondaryBtn} disabled={!pick || dates.includes(pick)} onClick={() => { setDates([...dates, pick].sort()); setPick(''); }}>Add</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {dates.map((d) => (
              <button key={d} type="button" onClick={() => setDates(dates.filter((x) => x !== d))}
                className="inline-flex items-center gap-1 rounded-full bg-app-bg ring-1 ring-app-border px-2.5 py-1 text-xs cursor-pointer" aria-label={`Remove ${d}`}>
                {dayLabel(d, today)} <X size={12} />
              </button>
            ))}
          </div>
        </Field>
      )}
      <p className="text-sm font-medium">{summary}{mode === 'indefinite' ? '' : '. Deliveries come back by themselves after.'}</p>
      <Field label="Reason (kept in the history)"><TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. School holiday" /></Field>
      <Field label="Message to the customer (optional)" hint="Goes to their account if they have one; otherwise you can send it by WhatsApp or SMS.">
        <TextInput value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} placeholder="e.g. Milk paused for the holiday, back on 6 Jan" />
      </Field>
      {confirming && <p className="rounded-xl bg-amber-500/10 p-3 text-sm">This pauses {orders.length} orders: {orders.map((o) => o.customerName).filter((n, i, a) => a.indexOf(n) === i).join(', ')}. Tap again to confirm.</p>}
    </FormSheet>
  );
}

/** Resume one or several orders: ends every pause from the chosen day. */
export function ResumeSheet({ businessId, orders, today, onClose, onDone }: {
  businessId: string; orders: RegularOrder[]; today: string; onClose: () => void; onDone: () => void;
}) {
  const [from, setFrom] = useState(today);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const one = orders.length === 1 ? orders[0] : null;

  const save = async () => {
    if (orders.length > 1 && !confirming) { setConfirming(true); return; }
    setBusy(true);
    try {
      const r = await resumeRegularOrders(businessId, orders.map((o) => o.id), from, note);
      const next = r.next[0]?.next;
      toast('Resumed', one && next ? `Next delivery ${dayLabel(next.day, today).toLowerCase()}: ${qtyText(next.quantity)} ${one.unit}` : `${r.resumed} resumed.`);
      onDone();
      onClose();
    } catch (e) {
      toast('Not resumed', toUserMessage(e, 'Could not resume. Check your connection.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet title={`Resume ${whoText(orders)}`} subtitle="The usual week carries on from this day. Nothing already recorded is made again."
      onClose={onClose}
      footer={<>
        <button className={secondaryBtn} onClick={onClose}>Cancel</button>
        <button className={primaryBtn} onClick={save} disabled={busy}><Play size={15} /> {confirming ? `Yes, resume ${orders.length} orders` : 'Resume'}</button>
      </>}>
      <Field label="Deliveries start again on"><TextInput type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} /></Field>
      {one && <p className="text-sm">{weekText(one.dayQty, one.unit)}</p>}
      {one && one.pauses.length > 0 && (
        <p className="text-xs text-app-text-muted">Pauses that end: {one.pauses.map((p) => pauseText(p)).join(', ')}</p>
      )}
      <Field label="Note (optional)"><TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
      {confirming && <p className="rounded-xl bg-amber-500/10 p-3 text-sm">This resumes {orders.length} orders. Tap again to confirm.</p>}
    </FormSheet>
  );
}

const ACTION_TEXT: Record<string, string> = {
  created: 'Set up', changed: 'Changed', change_asked: 'Customer asked', approved: 'Approved', declined: 'Declined',
  status: 'Status changed', paused: 'Paused', resumed: 'Resumed', pause_removed: 'Pause removed', removed: 'Removed',
};
const FIELD_TEXT: Record<string, string> = {
  product: 'Product', dayQty: 'Amounts', everyWeeks: 'How often', fulfilment: 'Delivery', address: 'Deliver to',
  note: 'Instructions', startsOn: 'First day', endsOn: 'Last day', asked: 'Asked for',
};

function changeValue(key: string, v: unknown): string {
  if (v == null || v === '') return '—';
  if (key === 'dayQty' && Array.isArray(v)) return weekText(v.map(Number));
  if (key === 'everyWeeks') return Number(v) <= 1 ? 'every week' : `every ${v} weeks`;
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/** An order's live pauses (each can be removed) and its full history. */
export function HistorySheet({ businessId, order, today, canEdit, onClose, onDone }: {
  businessId: string; order: RegularOrder; today: string; canEdit: boolean; onClose: () => void; onDone: () => void;
}) {
  const [rows, setRows] = useState<RegularHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      setRows(await loadRegularHistory(businessId, order.id));
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the history.'));
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [order.id]);

  const removePause = async (id: string) => {
    try {
      await removeRegularPause(businessId, id, '');
      toast('Pause removed', 'Those days are due again.');
      onDone();
      onClose();
    } catch (e) {
      toast('Not removed', toUserMessage(e, 'Could not remove the pause.'), 'error');
    }
  };

  return (
    <FormSheet title={`${order.customerName}   ${order.productName}`} subtitle="Pauses and history" onClose={onClose}>
      {order.pauses.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="text-xs font-semibold text-app-text-muted">Pauses</h4>
          {order.pauses.map((p) => (
            <div key={p.id} className="flex items-center gap-2 rounded-xl bg-app-bg px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {pauseText(p)}{p.reason ? <span className="text-app-text-muted">   {p.reason}</span> : null}
                <span className="block text-xs text-app-text-muted">by {p.by}{p.startsOn <= today ? '   running now' : ''}</span>
              </span>
              {canEdit && <button type="button" className={`${secondaryBtn} py-1.5`} onClick={() => void removePause(p.id)}>Remove</button>}
            </div>
          ))}
        </section>
      )}
      <h4 className="text-xs font-semibold text-app-text-muted">History</h4>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!rows && !error && <Loader />}
      {rows?.length === 0 && <p className="text-sm text-app-text-muted">Nothing recorded yet.</p>}
      <ol className="space-y-2">
        {rows?.map((h) => (
          <li key={h.id} className="rounded-xl ring-1 ring-app-border px-3 py-2 text-sm">
            <p className="font-medium">{ACTION_TEXT[h.action] ?? h.action}
              {h.pauseFrom && <span className="font-normal">   {pauseText({ startsOn: h.pauseFrom, endsOn: h.pauseTo })}</span>}
              {h.action === 'paused' && <span className="font-normal text-app-text-muted">   {h.autoResume ? 'resumes by itself' : 'until resumed'}</span>}
            </p>
            <p className="text-xs text-app-text-muted">
              {h.by}   {new Date(h.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}
              {h.oldStatus && h.newStatus && h.oldStatus !== h.newStatus ? `   ${h.oldStatus} → ${h.newStatus}` : ''}
            </p>
            {h.reason && <p className="text-xs">Reason: {h.reason}</p>}
            {h.action !== 'created' && Object.entries(h.changes || {})
              .filter(([k, v]) => FIELD_TEXT[k] && v && typeof v === 'object' && 'to' in (v as object))
              .map(([k, v]) => (
                <p key={k} className="text-xs">{FIELD_TEXT[k]}: {changeValue(k, (v as { from: unknown }).from)} → {changeValue(k, (v as { to: unknown }).to)}</p>
              ))}
          </li>
        ))}
      </ol>
    </FormSheet>
  );
}
