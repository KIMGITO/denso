// src/components/plan/UnfinishedWork.tsx
// Home: work started under an add-on this branch no longer has (addon_open_work, 20261231055).
// An add-on decides what can be started; finishing, paying, cancelling and stopping what already
// exists works on every plan, so nothing is left stuck. Hidden when there is nothing open.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { useAppStore } from '../../stores/appStore';
import { useBusinessStore } from '../../stores/businessStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { usePlan } from '../../stores/planStore';
import { usePaymentMethods } from '../../hooks/usePaymentMethods';
import { formatMoney, roundMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { FormSheet, Field, primaryBtn, secondaryBtn, dangerBtn } from '../shared/FormSheet';
import { NumberInput, TextInput } from '../shared/Input';
import { Segmented } from '../shared/Choice';
import type { MoneyMethod } from '../../types';

export interface OpenWork {
  kind: 'bill_open' | 'purchase_receive' | 'purchase_bill' | 'transfer_in' | 'transfer_out' | 'batch' | 'regular_order' | 'online_order';
  id: string;
  module: string;
  business_id: string;
  branch: string;
  title: string;
  detail: string;
  amount?: number;
  status?: string;
  fulfilment?: string;
  lines?: Array<{ itemId: string; received: number }>;
  return_items?: Array<{ productId: string; returnQty: number }>;
}

/** The next step of a paid online order (same order as staff_update_online_order allows). */
export function nextOnlineStep(o: Pick<OpenWork, 'status' | 'fulfilment'>): { status: string; label: string } | null {
  if (o.status === 'paid') return { status: 'preparing', label: 'Start preparing' };
  if (o.status === 'preparing') {
    return o.fulfilment === 'delivery'
      ? { status: 'out_for_delivery', label: 'Out for delivery' }
      : { status: 'ready_for_pickup', label: 'Ready for pickup' };
  }
  if (o.status === 'out_for_delivery' || o.status === 'ready_for_pickup') return { status: 'completed', label: 'Completed' };
  return null;
}

type Sheet = { row: OpenWork; action: 'pay' | 'void' | 'cancel' | 'stop' } | null;

export default function UnfinishedWork() {
  const { currentEmployee } = useAppStore();
  const { activeBusinessId } = useBusinessStore();
  const plan = usePlan();
  const toast = useNotificationStore((s) => s.showToast);
  const methods = usePaymentMethods();
  const [rows, setRows] = useState<OpenWork[]>([]);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [method, setMethod] = useState<MoneyMethod>('Cash');
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState('');
  const me = currentEmployee?.name ?? 'Staff';

  const load = useCallback(async () => {
    if (!activeBusinessId) return;
    const { data, error } = await getSupabase().rpc('addon_open_work', { p_business_id: activeBusinessId });
    // A failed load keeps the last list: this card is a prompt, the records stay where they are.
    if (!error) setRows(Array.isArray(data) ? (data as OpenWork[]) : []);
  }, [activeBusinessId]);

  // The plan changing (an add-on bought or stopped) changes what counts as unfinished.
  const modulesKey = plan?.modules.join(',') ?? '';
  useEffect(() => { void load(); }, [load, modulesKey]);

  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    const { error } = await getSupabase().rpc(fn, args);
    setBusy(false);
    if (error) {
      toast('Not saved', toUserMessage(error, 'Could not finish that.'), undefined, 'error');
      return false;
    }
    toast('Done', done, undefined, 'success');
    setSheet(null);
    void load();
    return true;
  };

  const open = (row: OpenWork, action: NonNullable<Sheet>['action']) => {
    setMethod(methods[0] ?? 'Cash');
    setAmount(roundMoney(Number(row.amount) || 0));
    setReason('');
    setSheet({ row, action });
  };

  if (rows.length === 0) return null;

  const buttonsFor: Record<OpenWork['kind'], (r: OpenWork) => ReactNode> = {
    bill_open: (r) => <>
      <button type="button" className={primaryBtn} disabled={busy} onClick={() => open(r, 'pay')}>Pay</button>
      <button type="button" className={secondaryBtn} disabled={busy} onClick={() => open(r, 'void')}>Void</button>
    </>,
    purchase_receive: (r) => <button type="button" className={primaryBtn} disabled={busy}
      onClick={() => void run('receive_purchase_lines', { p_purchase_id: r.id, p_lines: r.lines ?? [], p_note: null, p_update_cost: false }, 'Received into stock.')}>Receive all</button>,
    purchase_bill: (r) => <button type="button" className={primaryBtn} disabled={busy}
      onClick={() => void run('create_supplier_bill', { p_business_id: r.business_id, p_doc: { purchaseId: r.id, subtotal: roundMoney(Number(r.amount) || 0) } }, 'Bill recorded.')}>Record bill</button>,
    transfer_in: (r) => <button type="button" className={primaryBtn} disabled={busy}
      onClick={() => void run('receive_stock_transfer', { p_transfer_id: r.id, p_lines: [], p_note: null }, 'Stock received.')}>Receive</button>,
    transfer_out: (r) => <button type="button" className={secondaryBtn} disabled={busy} onClick={() => open(r, 'cancel')}>Cancel</button>,
    batch: (r) => <>
      <button type="button" className={primaryBtn} disabled={busy}
        onClick={() => void run('fn_complete_production_batch', { p_batch_id: r.id, p_staff_name: me }, 'Batch completed.')}>Complete</button>
      <button type="button" className={secondaryBtn} disabled={busy} onClick={() => open(r, 'cancel')}>Cancel</button>
    </>,
    regular_order: (r) => <button type="button" className={secondaryBtn} disabled={busy} onClick={() => open(r, 'stop')}>Stop</button>,
    online_order: (r) => {
      const next = nextOnlineStep(r);
      return next ? <button type="button" className={primaryBtn} disabled={busy}
        onClick={() => void run('staff_update_online_order', { p_order_id: r.id, p_status: next.status }, `Order: ${next.label.toLowerCase()}.`)}>{next.label}</button> : null;
    },
  };
  const buttons = (r: OpenWork) => buttonsFor[r.kind]?.(r) ?? null;

  const confirm = () => {
    if (!sheet) return;
    const { row, action } = sheet;
    if (action === 'pay') {
      if (amount <= 0) {
        toast('Check the amount', 'Enter what was paid.', undefined, 'info');
        return;
      }
      void run('record_bill_payment', { p_bill_id: row.id, p_amount: roundMoney(amount), p_method: method }, `${formatMoney(amount)} paid by ${method}.`);
    } else if (action === 'void') {
      if (!reason.trim()) return toast('Give a reason', 'Say why the bill is wrong.', undefined, 'info');
      void run('void_supplier_bill', { p_id: row.id, p_reason: reason.trim() }, 'Bill voided.');
    } else if (action === 'cancel' && row.kind === 'transfer_out') {
      if (!reason.trim()) return toast('Give a reason', 'Say why it is cancelled.', undefined, 'info');
      void run('cancel_stock_transfer', { p_transfer_id: row.id, p_reason: reason.trim() }, 'Transfer cancelled. The stock is back.');
    } else if (action === 'cancel' && row.kind === 'batch') {
      void run('fn_cancel_production_batch', { p_batch_id: row.id, p_staff_name: me, p_return_items: row.return_items ?? [] }, 'Batch cancelled. The ingredients are back in stock.');
    } else if (action === 'stop') {
      void run('remove_regular_order', { p_business_id: row.business_id, p_id: row.id }, 'Regular order stopped.');
    }
  };

  const sheetTitle = sheet
    ? { pay: 'Pay the supplier', void: 'Void the bill', cancel: 'Cancel', stop: 'Stop the regular order' }[sheet.action]
    : '';

  return (
    <section className="mb-4 rounded-2xl border border-amber-500/40 bg-app-card p-4" aria-label="Still open">
      <h2 className="text-sm font-semibold">Still open</h2>
      <p className="text-xs text-app-text-muted">From add-ons this branch no longer has. You can finish them here.</p>
      <ul className="mt-2 divide-y divide-app-border/60">
        {rows.map((r) => (
          <li key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{r.title}</p>
              <p className="text-xs text-app-text-muted">
                {r.detail}{r.amount != null ? ` · ${formatMoney(Number(r.amount))}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">{buttons(r)}</div>
          </li>
        ))}
      </ul>

      {sheet ? (
        <FormSheet
          title={sheetTitle}
          subtitle={sheet.row.title}
          onClose={() => setSheet(null)}
          footer={<>
            <button type="button" className={secondaryBtn} onClick={() => setSheet(null)}>Back</button>
            <button type="button" className={sheet.action === 'pay' ? primaryBtn : dangerBtn} disabled={busy} onClick={confirm}>
              {sheet.action === 'pay' ? 'Pay' : sheetTitle}
            </button>
          </>}
        >
          {sheet.action === 'pay' ? (
            <>
              <Field label="Amount">
                <NumberInput prefix="KSh" decimals={2} value={amount === 0 ? '' : amount} placeholder="0.00" onChange={(v) => setAmount(v ?? 0)} />
              </Field>
              <Field label="Paid how">
                <Segmented<MoneyMethod> size="sm" ariaLabel="Paid how" value={method} onChange={setMethod}
                  options={methods.map((m) => ({ id: m, label: m }))} />
              </Field>
            </>
          ) : null}
          {sheet.action === 'void' || (sheet.action === 'cancel' && sheet.row.kind === 'transfer_out') ? (
            <Field label="Reason">
              <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice" />
            </Field>
          ) : null}
          {sheet.action === 'cancel' && sheet.row.kind === 'batch' ? (
            <p className="text-[13px]">The ingredients go back into stock.</p>
          ) : null}
          {sheet.action === 'stop' ? (
            <p className="text-[13px]">No more deliveries or reminders for this order.</p>
          ) : null}
        </FormSheet>
      ) : null}
    </section>
  );
}
