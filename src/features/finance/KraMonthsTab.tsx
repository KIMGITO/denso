// src/features/finance/KraMonthsTab.tsx
// Finance → KRA: the monthly KRA file. One row per month (this month first): sales, credit notes,
// VAT or Turnover Tax, and its file. This month moves as sales come in (Realtime on kra_tax_lines).
// A month that has ended can be marked submitted, which keeps its file and freezes its figures
// (kra-month-file, kra_submit_month); the owner can reopen it with a reason.
import { useCallback, useEffect, useState } from 'react';
import { Download, Lock, RotateCcw, Unlock } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { kraMonthService, useTaxProfile, type KraMonthStatus, type KraMonthTotals } from '../../services/kra/kraService';
import { canSubmitMonth, currentKraMonth, kraMonthLabel, recentKraMonths } from '../../services/kra/kraMonths';
import { saveToDevice } from '../../core/native/FileService';
import { useBusinessStore } from '../../stores/businessStore';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { hasRolePermission } from '../../utils/permissions';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { appDialog } from '../../components/AppDialog';
import { FormSheet, primaryBtn, secondaryBtn } from '../../components/shared/FormSheet';
import { TextArea } from '../../components/shared/Input';
import { Loader } from '../../components/shared/Loader';
import { onCatchUp } from '../../services/realtimeHub';

/** How many months the list shows. */
const MONTHS_SHOWN = 12;
const MIN_REASON = 5;

type Row = { month: string; totals: KraMonthTotals | null; status: KraMonthStatus | null };

function MonthRow({ row, vat, canManage, busy, onDownload, onSubmit, onReopen }: {
  row: Row; vat: boolean; canManage: boolean; busy: boolean;
  onDownload: () => void; onSubmit: () => void; onReopen: () => void;
}) {
  const t = row.totals;
  const submitted = row.status?.status === 'submitted';
  const isCurrent = row.month === currentKraMonth();
  return (
    <li className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-app-text flex items-center gap-2">
          {kraMonthLabel(row.month)}
          {isCurrent && <span className="text-[11px] font-medium text-app-text-muted">so far</span>}
          {submitted && <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"><Lock size={11} />Submitted</span>}
        </p>
        {t ? (
          <p className="text-xs text-app-text-muted mt-0.5 tabular-nums">
            {t.sales_count} sales {formatMoney(t.sales_total)}
            {t.credit_notes_count > 0 && `   ${t.credit_notes_count} credit notes ${formatMoney(t.credit_notes_total)}`}
            {vat ? `   VAT ${formatMoney(t.vat_total)}` : `   Turnover Tax ${formatMoney(t.tot_due)}`}
            {t.late_count > 0 && `   ${t.late_count} late lines from earlier months`}
          </p>
        ) : (
          <p className="text-xs text-app-text-muted mt-0.5">Working out…</p>
        )}
        {submitted && row.status?.submittedAt && (
          <p className="text-[11px] text-app-text-muted mt-0.5">Submitted {new Date(row.status.submittedAt).toLocaleDateString('en-GB')}</p>
        )}
      </div>
      <div className="flex gap-2 shrink-0">
        <button type="button" onClick={onDownload} disabled={busy} className={`${secondaryBtn} inline-flex items-center gap-1.5`}>
          {busy ? <Loader size="inline" px={14} /> : <Download size={14} />}Download
        </button>
        {canManage && !submitted && canSubmitMonth(row.month) && (t?.sales_count ?? 0) + (t?.credit_notes_count ?? 0) > 0 && (
          <button type="button" onClick={onSubmit} disabled={busy} className={`${primaryBtn} inline-flex items-center gap-1.5`}>
            <Lock size={14} />Mark as submitted
          </button>
        )}
        {canManage && submitted && (
          <button type="button" onClick={onReopen} disabled={busy} className={`${secondaryBtn} inline-flex items-center gap-1.5`}>
            <Unlock size={14} />Reopen
          </button>
        )}
      </div>
    </li>
  );
}

export default function KraMonthsTab() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const role = useAuthStore((s) => s.currentEmployee?.role) || 'Guest';
  const showToast = useNotificationStore((s) => s.showToast);
  const profile = useTaxProfile(businessId);
  const canManage = hasRolePermission(role, 'kra.manage');
  const [rows, setRows] = useState<Row[]>(() => recentKraMonths(MONTHS_SHOWN).map((month) => ({ month, totals: null, status: null })));
  const [busy, setBusy] = useState<string | null>(null);
  const [reopening, setReopening] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (only?: string) => {
    if (!businessId) return;
    setError(null);
    try {
      const months = only ? [only] : recentKraMonths(MONTHS_SHOWN);
      const [statuses, totals] = await Promise.all([
        kraMonthService.statuses(businessId),
        Promise.all(months.map((m) => kraMonthService.totals(businessId, m))),
      ]);
      const byMonth = Object.fromEntries(months.map((m, i) => [m, totals[i]]));
      setRows((prev) => prev.map((r) => ({ ...r, totals: byMonth[r.month] ?? r.totals, status: statuses[r.month] ?? null })));
    } catch (err) {
      setError(toUserMessage(err, 'Could not load the KRA months. Check your connection.'));
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  // This month moves as sales, refunds and late lines come in.
  useEffect(() => {
    if (!businessId) return;
    const channel = getSupabase()
      .channel(`kra-lines-${businessId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'kra_tax_lines', filter: `business_id=eq.${businessId}` },
        () => void load(currentKraMonth()))
      .subscribe();
    const stopCatchUp = onCatchUp(() => void load(currentKraMonth()));
    return () => {
      stopCatchUp();
      void getSupabase().removeChannel(channel);
    };
  }, [businessId, load]);

  const run = async (month: string, work: () => Promise<void>) => {
    setBusy(month);
    try {
      await work();
    } catch (err) {
      showToast('KRA', toUserMessage(err, 'That did not work. Try again.'), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };
  const download = (month: string) => run(month, async () => {
    const file = await kraMonthService.download(businessId!, month);
    await saveToDevice(file.blob, file.name);
  });
  const submit = (month: string) => run(month, async () => {
    const ok = await appDialog.confirm({
      title: `Mark ${kraMonthLabel(month)} as submitted?`,
      message: 'Its file is kept and its figures no longer change. A sale that reaches it later goes on next month\'s Corrections sheet.',
      confirmLabel: 'Mark as submitted',
    });
    if (!ok) return;
    const file = await kraMonthService.submit(businessId!, month);
    await saveToDevice(file.blob, file.name);
    await load();
  });
  const reopen = (month: string) => run(month, async () => {
    await kraMonthService.reopen(businessId!, month, reason.trim());
    setReopening(null);
    setReason('');
    await load();
  });

  if (!businessId) return null;
  const vat = profile?.vatRegistered === true;
  return (
    <div className="bg-app-card border border-app-border rounded-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-app-text">KRA monthly file</h3>
          <p className="text-xs text-app-text-muted mt-0.5">
            Download at month end, file {vat ? 'VAT' : 'Turnover Tax'} on iTax, mark submitted.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="p-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer" title="Refresh" aria-label="Refresh">
          <RotateCcw size={16} />
        </button>
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400 mt-3">{error}</p>}
      <ul className="mt-2 divide-y divide-app-border">
        {rows.map((r) => (
          <MonthRow key={r.month} row={r} vat={vat} canManage={canManage} busy={busy === r.month}
            onDownload={() => void download(r.month)} onSubmit={() => void submit(r.month)} onReopen={() => setReopening(r.month)} />
        ))}
      </ul>
      {reopening && (
        <FormSheet title={`Reopen ${kraMonthLabel(reopening)}?`} subtitle="Say why. It is kept in the audit log." onClose={() => setReopening(null)}
          footer={
            <button type="button" className={primaryBtn} disabled={reason.trim().length < MIN_REASON || busy !== null} onClick={() => void reopen(reopening)}>
              Reopen
            </button>
          }>
          <TextArea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="For example: filed the wrong month" />
        </FormSheet>
      )}
    </div>
  );
}
