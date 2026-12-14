// src/features/settings/connections/KraSetup.tsx
// Settings → KRA eTIMS: connect this business to KRA so sales are signed and VAT can be charged.
// Two ways: through DigiTax (KRA-approved, the shop's own DigiTax key; DigitaxForm.tsx) or directly
// with a KRA device serial (KraTab in ReceiptSettingsPanel.tsx). The steps for the chosen way come
// first, open until the business is connected.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { KraTab } from '../../../components/receipts/ReceiptSettingsPanel';
import { useKraStatus, type KraSettings } from '../../../services/kra/kraService';
import { useAppStore } from '../../../stores/appStore';
import { useBusinessStore } from '../../../stores/businessStore';
import { Segmented } from '../../../components/shared/Choice';
import { hasRolePermission } from '../../../utils/permissions';
import { DigitaxForm } from './DigitaxForm';

type Step = { title: string; body: string };
type Way = KraSettings['provider'];

const WAYS: { id: Way; label: string }[] = [
  { id: 'digitax', label: 'Through DigiTax' },
  { id: 'kra', label: 'Directly with KRA' },
];

const DIGITAX_STEPS: Step[] = [
  {
    title: 'Register your shop with DigiTax',
    body: 'DigiTax is approved by KRA to send sales to eTIMS. Open digitax.tech, sign up and add your business with its KRA PIN. DigiTax charges for its service; agree the price with them.',
  },
  {
    title: 'Copy your key',
    body: 'In the DigiTax dashboard, create an API key for this shop and copy it. Each branch has its own key.',
  },
  {
    title: 'Connect here',
    body: 'Paste the key below, choose what you mostly sell, and press Connect. The form shows Connected with your KRA PIN. Denso then sends your stock, because DigiTax only takes sales of goods it has stock for.',
  },
];

const DIRECT_STEPS: Step[] = [
  {
    title: 'Sign in to KRA eTIMS',
    body: 'Open the KRA eTIMS taxpayer portal (etims.kra.go.ke) and sign in with your iTax PIN and password. Register for eTIMS there if you have not yet.',
  },
  {
    title: 'Ask KRA for an OSCU',
    body: 'On the portal, apply for the Online Sales Control Unit (OSCU) type of eTIMS. When KRA approves it, it gives a device serial number. Each branch has its own branch ID and serial.',
  },
  {
    title: 'Pick your item classification code',
    body: 'From KRA\'s list of item classification codes, note the one that fits most of what you sell. It is sent with every product.',
  },
  {
    title: 'Connect here',
    body: 'Fill in the form below: KRA PIN, Branch ID (00 for the head office), Device serial number and the classification code. Choose what your sales without VAT are, then press Connect to KRA. KRA checks the details and the form shows Connected.',
  },
];

/** The same whichever way the shop is connected. */
const AFTER_STEPS: Step[] = [
  {
    title: 'Set each product\'s VAT',
    body: 'In Inventory, open each product and choose its VAT: VAT 16%, VAT 8%, Zero-rated or Exempt. VAT is worked out line by line, so a basket with soda, milk and vegetables charges VAT on the soda only.',
  },
  {
    title: 'Switch on VAT, if you are VAT-registered',
    body: 'Business → Settings → VAT → Charge VAT. Without it, sales go to KRA without VAT.',
  },
  {
    title: 'Check one sale',
    body: 'Make a small sale and open its receipt. It shows a KRA section and a QR code; scan the code to see the invoice on KRA\'s site. Every sale is sent to KRA from now on, and refunds go as credit notes.',
  },
];

function KraGuide({ steps, open, onToggle }: { steps: Step[]; open: boolean; onToggle: () => void }) {
  return (
    <div className="bg-app-card border border-app-border rounded-2xl">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 p-4 sm:p-5 text-left cursor-pointer"
      >
        <span className="text-sm font-semibold text-app-text">How to connect to KRA eTIMS</span>
        <ChevronDown size={16} className={`shrink-0 text-app-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ol className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-bold flex items-center justify-center">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-app-text">{s.title}</p>
                <p className="text-xs text-app-text-muted mt-0.5">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function KraSetup() {
  const { currentEmployee } = useAppStore();
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const { status } = useKraStatus(businessId);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<Way | null>(null);
  if (!businessId) return null;
  // Open until connected; after that, closed unless someone opens it.
  const open = guideOpen ?? status?.connected !== true;
  const way = picked ?? (status?.connected ? status.settings?.provider : null) ?? 'digitax';
  const canConnect = hasRolePermission(currentEmployee?.role || 'Guest', 'settings.integrations');
  return (
    <div className="space-y-3">
      <Segmented options={WAYS} value={way} onChange={setPicked} ariaLabel="How this shop reports to KRA" />
      <KraGuide steps={[...(way === 'digitax' ? DIGITAX_STEPS : DIRECT_STEPS), ...AFTER_STEPS]} open={open} onToggle={() => setGuideOpen(!open)} />
      <div className="bg-app-card border border-app-border rounded-2xl p-4 sm:p-5">
        {way === 'digitax' ? <DigitaxForm businessId={businessId} canConnect={canConnect} /> : <KraTab businessId={businessId} canConnect={canConnect} />}
      </div>
    </div>
  );
}
