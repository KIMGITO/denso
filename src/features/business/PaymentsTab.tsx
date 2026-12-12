// src/features/business/PaymentsTab.tsx
// Business > Payments (the company owner): anything to pay now, then every payment made to us.
// Each opens to its breakdown, the dates it covers and a PDF receipt (the one emailed).
import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Download } from 'lucide-react';
import CheckoutPanel from '../../components/checkout/CheckoutPanel';
import { functionError, type ChargeView } from '../../components/checkout/usePlatformCheckout';
import { FormSheet } from '../../components/shared/FormSheet';
import { Loader } from '../../components/shared/Loader';
import { fileService } from '../../core/native/FileService';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { formatMoney } from '../../utils/money';
import { billDay, coversText, type PaymentRecord } from '../../utils/subscription';
import { btnMain, btnQuiet, card } from '../console/common';
import { BillLines, Figures } from './Figures';

const SHOW_FIRST = 10;
const PDF_TYPE = 'application/pdf';

/** Saves one receipt as a PDF, drawn by the server so it matches the email. */
export async function downloadReceipt(paymentId: string): Promise<void> {
  const { data, error } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'receipt', paymentId } });
  if (error) throw new Error(await functionError(error));
  const { pdf, filename } = data as { pdf: string; filename: string };
  const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
  await fileService.saveFile(filename, new Blob([bytes], { type: PDF_TYPE }), PDF_TYPE);
}

const STATUS: Readonly<Record<PaymentRecord['status'], { text: string; tone: string }>> = {
  paid: { text: 'Paid', tone: 'text-emerald-600' },
  waiting: { text: 'Being checked', tone: 'text-amber-600' },
  void: { text: 'Void', tone: 'text-red-600' },
};

/** One payment in full. Also used by the Console. */
export function PaymentDetails({ payment: p }: { payment: PaymentRecord }) {
  return (
    <div className="space-y-4">
      <Figures
        rows={[
          ['Status', <span key="s" className={`font-semibold ${STATUS[p.status].tone}`}>{STATUS[p.status].text}</span>],
          ['Receipt', p.number],
          ['Paid on', billDay(p.paid_on)],
          ['From', p.period_from && p.period_to ? billDay(p.period_from) : '', true],
          ['To', p.period_from && p.period_to ? billDay(p.period_to) : '', true],
          ['Paid by', p.method],
          ['Code', p.reference ?? ''],
          ['Received by', p.received_by ?? ''],
          ['Why void', p.void_reason ?? ''],
        ]}
      />
      <div className="rounded-xl bg-app-bg p-3">
        <BillLines lines={p.lines} fee={Number(p.fee)} total={Number(p.total)} />
        {p.addons_recorded ? null : <p className="mt-2 text-xs text-app-text-muted">Add-ons not recorded.</p>}
      </div>
    </div>
  );
}

/** The list of payments: what, dates, amount. */
export function PaymentRows({ payments, onOpen }: { payments: PaymentRecord[]; onOpen: (p: PaymentRecord) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? payments : payments.slice(0, SHOW_FIRST);
  return (
    <>
      <ul className="divide-y divide-app-border/60">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen(p)} className="flex w-full items-center gap-3 py-3 text-left cursor-pointer">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{p.title}</span>
                <span className="block text-xs tabular-nums text-app-text-muted">{coversText(p.period_from, p.period_to) || billDay(p.paid_on)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-[13px] font-semibold tabular-nums ${p.status === 'void' ? 'line-through text-app-text-muted' : ''}`}>{formatMoney(Number(p.total))}</span>
                <span className={`block text-xs ${p.status === 'paid' ? 'text-app-text-muted' : STATUS[p.status].tone}`}>
                  {p.status === 'paid' ? billDay(p.paid_on) : STATUS[p.status].text}
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-app-text-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {payments.length > shown.length ? (
        <button type="button" className={btnQuiet} onClick={() => setAll(true)}>Show all {payments.length}</button>
      ) : null}
    </>
  );
}

export default function PaymentsTab({ tenantId, reloadKey, onPaid }: { tenantId: string; reloadKey: number; onPaid: () => void }) {
  const toast = useNotificationStore((s) => s.showToast);
  const [payments, setPayments] = useState<PaymentRecord[] | null>(null);
  const [due, setDue] = useState<ChargeView[]>([]);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<PaymentRecord | null>(null);
  const [paying, setPaying] = useState<ChargeView | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const [history, charges] = await Promise.all([
      sb.rpc('owner_payments', { p_tenant_id: tenantId }),
      sb.rpc('my_platform_charges', { p_tenant_id: tenantId }),
    ]);
    setFailed(!!history.error);
    if (!history.error) setPayments(history.data as PaymentRecord[]);
    // Plans and add-ons are paid for on their own tabs; only what we billed is due here.
    setDue(((charges.data as ChargeView[]) ?? []).filter((c) => c.kind === 'maintenance' && c.status === 'open'));
  }, [tenantId]);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const save = async (p: PaymentRecord) => {
    setSaving(true);
    try {
      await downloadReceipt(p.id);
      toast('Receipt saved', `${p.number}.pdf`, undefined, 'success');
    } catch (e) {
      toast('Receipt', e instanceof Error ? e.message : 'Could not get the receipt.', undefined, 'error');
    }
    setSaving(false);
  };

  return (
    <div className="space-y-4">
      {due.length > 0 ? (
        <section className={card}>
          <h3 className="text-sm font-semibold">To pay</h3>
          <ul className="divide-y divide-app-border/60">
            {due.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1 text-[13px] font-medium">{c.note ?? 'Maintenance'}</span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums">{formatMoney(Number(c.remaining))}</span>
                <button type="button" className={btnMain} onClick={() => setPaying(c)}>Pay</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={`${card} space-y-1`}>
        <h3 className="text-sm font-semibold">Payment history</h3>
        {payments === null && !failed ? <Loader /> : null}
        {failed ? <button type="button" className={btnQuiet} onClick={() => void load()}>Could not load. Try again</button> : null}
        {payments?.length === 0 ? <p className="text-[13px] text-app-text-muted">No payments yet.</p> : null}
        {payments ? <PaymentRows payments={payments} onOpen={setOpen} /> : null}
      </section>

      {open ? (
        <FormSheet
          title={open.title}
          onClose={() => setOpen(null)}
          footer={open.status === 'paid' ? (
            <button type="button" className={`${btnMain} w-full`} disabled={saving} onClick={() => void save(open)}>
              <Download size={14} aria-hidden /> {saving ? 'Getting it…' : 'Download receipt'}
            </button>
          ) : undefined}
        >
          <PaymentDetails payment={open} />
        </FormSheet>
      ) : null}
      {paying ? (
        <FormSheet title={paying.note ?? 'Maintenance'} onClose={() => setPaying(null)}>
          <CheckoutPanel charge={paying} onPaid={() => { void load(); onPaid(); }} paidText="Paid. We confirm it by email." />
        </FormSheet>
      ) : null}
    </div>
  );
}
