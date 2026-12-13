// One timeline of everything that happened on the account: sales, debt payments and
// wallet/ledger movements. The newest few show; "Show all" adds the filters.
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Receipt, RefreshCw, ShoppingBag, Wallet, HandCoins } from 'lucide-react';
import { FilterChips, Segmented, type ChoiceOption } from '../../components/shared/Choice';
import { CopyRef } from '../../components/shared/CopyRef';
import { formatMoney, formatQty } from '../../utils/money';
import { formatDate } from '../../utils/helpers';
import type { Transaction } from '../../types';
import { CARD } from './customerLook';
import { filterTimeline, type TimelineEvent, type TimelineKind, type TimelineRange, type TimelineTone } from './customerTimeline';
import type { LoadState } from './useCustomerDetail';
import { Loader } from '@/src/components/shared/Loader';

interface Props {
  events: TimelineEvent[];
  state: LoadState;
  onOpenReceipt: (tx: Transaction) => void;
}

const FIRST_SHOWN = 5;

type KindFilter = 'all' | TimelineKind;

const RANGES: ChoiceOption<TimelineRange>[] = [
  { id: 'all', label: 'All time' },
  { id: '7days', label: '7 days' },
  { id: '30days', label: '30 days' },
];

const TONE_TEXT: Record<TimelineTone, string> = {
  red: 'text-red-600 dark:text-red-400',
  green: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  neutral: 'text-app-text',
};

const KIND_ICON: Record<TimelineKind, React.ReactNode> = {
  sale: <ShoppingBag size={16} />,
  payment: <HandCoins size={16} />,
  wallet: <Wallet size={16} />,
};

function emptyText(state: LoadState, filtered: boolean): string {
  return filtered ? 'Nothing matches these filters.' : 'No activity yet.';
}

/** "5 Dec 2026, 14:05". */
const whenText = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${formatDate(iso)}, ${d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`;
};

function SaleItems({ tx, onOpenReceipt }: { tx: Transaction; onOpenReceipt: (tx: Transaction) => void }) {
  return (
    <div className="mt-2 ml-11 rounded-xl bg-app-bg p-3 text-sm space-y-1.5">
      {(tx.items ?? []).map((item, idx) => (
        <div key={`${item.product?.id ?? idx}`} className="flex justify-between gap-3">
          <span className="min-w-0 truncate">
            {item.product?.name || 'Item'} <span className="text-app-text-muted">× {formatQty(item.quantity)}</span>
          </span>
          <span className="tabular-nums shrink-0">{formatMoney((item.product?.price || 0) * item.quantity)}</span>
        </div>
      ))}
      <div className="pt-1.5 border-t border-app-border/60 flex flex-wrap gap-x-4 gap-y-1 text-xs text-app-text-muted">
        <span>Subtotal {formatMoney(tx.total)}</span>
        {tx.discount > 0 && <span>Discount -{formatMoney(tx.discount)}</span>}
        {tx.tax > 0 && <span>Tax {formatMoney(tx.tax)}</span>}
        {tx.isDelivery && <span>Delivery {formatMoney(tx.deliveryFee || 0)}</span>}
      </div>
      <div className="flex justify-end"><button type="button" onClick={() => onOpenReceipt(tx)} className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400 cursor-pointer">
        <Receipt size={15} /> Receipt
      </button></div>
    </div>
  );
}

export function ActivitySection({ events, state, onOpenReceipt }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [kind, setKind] = useState<KindFilter>('all');
  const [range, setRange] = useState<TimelineRange>('all');
  const [openSale, setOpenSale] = useState<string | null>(null);

  const kinds: ChoiceOption<KindFilter>[] = useMemo(
    () => [
      { id: 'all', label: 'All', count: events.length },
      { id: 'sale', label: 'Sales', count: events.filter((e) => e.kind === 'sale').length },
      { id: 'payment', label: 'Payments', count: events.filter((e) => e.kind === 'payment').length },
      { id: 'wallet', label: 'Wallet', count: events.filter((e) => e.kind === 'wallet').length },
    ],
    [events],
  );
  const filtered = showAll ? filterTimeline(events, kind, range, new Date()) : events.slice(0, FIRST_SHOWN);
  const filtersOn = kind !== 'all' || range !== 'all';

  return (
    <section id="customer-activity" className={`${CARD} scroll-mt-20`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-app-text">Activity</h3>
        {state === 'loading' && events.length > 0 && <Loader size="inline" />}
      </div>

      {showAll && (
        <div className="mt-3 space-y-2">
          <FilterChips options={kinds} value={kind} onChange={setKind} ariaLabel="Show" />
          <Segmented options={RANGES} value={range} onChange={setRange} ariaLabel="When" />
        </div>
      )}

      {filtered.length === 0 && state === 'loading' ? (
        <Loader />
      ) : filtered.length === 0 ? (
        <p className="mt-3 text-sm text-app-text-muted">{emptyText(state, filtersOn && showAll)}</p>
      ) : (
        <ul className="mt-2 divide-y divide-app-border/60">
          {filtered.map((e) => {
            const open = e.kind === 'sale' && openSale === e.id;
            return (
              <li key={e.id} className="py-3">
                <div className="flex items-start gap-3">
                  <span className="size-8 rounded-xl bg-app-bg text-app-text-muted grid place-items-center shrink-0">{KIND_ICON[e.kind]}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium text-app-text truncate">{e.title}</span>
                      <span className={`text-sm font-semibold tabular-nums shrink-0 ${TONE_TEXT[e.tone]}`}>
                        {e.sign}
                        {formatMoney(e.amount)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-app-text-muted mt-0.5">
                      <span>{whenText(e.at)}</span>
                      {e.statusLabel && <span>· {e.statusLabel}</span>}
                      {e.subtitle && <span className="min-w-0 truncate">· {e.subtitle}</span>}
                      {e.id.startsWith('ledger-') && e.ref && <CopyRef value={e.ref} label="account entry" />}
                    </div>
                  </div>
                  {e.sale && (
                    <button
                      type="button"
                      onClick={() => setOpenSale(open ? null : e.id)}
                      aria-label={open ? 'Hide items' : 'Show items'}
                      className="p-2 -mr-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer"
                    >
                      {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                  )}
                </div>
                {open && e.sale && <SaleItems tx={e.sale} onOpenReceipt={onOpenReceipt} />}
              </li>
            );
          })}
        </ul>
      )}

      {!showAll && events.length > FIRST_SHOWN && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-1 w-full min-h-11 rounded-xl text-sm font-medium text-amber-700 dark:text-amber-400 hover:bg-app-bg cursor-pointer">
          Show all ({events.length})
        </button>
      )}
    </section>
  );
}

export default ActivitySection;
