// src/features/settings/online/OnlineSellingSettings.tsx
// Settings → Selling online: delivery, delivery fee, minimum order, website assistant and website
// prices (moved from Online orders, 2026-12-12). The form is SettingsTab in OnlineStoreView.tsx,
// which shares that file's helpers.
import { SettingsTab } from '../../OnlineStoreView';
import { useBusinessStore } from '../../../stores/businessStore';

export default function OnlineSellingSettings() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  if (!businessId) return null;
  return <SettingsTab businessId={businessId} />;
}
