// src/features/settings/connections/KraSetup.tsx
// Settings → KRA eTIMS: connect this business to KRA so sales are signed and VAT can be charged.
// The form itself is KraTab in ReceiptSettingsPanel.tsx (it shares that file's field helpers).
import { KraTab } from '../../../components/receipts/ReceiptSettingsPanel';
import { useAppStore } from '../../../stores/appStore';
import { useBusinessStore } from '../../../stores/businessStore';
import { hasRolePermission } from '../../../utils/permissions';

export default function KraSetup() {
  const { currentEmployee } = useAppStore();
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  if (!businessId) return null;
  return (
    <div className="bg-app-card border border-app-border rounded-2xl p-4 sm:p-5">
      <KraTab businessId={businessId} canConnect={hasRolePermission(currentEmployee?.role || 'Guest', 'settings.integrations')} />
    </div>
  );
}
