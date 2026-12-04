// Regular Orders → Manage: one card per order (no squeezed table), with who, what, how much,
// which days, where, the next delivery and the state, and the actions Change, Pause/Resume and
// History. Filters for running, paused, coming back, needing attention and ended; tick several
// orders for a bulk pause or resume (asks to confirm and touches only the ticked orders).
import React, { useMemo, useState } from 'react';
import { CalendarClock, History, MapPin, Pause, Pencil, Play } from 'lucide-react';
import { Segmented } from '../shared/Choice';
import { SearchInput } from '../shared/Input';
import { Checkbox } from '../shared/Checkbox';
import { primaryBtn } from '../shared/FormSheet';
import { formatCurrency } from '../../utils/helpers';
import {
  dayLabel, everyText, needsDecision, orderState, pauseText, qtyText, weekText, ORDER_STATE_LABEL,
  type OrderState, type RegularOrder,
} from '../../services/regularOrders';

export type ListFilter = 'active' | 'paused' | 'resuming' | 'attention' | 'ended';

const STATE_CHIP: Record<OrderState, string> = {
  running: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  paused: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  paused_until: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  requested: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  ended: 'bg-app-bg text-app-text-muted',
  declined: 'bg-app-bg text-app-text-muted',
};

/** Needs someone to act: the customer asked for something, or a running order has nothing coming. */
const needsAttention = (o: RegularOrder, state: OrderState) =>
  needsDecision(o) || (state === 'running' && !o.next);

const MATCH: Record<ListFilter, (o: RegularOrder, s: OrderState) => boolean> = {
  active: (_o, s) => s === 'running',
  paused: (_o, s) => s === 'paused' || s === 'paused_until',
  resuming: (o, s) => s === 'paused_until' || (s === 'running' && o.pauses.length > 0),
  attention: (o, s) => needsAttention(o, s),
  ended: (_o, s) => s === 'ended' || s === 'declined',
};

// Row actions: one line, each its own colour.
const ACT = 'shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50';
const NEUTRAL = 'bg-app-bg text-app-text ring-1 ring-app-border hover:bg-app-card';
const BLUE = 'bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25';
const AMBER = 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25';
const GREEN = 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25';

export function RegularOrderList({ orders, today, canEdit, canApprove, onEdit, onDecide, onPause, onResume, onHistory }: {
  orders: RegularOrder[];
  today: string;
  canEdit: boolean;
  canApprove: boolean;
  onEdit: (o: RegularOrder) => void;
  onDecide: (o: RegularOrder) => void;
  onPause: (os: RegularOrder[]) => void;
  onResume: (os: RegularOrder[]) => void;
  onHistory: (o: RegularOrder) => void;
}) {
  const [filter, setFilter] = useState<ListFilter>('active');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const withState = useMemo(() => orders.map((o) => ({ o, s: orderState(o, today) })), [orders, today]);
  const counts = useMemo(
    () => Object.fromEntries((Object.keys(MATCH) as ListFilter[]).map((f) => [f, withState.filter(({ o, s }) => MATCH[f](o, s)).length])) as Record<ListFilter, number>,
    [withState],
  );
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    return withState.filter(({ o, s }) => MATCH[filter](o, s)
      && (!words || `${o.customerName} ${o.customerPhone ?? ''} ${o.productName} ${o.address ?? ''}`.toLowerCase().includes(words)));
  }, [withState, filter, q]);

  const chosen = orders.filter((o) => picked.has(o.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const changeFilter = (f: ListFilter) => { setFilter(f); setPicked(new Set()); };

  return (
    <div className="space-y-3">
      <SearchInput value={q} onChange={setQ} placeholder="Customer, phone, product or place" />
      <div className="overflow-x-auto -mx-4 px-4">
        <Segmented<ListFilter>
          options={[
            { id: 'active', label: `Running ${counts.active}` },
            { id: 'paused', label: `Paused ${counts.paused}` },
            { id: 'resuming', label: `Coming back ${counts.resuming}` },
            { id: 'attention', label: `Needs you ${counts.attention}` },
            { id: 'ended', label: `Ended ${counts.ended}` },
          ]}
          value={filter} onChange={changeFilter} size="sm" ariaLabel="Which orders" className="w-max"
        />
      </div>

      {canEdit && chosen.length > 0 && (
        <div className="sticky top-0 z-10 flex flex-nowrap items-center gap-1.5 rounded-2xl bg-app-card ring-1 ring-amber-500/50 p-2 shadow-sm">
          <span className="text-sm font-semibold flex-1 min-w-0 truncate" aria-label={`${chosen.length} orders ticked`}>{chosen.length}</span>
          <button className={`${ACT} ${NEUTRAL}`} onClick={() => setPicked(new Set())}>Clear</button>
          <button className={`${ACT} ${GREEN}`} onClick={() => onResume(chosen)}><Play size={14} /> Resume</button>
          <button className={`${ACT} ${AMBER}`} onClick={() => onPause(chosen)}><Pause size={14} /> Pause</button>
        </div>
      )}

      {shown.length === 0 && <p className="rounded-2xl bg-app-card ring-1 ring-app-border p-4 text-sm text-app-text-muted">No orders here.</p>}
      <ul className="space-y-2">
        {shown.map(({ o, s }) => {
          const paused = s === 'paused' || s === 'paused_until';
          const live = s === 'running' || paused;
          return (
            <li key={o.id} className={`rounded-2xl ring-1 bg-app-card p-3 ${paused ? 'ring-sky-500/40' : 'ring-app-border'}`}>
              <div className="flex items-start gap-2">
                {canEdit && live && <Checkbox checked={picked.has(o.id)} onChange={() => toggle(o.id)} ariaLabel={`Choose ${o.customerName}`} className="mt-0.5" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold truncate">{o.customerName}</p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATE_CHIP[s]}`}>
                      {o.pendingDayQty ? 'Change asked' : ORDER_STATE_LABEL[s]}
                    </span>
                  </div>
                  <p className="text-sm">{o.productName} <span className="text-app-text-muted">  {weekText(o.dayQty, o.unit)}</span></p>
                  <p className="text-xs text-app-text-muted">{everyText(o.everyWeeks)}   {o.fulfilment === 'pickup' ? 'They collect' : 'We deliver'}
                    {o.debtBalance > 0 && <span className="text-red-600">   owes {formatCurrency(o.debtBalance)}</span>}
                  </p>
                  {o.fulfilment === 'delivery' && o.address && (
                    <p className="text-xs text-app-text-muted truncate"><MapPin size={11} className="inline -mt-0.5" /> {o.address}</p>
                  )}
                  {paused && (
                    <p className="mt-1 text-xs font-medium text-sky-700 dark:text-sky-400">
                      {o.resumesOn ? `Paused until ${dayLabel(o.resumesOn, today).toLowerCase()} (comes back by itself)` : 'Paused until someone resumes it'}
                      {o.pauses[0]?.reason ? `   ${o.pauses[0].reason}` : ''}
                    </p>
                  )}
                  {!paused && o.pauses.length > 0 && (
                    <p className="mt-1 text-xs text-sky-700 dark:text-sky-400">Pause coming: {o.pauses.map((p) => pauseText(p)).join(', ')}</p>
                  )}
                  {live && (
                    <p className="mt-1 text-xs"><CalendarClock size={11} className="inline -mt-0.5" /> Next:{' '}
                      {o.next ? `${dayLabel(o.next.day, today)}, ${qtyText(o.next.quantity)}${o.unit ? ` ${o.unit}` : ''}` : <span className="text-amber-700 dark:text-amber-400">nothing in the next 4 months</span>}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-nowrap gap-1.5 justify-end overflow-x-auto scrollbar-none">
                <button className={`${ACT} ${NEUTRAL}`} onClick={() => onHistory(o)}><History size={14} /> History</button>
                {needsDecision(o) && canApprove && <button className={`${primaryBtn} py-1.5 shrink-0`} onClick={() => onDecide(o)}>Review</button>}
                {canEdit && !needsDecision(o) && s !== 'declined' && <button className={`${ACT} ${BLUE}`} onClick={() => onEdit(o)}><Pencil size={14} /> Change</button>}
                {canEdit && s === 'running' && <button className={`${ACT} ${AMBER}`} onClick={() => onPause([o])}><Pause size={14} /> Pause</button>}
                {canEdit && (paused || (s === 'running' && o.pauses.length > 0)) && (
                  <button className={`${ACT} ${GREEN}`} onClick={() => onResume([o])}><Play size={14} /> Resume</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default RegularOrderList;
