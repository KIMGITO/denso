// src/features/settings/payments/PaystackSetup.tsx
// Settings → Paystack: the owner connects this branch's Paystack account by following six steps.
// It gives cards (online, links, card reader) and, for a network without its own Daraja or Airtel
// keys, M-Pesa and Airtel prompts. The payments are on Payments → Card payments (CardPaymentsPanel)
// and Payment Prompts. Wording and key checks: paystackGuide.ts.

import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Copy, CreditCard, ExternalLink, Settings2 } from 'lucide-react';
import { CardRepository, type CardStatus } from '../../../services/repositories';
import { ReceiptShareService } from '../../../services/receipt/ReceiptShareService';
import { useAppStore } from '../../../stores/appStore';
import { onBranchChange } from '../../../stores/businessStore';
import { forgetPromptReadiness } from '../../../hooks/usePromptReadiness';
import { hasRolePermission } from '../../../utils/permissions';
import { formatMoney } from '../../../utils/money';
import { toUserMessage } from '../../../utils/userError';
import { forgetCardStatus, loadCardStatus } from '../../../components/payments/CardChargeSheet';
import TextInput, { Field } from '../../../components/shared/Input';
import { Segmented } from '../../../components/shared/Choice';
import { Switch } from '../../../components/shared/Switch';
import { Loader } from '@/src/components/shared/Loader';
import { isTestSystem } from '@/src/config/system';
import { keyProblem, PAYSTACK_KEYS_PAGE, PAYSTACK_SIGN_UP, webhookLine } from './paystackGuide';

const card = 'bg-app-card border border-app-border rounded-2xl p-4 sm:p-5 shadow-sm';
const quiet = 'min-h-10 px-3 rounded-xl text-sm font-medium ring-1 ring-app-border hover:bg-app-bg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50';
const strong = 'min-h-10 px-4 rounded-xl text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer';

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="shrink-0 w-6 h-6 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-bold grid place-items-center">{n}</span>
      <div className="min-w-0 flex-1 space-y-2 text-sm text-app-text pt-0.5">{children}</div>
    </li>
  );
}

const OpenLink = ({ url, children }: { url: string; children: ReactNode }) => (
  <button type="button" onClick={() => void ReceiptShareService.openExternalUrl(url)} className={quiet}>
    <ExternalLink size={14} aria-hidden="true" /> {children}
  </button>
);

const TONE = {
  ok: 'text-emerald-600 dark:text-emerald-400',
  wait: 'text-app-text-muted',
  warn: 'text-red-600 dark:text-red-400',
} as const;

export default function PaystackSetup() {
  const { showToast, currentEmployee } = useAppStore();
  const canConfigure = hasRolePermission(currentEmployee?.role || 'Guest', 'settings.integrations');
  const testSystem = isTestSystem();
  // Denso Test uses Paystack's test side, whose boxes are named Test.
  const mode = testSystem ? 'Test' : 'Live';

  const [status, setStatus] = useState<CardStatus | null | undefined>(undefined);
  const [changingKey, setChangingKey] = useState(false);
  const [secretKey, setSecretKey] = useState('');
  const [terminalId, setTerminalId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [held, setHeld] = useState(0);

  const loadStatus = async () => {
    const s = await loadCardStatus(true);
    setStatus(s);
    setTerminalId(s?.terminalId || '');
  };

  // Each branch has its own Paystack key.
  const [branch, setBranch] = useState('');
  useEffect(() => onBranchChange((id) => { forgetCardStatus(); setBranch(id); }), []);
  useEffect(() => {
    setStatus(undefined);
    setSecretKey('');
    setChangingKey(false);
    setConfirmRemove(false);
    void loadStatus();
  }, [branch]);

  type Settings = Parameters<typeof CardRepository.saveSettings>[0];
  const save = async (what: string, change: Partial<Settings>, done: [string, string]): Promise<void> => {
    setBusy(what);
    try {
      await CardRepository.saveSettings({
        onlineEnabled: status?.connected ? status.onlineEnabled : true,
        promptsEnabled: status?.promptsEnabled ?? true,
        payoutTo: status?.payoutTo ?? 'Bank',
        terminalId: status?.terminalId ?? '',
        ...change,
      });
      forgetCardStatus();
      forgetPromptReadiness();
      setSecretKey('');
      setChangingKey(false);
      await loadStatus();
      showToast(done[0], done[1], undefined, 'success');
    } catch (err) {
      showToast('Not saved', toUserMessage(err, "Couldn't save the Paystack settings."), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };

  /** Ask first: money Paystack still holds is only recorded as paid out while the key is here. */
  const askRemove = async () => {
    setConfirmRemove(true);
    setHeld(await CardRepository.heldByPaystack());
  };
  const stopNew = () => {
    setConfirmRemove(false);
    void save('stop', { onlineEnabled: false, promptsEnabled: false }, ['Stopped', 'No new payments go through Paystack. Payouts are still recorded.']);
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await CardRepository.remove();
      forgetCardStatus();
      forgetPromptReadiness();
      setConfirmRemove(false);
      await loadStatus();
      showToast('Paystack disconnected', 'The card machine option still works.', undefined, 'success');
    } catch (err) {
      showToast('Not removed', toUserMessage(err), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied', `Paste it into ${mode} Webhook URL in Paystack.`, undefined, 'success');
    } catch {
      showToast('Copy failed', 'Select the address and copy it by hand.', undefined, 'error');
    }
  };

  const connected = !!status?.connected;
  const problem = keyProblem(secretKey, testSystem);
  const updates = status ? webhookLine(status) : null;
  const address = status?.webhookUrl && (
    <div className="flex gap-2">
      <code className="flex-1 min-w-0 rounded-xl bg-app-bg px-3 py-2.5 text-xs break-all select-all">{status.webhookUrl}</code>
      <button type="button" onClick={() => void copy(status.webhookUrl)} className={`${quiet} shrink-0`}>
        <Copy size={14} aria-hidden="true" /> Copy
      </button>
    </div>
  );
  const keyBox = (
    <>
      <TextInput
        type="password"
        autoComplete="off"
        aria-label="Paystack secret key"
        value={secretKey}
        onChange={(e) => setSecretKey(e.target.value)}
        placeholder={testSystem ? 'sk_live_… or sk_test_…' : 'sk_live_…'}
        invalid={!!problem}
        inputClassName="font-mono"
      />
      {problem && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{problem}</p>}
    </>
  );
  const connect = (
    <button
      type="button"
      disabled={busy !== null || !secretKey.trim() || !!problem}
      onClick={() => void save('key', { secretKey: secretKey.trim() }, ['Paystack connected', 'Paystack accepted the key.'])}
      className={strong}
    >
      {busy === 'key' && <Loader size="inline" px={14} />} Check and connect
    </button>
  );

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <section className={card}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center shrink-0">
              <CreditCard size={16} className="text-blue-500" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-app-text">Cards, M-Pesa and Airtel prompts</h3>
              <p className="text-xs text-app-text-muted mt-0.5">
                Paystack's fees are taken from what you receive. Customers pay your normal price.
              </p>
            </div>
          </div>
          {status !== undefined && status !== null && (
            <span className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-full ${connected ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'}`}>
              {!connected ? 'Not connected' : status.environment === 'test' ? 'Connected (test, no real money)' : 'Connected'}
            </span>
          )}
        </div>

        {status === undefined && <p className="mt-4 flex items-center gap-2 text-sm text-app-text-muted"><Loader size="inline" px={16} /> Checking…</p>}
        {status === null && (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-red-600 dark:text-red-400">
            Couldn't check Paystack. Check the internet connection.
            <button type="button" onClick={() => void loadStatus()} className={quiet}>Try again</button>
          </div>
        )}

        {status && !connected && !canConfigure && (
          <p className="mt-4 text-sm text-app-text-muted">Ask an owner or admin to connect Paystack.</p>
        )}

        {status && !connected && canConfigure && (
          <ol className="mt-5 space-y-5">
            <Step n={1}>
              <p>Open a Paystack account for the business. Choose Kenya. Have your ID, KRA PIN and bank or M-Pesa details ready.</p>
              <OpenLink url={PAYSTACK_SIGN_UP}>Open Paystack</OpenLink>
            </Step>
            <Step n={2}>
              <p>Wait for Paystack to approve the business. Until then it only takes test payments.</p>
            </Step>
            <Step n={3}>
              <p>In Paystack, go to <b>Settings</b>, then <b>API Keys &amp; Webhooks</b>.</p>
              <OpenLink url={PAYSTACK_KEYS_PAGE}>Open that page</OpenLink>
            </Step>
            <Step n={4}>
              <p>Copy this address into <b>{mode} Webhook URL</b>, then save in Paystack. Leave the Callback URL empty.</p>
              {address}
            </Step>
            <Step n={5}>
              <p>On the same page, copy the <b>{mode} Secret Key</b> and paste it here.</p>
              {keyBox}
            </Step>
            <Step n={6}>
              <p>Check the key with Paystack and switch it on.</p>
              {connect}
            </Step>
          </ol>
        )}

        {status && connected && (
          <div className="mt-4 space-y-4">
            <dl className="rounded-xl bg-app-bg divide-y divide-app-border/60 text-sm">
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <dt className="text-app-text-muted">Key</dt>
                <dd className={`font-semibold inline-flex items-center gap-1.5 ${status.status === 'error' ? TONE.warn : TONE.ok}`}>
                  {status.status === 'error' ? <AlertTriangle size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
                  {status.status === 'error' ? 'Not working' : 'Accepted'}
                </dd>
              </div>
              {updates && (
                <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                  <dt className="text-app-text-muted shrink-0">Payment updates</dt>
                  <dd className={`font-semibold text-right inline-flex items-start gap-1.5 ${TONE[updates.tone]}`}>
                    {updates.tone === 'ok' ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      : updates.tone === 'wait' ? <Clock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                      : <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />}
                    {updates.text}
                  </dd>
                </div>
              )}
            </dl>
            {updates?.tone !== 'ok' && canConfigure && (
              <div className="space-y-2">
                <p className="text-xs text-app-text-muted">The address for <b>{mode} Webhook URL</b> in Paystack:</p>
                {address}
                <OpenLink url={PAYSTACK_KEYS_PAGE}>Open that page in Paystack</OpenLink>
              </div>
            )}
            {status.lastError && (
              <p className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1">
                <AlertTriangle size={14} className="shrink-0" aria-hidden="true" /> Last problem: {status.lastError}
              </p>
            )}
          </div>
        )}
      </section>

      {status && connected && (
        <section className={`${card} space-y-5`}>
          <Switch
            label="Card payments online"
            description="Links, QR codes and the website checkout."
            checked={status.onlineEnabled}
            disabled={!canConfigure || busy !== null}
            onChange={(on) => void save('cards', { onlineEnabled: on }, ['Saved', on ? 'Cards online are on.' : 'Cards online are off.'])}
          />
          <Switch
            label="M-Pesa and Airtel prompts"
            description={status.darajaConnected
              ? 'Your own Daraja is connected, so M-Pesa prompts use it.'
              : 'At the till, on Payment Prompts and on the website.'}
            checked={status.promptsEnabled}
            disabled={!canConfigure || busy !== null}
            onChange={(on) => void save('prompts', { promptsEnabled: on }, ['Saved', on ? 'Prompts through Paystack are on.' : 'Prompts through Paystack are off.'])}
          />
          <Field group label="Paystack pays us into" hint="Choose the same as in your Paystack account. Money counts as Paystack until it is paid out.">
            <Segmented
              ariaLabel="Paystack pays us into"
              className="max-w-xs"
              options={[{ id: 'Bank', label: 'Bank', disabled: !canConfigure || busy !== null }, { id: 'M-Pesa', label: 'M-Pesa', disabled: !canConfigure || busy !== null }]}
              value={status.payoutTo}
              onChange={(to) => { if (to !== status.payoutTo) void save('payout', { payoutTo: to }, ['Saved', `Payouts are recorded into ${to}.`]); }}
            />
          </Field>
          <Field label="Card reader (optional)" hint={status.terminalName ? `Connected: ${status.terminalName}` : 'The reader ID, from Terminals in Paystack.'}>
            <div className="flex gap-2 max-w-md">
              <TextInput value={terminalId} onChange={(e) => setTerminalId(e.target.value)} disabled={!canConfigure} placeholder="Reader ID" className="flex-1" inputClassName="font-mono" />
              {canConfigure && terminalId.trim() !== (status.terminalId ?? '') && (
                <button type="button" disabled={busy !== null} onClick={() => void save('reader', { terminalId: terminalId.trim() }, ['Saved', terminalId.trim() ? 'The card reader is connected.' : 'The card reader was removed.'])} className={strong}>
                  {busy === 'reader' && <Loader size="inline" px={14} />} Save
                </button>
              )}
            </div>
          </Field>
        </section>
      )}

      {status && connected && canConfigure && (
        <section className={`${card} space-y-3`}>
          {changingKey ? (
            <>
              <h3 className="text-sm font-semibold text-app-text">New secret key</h3>
              <p className="text-xs text-app-text-muted">A new key of the same Paystack account is fine at any time. For another account, wait until the Paystack balance on Payments is paid out, or those payouts won't be recorded.</p>
              {keyBox}
              <div className="flex flex-wrap gap-2 justify-end">
                <button type="button" onClick={() => { setChangingKey(false); setSecretKey(''); }} className={quiet}>Cancel</button>
                {connect}
              </div>
            </>
          ) : confirmRemove ? (
            <>
              <p className="text-sm text-app-text">Disconnect Paystack? Cards online stop{status.darajaConnected ? '' : ', and M-Pesa prompts too'}. Past payments stay recorded.</p>
              {held > 0 && (
                <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">
                  Paystack still holds {formatMoney(held)}. If you disconnect now, its payout won't be recorded here. Stop new payments instead, and disconnect once it is paid out.
                </p>
              )}
              <div className="flex flex-wrap gap-2 justify-end">
                <button type="button" onClick={() => setConfirmRemove(false)} className={quiet}>Keep</button>
                {held > 0 && <button type="button" disabled={busy !== null} onClick={stopNew} className={strong}>Stop new payments</button>}
                <button type="button" disabled={busy !== null} onClick={() => void remove()} className="min-h-10 px-4 rounded-xl text-sm font-semibold bg-red-600 text-white cursor-pointer disabled:opacity-50">
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setChangingKey(true)} className={quiet}><Settings2 size={14} aria-hidden="true" /> Change the key</button>
              <button type="button" onClick={() => void askRemove()} className="min-h-10 px-3 rounded-xl text-sm font-medium text-red-600 ring-1 ring-red-500/40 cursor-pointer">Disconnect</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
