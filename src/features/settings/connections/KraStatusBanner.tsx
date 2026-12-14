// The coloured line at the top of the KRA forms: connected (how, and under which PIN) or not, and why.
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { KraStatus } from '../../../services/kra/kraService';

function look(status: KraStatus | undefined): string {
  if (status?.connected) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (status?.settings?.status === 'error') return 'bg-red-500/10 text-red-600 dark:text-red-400';
  return 'bg-app-bg text-app-text-muted';
}

export function KraStatusBanner({ status }: { status: KraStatus | undefined }) {
  const s = status?.settings;
  const Icon = status?.connected ? ShieldCheck : ShieldAlert;
  return (
    <div className={`p-3 rounded-xl text-sm flex gap-2.5 ${look(status)}`}>
      <Icon size={18} className="shrink-0" />
      <div>
        {!status && 'Checking…'}
        {status?.connected && (
          <>
            <p className="font-medium">
              Connected to KRA {s?.environment === 'sandbox' ? 'test system (receipts are marked as not valid)' : 'eTIMS'}
              {s?.provider === 'digitax' ? ' through DigiTax' : ''}
            </p>
            <p className="text-xs mt-0.5">
              {s?.taxpayerName ? `${s.taxpayerName}   ` : ''}PIN {s?.pin} branch {s?.branchId}
              {s?.sdcId ? `   CU ${s.sdcId}` : ''}
            </p>
          </>
        )}
        {status && !status.connected && (
          <>
            <p className="font-medium">Not connected</p>
            <p className="text-xs mt-0.5">{s?.lastError || 'No KRA section until KRA signs the sale.'}</p>
          </>
        )}
      </div>
    </div>
  );
}
