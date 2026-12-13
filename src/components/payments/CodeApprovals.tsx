// A cashier's typed M-Pesa / Airtel code waiting for a manager (design 2026-12-13). Shown on any
// screen to people who may approve (payments.approve_code); the request also rings their phone.
// Approve only when the money is really in: the sale is then saved without the provider's record
// and stays "Not confirmed" in Sales Log until it arrives.
import { useEffect, useState, type ReactElement } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { useBusinessStore } from '../../stores/businessStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { hasRolePermission } from '../../utils/permissions';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { decideApproval, pendingApprovals, watchApprovals, type CodeApproval } from '../../services/codeApproval';

const LIST_POLL_MS = 15_000;

export default function CodeApprovals(): ReactElement | null {
  const { currentEmployee } = useAppStore();
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const allowed = !!currentEmployee && hasRolePermission(currentEmployee.role, 'payments.approve_code');
  const [rows, setRows] = useState<CodeApproval[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed || !businessId) { setRows([]); return; }
    let live = true;
    const load = (): void => { pendingApprovals(businessId).then((r) => { if (live) setRows(r); }).catch(() => undefined); };
    load();
    const stop = watchApprovals(businessId, load, LIST_POLL_MS);
    return () => { live = false; stop(); };
  }, [allowed, businessId]);

  if (rows.length === 0) return null;

  const decide = async (row: CodeApproval, approve: boolean): Promise<void> => {
    setBusy(row.id);
    try {
      await decideApproval(row.id, approve);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (e) {
      useNotificationStore.getState().showToast('Not done', toUserMessage(e, "Couldn't answer. Try again."), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div role="region" aria-label="Payment codes to approve"
      className="fixed z-[60] bottom-20 right-3 left-3 sm:left-auto sm:w-96 flex flex-col gap-2 rounded-2xl border border-amber-500/40 bg-app-card p-3 shadow-xl">
      <p className="flex items-center gap-1.5 text-xs font-bold text-app-text">
        <ShieldCheck size={15} className="text-amber-600" aria-hidden="true" /> Approve a payment code
      </p>
      <p className="text-[11px] text-app-text-muted">Check the money is in your till or statement first.</p>
      {rows.map((r) => (
        <div key={r.id} className="flex flex-col gap-2 rounded-xl bg-app-bg px-3 py-2">
          <p className="text-xs text-app-text">
            <b>{r.requested_by_name}</b>: {formatCurrency(r.amount)} by {r.method}, code <span className="font-mono">{r.code}</span>
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={busy === r.id} onClick={() => void decide(r, true)}
              className="flex-1 min-h-9 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              Approve
            </button>
            <button type="button" disabled={busy === r.id} onClick={() => void decide(r, false)}
              className="flex-1 min-h-9 rounded-lg ring-1 ring-app-border text-xs font-semibold text-app-text cursor-pointer disabled:opacity-50">
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
