// src/features/settings/connections/KraSetup.tsx
// Settings → KRA. Every plan: the business's tax status (VAT registered with its KRA PIN, or
// Turnover Tax at its rate), which decides VAT, and the monthly KRA file (Finance → KRA).
// With the "KRA eTIMS automatic" add-on (module kra_auto): sending each sale to KRA as it happens,
// through DigiTax (DigitaxForm.tsx). Direct KRA was removed (20261231062).
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { taxProfileService, useKraStatus, useTaxProfile } from '../../../services/kra/kraService';
import { DEFAULT_TOT_RATE, isValidKraPin } from '../../../services/kra/kraMonths';
import { useAppStore } from '../../../stores/appStore';
import { useBusinessStore } from '../../../stores/businessStore';
import { useModule } from '../../../stores/planStore';
import { Segmented } from '../../../components/shared/Choice';
import { Field, NumberInput, TextInput } from '../../../components/shared/Input';
import { Loader } from '../../../components/shared/Loader';
import { hasRolePermission } from '../../../utils/permissions';
import { toUserMessage } from '../../../utils/userError';
import { DigitaxForm } from './DigitaxForm';

type Step = { title: string; body: string };
type Status = 'tot' | 'vat';

const STATUSES: { id: Status; label: string }[] = [
  { id: 'tot', label: 'Turnover Tax' },
  { id: 'vat', label: 'VAT registered' },
];
const MAX_PERCENT = 100;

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
    body: 'Paste the key below, choose what you mostly sell, and press Connect. The form shows Connected with your KRA PIN. Denso POS then sends your stock, because DigiTax only takes sales of goods it has stock for.',
  },
  {
    title: 'Check one sale',
    body: 'Make a small sale and open its receipt. It shows a KRA section and a QR code; scan it to see the invoice on KRA\'s site. Every sale goes to KRA from now on, and refunds go as credit notes.',
  },
];

function Guide({ steps, open, onToggle }: { steps: Step[]; open: boolean; onToggle: () => void }) {
  return (
    <div className="border border-app-border rounded-xl">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-center justify-between gap-3 p-3 text-left cursor-pointer">
        <span className="text-xs font-semibold text-app-text">How to connect through DigiTax</span>
        <ChevronDown size={16} className={`shrink-0 text-app-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ol className="px-3 pb-3 space-y-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-bold flex items-center justify-center">{i + 1}</span>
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

/** VAT registered (with PIN) or Turnover Tax (with its rate). */
function TaxStatusCard({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const { showToast } = useAppStore();
  const profile = useTaxProfile(businessId);
  const [status, setStatus] = useState<Status>('tot');
  const [pin, setPin] = useState('');
  const [rate, setRate] = useState<number | null>(DEFAULT_TOT_RATE);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!profile) return;
    setStatus(profile.vatRegistered ? 'vat' : 'tot');
    setPin(profile.kraPin ?? '');
    setRate(profile.totRate ?? DEFAULT_TOT_RATE);
  }, [profile?.vatRegistered, profile?.kraPin, profile?.totRate]);

  const cleanPin = pin.trim().toUpperCase();
  const pinProblems: { when: boolean; text: string }[] = [
    { when: !!cleanPin && !isValidKraPin(cleanPin), text: 'A KRA PIN looks like P051234567X.' },
    { when: status === 'vat' && !cleanPin, text: 'Needed when VAT registered.' },
  ];
  const pinProblem = pinProblems.find((p) => p.when)?.text ?? null;
  const save = async () => {
    setSaving(true);
    try {
      await taxProfileService.save(businessId, { vatRegistered: status === 'vat', kraPin: cleanPin || null, totRate: rate ?? DEFAULT_TOT_RATE });
      showToast('KRA', status === 'vat' ? 'Saved. Sales now charge VAT at each product\'s rate.' : 'Saved. Sales charge no VAT.', undefined, 'success');
    } catch (err) {
      showToast('KRA', toUserMessage(err, 'Could not save the tax status.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!profile) return <Loader size="section" />;
  return (
    <div className="bg-app-card border border-app-border rounded-2xl p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-app-text">Tax status</h3>
        <p className="text-xs text-app-text-muted mt-0.5">Decides whether sales charge VAT, and what the monthly KRA file in Finance → KRA shows.</p>
      </div>
      <Segmented options={STATUSES} value={status} onChange={canManage ? setStatus : () => undefined} ariaLabel="Tax status" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="KRA PIN" hint={status === 'vat' ? 'Printed on the monthly file.' : 'Optional.'} error={pinProblem ?? undefined}>
          <TextInput value={pin} disabled={!canManage} onChange={(e) => setPin(e.target.value)} placeholder="P051234567X" invalid={!!pinProblem} />
        </Field>
        {status === 'tot' && (
          <Field label="Turnover Tax rate" hint="The monthly file works out the tax due at this rate.">
            <NumberInput value={rate} disabled={!canManage} onChange={setRate} min={0} max={MAX_PERCENT} suffix="%" />
          </Field>
        )}
      </div>
      {status === 'vat' && (
        <p className="text-xs text-app-text-muted">Each product's VAT type sets its rate (16%, 8%, zero-rated or exempt). Set it in Inventory.</p>
      )}
      {canManage && (
        <button type="button" onClick={save} disabled={saving || !!pinProblem}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer inline-flex items-center gap-2">
          {saving && <Loader size="inline" px={15} />}Save tax status
        </button>
      )}
    </div>
  );
}

export default function KraSetup() {
  const { currentEmployee } = useAppStore();
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const { status } = useKraStatus(businessId);
  const automatic = useModule('kra_auto');
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  if (!businessId) return null;
  const role = currentEmployee?.role || 'Guest';
  const canManage = hasRolePermission(role, 'kra.manage');
  const canConnect = hasRolePermission(role, 'settings.integrations');
  const open = guideOpen ?? status?.connected !== true;
  return (
    <div className="space-y-3">
      <TaxStatusCard businessId={businessId} canManage={canManage} />
      <div className="bg-app-card border border-app-border rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-app-text">Sending sales to KRA</h3>
          <p className="text-xs text-app-text-muted mt-0.5">
            Every sale and refund is kept for KRA as it happens. At the end of each month, download the KRA file in Finance → KRA and use it to file your return on iTax.
            The file is not an eTIMS invoice: a customer who needs one can get it from KRA's eTIMS app, or turn on Automatic.
          </p>
        </div>
        {automatic ? (
          <>
            <p className="text-xs font-semibold text-app-text">Automatic (add-on): each sale goes to KRA through DigiTax as it happens.</p>
            <Guide steps={DIGITAX_STEPS} open={open} onToggle={() => setGuideOpen(!open)} />
            <DigitaxForm businessId={businessId} canConnect={canConnect} />
          </>
        ) : (
          <p className="text-xs text-app-text-muted rounded-xl bg-app-bg p-3">
            To send each sale to KRA as it happens, with a KRA QR code on every receipt, add <span className="font-semibold text-app-text">KRA eTIMS automatic</span> on the Business screen under Add-ons.
          </p>
        )}
      </div>
    </div>
  );
}
