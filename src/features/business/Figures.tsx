// src/features/business/Figures.tsx
// Aligned rows for the Business screen: a label on the left, its value on the right, and a bill
// line by line with its total. Used wherever a plan, a bill or a payment is shown.
import type { ReactNode } from 'react';
import { formatMoney } from '../../utils/money';
import type { BillLine } from '../../utils/subscription';

export type FigureRow = readonly [label: string, value: ReactNode, strong?: boolean];

/** Label and value rows; a row with no value is left out. */
export function Figures({ rows }: { rows: ReadonlyArray<FigureRow> }) {
  return (
    <dl className="text-[13px] divide-y divide-app-border/60">
      {rows.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value, strong]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-app-text-muted">{label}</dt>
          <dd className={`min-w-0 text-right tabular-nums text-app-text break-words ${strong ? 'font-semibold' : ''}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What a bill is made of, then (with a fee) the fee, then the total. */
export function BillLines({ lines, fee = 0, total, totalLabel = 'Total' }: {
  lines: ReadonlyArray<BillLine>;
  fee?: number;
  total: number;
  totalLabel?: string;
}) {
  return (
    <div className="text-[13px] tabular-nums">
      {lines.map((l, i) => (
        <div key={`${i}-${l.label}`} className="flex items-baseline justify-between gap-4 py-1.5">
          <span className="min-w-0 text-app-text">{l.label}</span>
          <span className="shrink-0 text-app-text">{formatMoney(Number(l.amount))}</span>
        </div>
      ))}
      {fee > 0 ? (
        <div className="flex items-baseline justify-between gap-4 py-1.5 text-app-text-muted">
          <span>Payment fee</span>
          <span className="shrink-0">{formatMoney(fee)}</span>
        </div>
      ) : null}
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-app-border pt-2 font-semibold text-app-text">
        <span>{totalLabel}</span>
        <span className="shrink-0 text-[15px]">{formatMoney(total)}</span>
      </div>
    </div>
  );
}
