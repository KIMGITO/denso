// src/features/SettingsView.tsx
// Settings: payment and outside-service setup, documents, online selling and data, in four groups
// (docs/superpowers/specs/2026-12-12-settings-one-place-design.md). Which sections a person sees comes
// from src/features/settings/sections.ts; personal things (device, notifications, tour, sign out) are on
// Profile. Other screens open a section with openSettings().

import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { SectionNav, type NavSection } from '../components/shared/SectionNav';
import { useAppStore } from '../stores/appStore';
import { useUiStore } from '../stores/uiStore';
import { hasRolePermission } from '../utils/permissions';
import { pickSection, settingsSectionsFor, type SettingsSectionId } from './settings/sections';
import { SECTION_ICONS } from './settings/icons';
import PaymentMethodsPanel from '../components/payments/PaymentMethodsPanel';
import ReceiptSettingsPanel, { InvoiceSettingsPanel } from '../components/receipts/ReceiptSettingsPanel';
import DataExportPanel from '../components/export/DataExportPanel';
import FullExportPanel from '../components/export/FullExportPanel';
import RestoreFromZipPanel from '../components/export/RestoreFromZipPanel';
import LogCleanupPanel from '../components/LogCleanupPanel';
import { StorageUsage } from './console/common';
import AiSettings from './settings/AiSettings';
import MpesaSetup from './settings/payments/MpesaSetup';
import AirtelSetup from './settings/payments/AirtelSetup';
import PaystackSetup from './settings/payments/PaystackSetup';
import KraSetup from './settings/connections/KraSetup';
import CanvaSetup from './settings/connections/CanvaSetup';
import OnlineSellingSettings from './settings/online/OnlineSellingSettings';

function ExportSection() {
  const { currentEmployee, activeBusinessId } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  if (!activeBusinessId) return null;
  return (
    <div className="flex flex-col gap-5">
      {hasRolePermission(role, 'settings.storage') && <DataExportPanel businessId={activeBusinessId} />}
      {hasRolePermission(role, 'export.data') && <FullExportPanel businessId={activeBusinessId} />}
      {hasRolePermission(role, 'export.data') && <RestoreFromZipPanel businessId={activeBusinessId} />}
    </div>
  );
}

/** Storage used against the plan, then the logs that can be cleared to free some. */
function StorageSection() {
  const { activeBusinessId: businessId } = useAppStore();
  if (!businessId) return null;
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-app-border bg-app-card p-4"><StorageUsage businessId={businessId} /></section>
      <LogCleanupPanel />
    </div>
  );
}

/** What each section shows. A section without an entry here is left out of the list. */
const SECTION_COMPONENTS: Partial<Record<SettingsSectionId, React.ComponentType>> = {
  methods: PaymentMethodsPanel,
  mpesa: MpesaSetup,
  airtel: AirtelSetup,
  paystack: PaystackSetup,
  kra: KraSetup,
  ai: AiSettings,
  canva: CanvaSetup,
  receipts: ReceiptSettingsPanel,
  invoices: InvoiceSettingsPanel,
  online: OnlineSellingSettings,
  export: ExportSection,
  records: StorageSection,
};

export default function SettingsView() {
  const { currentEmployee } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  const searchTarget = useUiStore((s) => s.searchTarget);
  const setSearchTarget = useUiStore((s) => s.setSearchTarget);

  const sections = settingsSectionsFor(role).filter((s) => SECTION_COMPONENTS[s.id]);
  const [selected, setSelected] = useState<SettingsSectionId | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);

  // Opened from another screen or from search: show that section, on a phone too, then forget the request.
  useEffect(() => {
    if (searchTarget?.kind !== 'settings') return;
    setSelected(searchTarget.section);
    setPhoneOpen(true);
    setSearchTarget(null);
  }, [searchTarget, setSearchTarget]);

  const active = pickSection(selected, sections);
  const section = sections.find((s) => s.id === active);
  const Body = active ? SECTION_COMPONENTS[active] : undefined;
  const nav: NavSection<SettingsSectionId>[] = sections.map((s) => ({
    id: s.id, group: s.group, label: s.label, description: s.description, keywords: s.keywords, icon: SECTION_ICONS[s.id],
  }));

  return (
    <div className="flex-1 flex flex-col h-full bg-app-bg mb-2 text-app-text overflow-hidden font-sans">
      <div className="bg-app-card border-b border-app-border p-4 flex items-center gap-2 shrink-0 shadow-xs">
        <div className="p-2 bg-amber-500/10 text-amber-500 rounded-xl">
          <Settings size={18} />
        </div>
        <div className="select-none">
          <h2 className="text-sm font-semibold font-display text-app-text">Settings</h2>
          <span className="text-xs text-app-text-muted">Payments, connections, documents and data</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5 pb-nav text-xs">
        {active && section && Body ? (
          <SectionNav<SettingsSectionId>
            sections={nav}
            active={active}
            onSelect={(id) => { setSelected(id); setPhoneOpen(true); }}
            searchPlaceholder="Search settings"
            collapseKey="kkm_settings_nav_collapsed"
            phoneOpen={phoneOpen}
            onPhoneOpenChange={setPhoneOpen}
          >
            {/* SectionNav shows the section's title and description: no second header here. */}
            <div className="flex flex-col gap-4 w-full min-w-0">
              <Body />
            </div>
          </SectionNav>
        ) : (
          <p className="text-sm text-app-text-muted text-center my-auto">Nothing here can be changed with your role.</p>
        )}
      </div>
    </div>
  );
}
