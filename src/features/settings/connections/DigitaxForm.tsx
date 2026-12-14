// Settings → KRA eTIMS → Through DigiTax: the shop's DigiTax key, what it sells, and how far its
// stock has got. The key is checked and kept by the kra-etims function; it never comes back here.
import { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Unplug } from 'lucide-react';
import SearchableDropdown from '../../../components/SearchableDropdown';
import { Field, TextInput } from '../../../components/shared/Input';
import { Loader } from '../../../components/shared/Loader';
import { kraService, useKraStatus, type KraSettings, type KraStockProgress } from '../../../services/kra/kraService';
import { useAppStore } from '../../../stores/appStore';
import { toUserMessage } from '../../../utils/userError';
import { KraStatusBanner } from './KraStatusBanner';

const GENERAL_GOODS = '99010000';
/** From DigiTax's item classification table; the broad groups a shop is likely to pick. */
const GOODS: { id: string; label: string }[] = [
  { id: GENERAL_GOODS, label: 'Goods in general' },
  { id: '50000000', label: 'Food, drinks and tobacco' },
  { id: '51000000', label: 'Medicines' },
  { id: '53000000', label: 'Clothes, bags and personal care' },
  { id: '52000000', label: 'Household goods and electronics' },
  { id: '43000000', label: 'Phones and computers' },
  { id: '14000000', label: 'Paper goods' },
  { id: '44000000', label: 'Office and stationery' },
  { id: '47000000', label: 'Cleaning supplies' },
  { id: '27000000', label: 'Tools' },
  { id: '30000000', label: 'Building materials' },
  { id: '39000000', label: 'Electrical and lighting' },
  { id: '25000000', label: 'Vehicles and spare parts' },
  { id: '15000000', label: 'Fuel and lubricants' },
  { id: '10000000', label: 'Plants, seeds and farm supplies' },
  { id: '56000000', label: 'Furniture' },
];
const NO_VAT: { id: KraSettings['noVatTaxType']; label: string }[] = [
  { id: 'D', label: 'Non-VAT (D)' },
  { id: 'A', label: 'Exempt (A)' },
  { id: 'C', label: 'Zero-rated (C)' },
];

function StockProgress({ businessId }: { businessId: string }) {
  const [progress, setProgress] = useState<KraStockProgress | null>(null);
  const load = () => kraService.stockProgress(businessId).then(setProgress).catch(() => setProgress(null));
  useEffect(() => {
    load();
  }, [businessId]);
  if (!progress) return null;
  return (
    <div className="rounded-xl bg-app-bg p-3 text-xs text-app-text flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Stock</p>
        <p className="mt-0.5 text-app-text-muted">
          {progress.waiting > 0 ? `${progress.sent} products sent, ${progress.waiting} on the way.` : `All ${progress.sent} products with stock are sent.`}
        </p>
        {progress.lastError && <p className="mt-0.5 text-red-600 dark:text-red-400">{progress.lastError}</p>}
      </div>
      <button type="button" onClick={load} aria-label="Refresh stock" className="shrink-0 p-1.5 rounded-lg text-app-text-muted hover:text-app-text cursor-pointer">
        <RefreshCw size={14} />
      </button>
    </div>
  );
}

export function DigitaxForm({ businessId, canConnect }: { businessId: string; canConnect: boolean }) {
  const { showToast } = useAppStore();
  const { status, refresh } = useKraStatus(businessId);
  const saved = status?.settings?.provider === 'digitax' ? status.settings : null;
  const connected = !!status?.connected && !!saved;
  const [apiKey, setApiKey] = useState('');
  const [itemClassCode, setItemClassCode] = useState(GENERAL_GOODS);
  const [noVatTaxType, setNoVatTaxType] = useState<KraSettings['noVatTaxType']>('D');
  const [busy, setBusy] = useState<null | 'connect' | 'disconnect'>(null);

  useEffect(() => {
    if (!saved) return;
    setItemClassCode(saved.itemClassCode);
    setNoVatTaxType(saved.noVatTaxType);
  }, [saved?.itemClassCode, saved?.noVatTaxType]);

  const run = async (what: 'connect' | 'disconnect', action: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(what);
    try {
      await action();
      setApiKey('');
      showToast('KRA eTIMS', done, undefined, 'success');
    } catch (err) {
      showToast('KRA eTIMS', toUserMessage(err, failed), undefined, 'error');
      await refresh().catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };
  const connect = () =>
    run('connect', () => kraService.connectDigitax(businessId, { apiKey: apiKey.trim(), itemClassCode, noVatTaxType }),
      connected ? 'Saved.' : 'Connected. New sales go to KRA, and your stock is on its way.', 'DigiTax did not accept this key.');
  const disconnect = () => run('disconnect', () => kraService.disconnect(businessId), 'Disconnected.', 'Could not disconnect.');

  const off = !canConnect || busy !== null;
  return (
    <div className="space-y-4">
      <KraStatusBanner status={status} />
      {connected && <StockProgress businessId={businessId} />}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="DigiTax key" hint={connected ? 'Saved. Paste a new one only to replace it.' : 'From your DigiTax dashboard.'} className="sm:col-span-2">
          <TextInput type="password" autoComplete="new-password" value={apiKey} disabled={off} onChange={(e) => setApiKey(e.target.value)} placeholder={connected ? 'Saved' : ''} />
        </Field>
        <Field label="What you mostly sell" group>
          <SearchableDropdown items={GOODS} selectedValue={itemClassCode} onChange={setItemClassCode} placeholder="Choose" disabled={off} />
        </Field>
        <Field label="Sales without VAT are" hint="Used for delivery fees, or when VAT is off." group>
          <SearchableDropdown items={NO_VAT} selectedValue={noVatTaxType} onChange={(v) => setNoVatTaxType(v as KraSettings['noVatTaxType'])} placeholder="Choose" disabled={off} />
        </Field>
      </div>
      {!canConnect && <p className="text-xs text-app-text-muted">Only integration managers can change KRA.</p>}
      {canConnect && (
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={connect}
            disabled={off || (!connected && !apiKey.trim())}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy === 'connect' ? <Loader size="inline" px={15} /> : <ShieldCheck size={15} />}
            {connected ? 'Save' : 'Connect'}
          </button>
          {connected && (
            <button
              type="button"
              onClick={disconnect}
              disabled={off}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-app-bg text-red-600 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy === 'disconnect' ? <Loader size="inline" px={15} /> : <Unplug size={15} />} Disconnect
            </button>
          )}
        </div>
      )}
    </div>
  );
}
