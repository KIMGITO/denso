// src/features/console/ConsolePaystack.tsx
// Online payments to the platform (20261231012): payments waiting for an admin to approve,
// payments that arrived with no company (Unlinked), amounts due for maintenance, the platform
// books (ledger) and the fee rates the customer pays on top of the price.
// Nothing is activated until an admin approves here. The database does the work; this only asks.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Link2, Plus, Receipt, XCircle } from 'lucide-react';
import SearchableDropdown from '../../components/SearchableDropdown';
import { FormSheet } from '../../components/shared/FormSheet';
import { Field, NumberInput, TextInput } from '../../components/shared/Input';
import { Segmented } from '../../components/shared/Choice';
import { Switch } from '../../components/shared/Switch';
import { StatGrid, StatTile } from '../../components/shared/StatTile';
import { formatMoney } from '../../utils/money';
import { ConfirmButton, btnInfo, btnMain, btnQuiet, btnDanger, btnSave, btnStop, btnWarn, card, num, useCall, when } from './common';
import { Loader } from '@/src/components/shared/Loader';

type Kind = 'subscription' | 'addon' | 'maintenance';

const KIND_TEXT: Record<Kind, string> = { subscription: 'Subscription', addon: 'Add-on', maintenance: 'Maintenance' };
const KIND_OPTIONS = (Object.keys(KIND_TEXT) as Kind[]).map((id) => ({ id, label: KIND_TEXT[id] }));
const MANUAL_METHODS = ['Cash', 'Bank', 'M-Pesa', 'Airtel Money'] as const;
type ManualMethod = (typeof MANUAL_METHODS)[number];
const MIN_REASON = 3;
const MIN_NAME = 2;
const MAX_PERCENT = 30;
/** Reminders go out every 12 hours; a payment older than that is shown in red. */
const REMINDER_HOURS = 12;
const CENTS = 100;

export interface WaitingPayment {
  id: string;
  created_at: string;
  kind: Kind;
  amount: number;
  fee_charged: number;
  method: string;
  reference: string | null;
  note: string | null;
  provider: string;
  tenant_id: string | null;
  company: string | null;
  charge_id: string | null;
  charge_price: number | null;
  charge_status: string | null;
  charge_remaining: number;
  unlinked: boolean;
  hours_waiting: number;
}

interface CompanyOption {
  id: string;
  label: string;
}

/** Every company, for the pickers. */
function useCompanies(): CompanyOption[] {
  const { call } = useCall();
  const [rows, setRows] = useState<CompanyOption[]>([]);
  useEffect(() => {
    const load = async () => {
      const r = await call<Array<{ tenant_id?: string; id?: string; name: string }>>('platform_tenants');
      if (Array.isArray(r)) setRows(r.map((x) => ({ id: String(x.tenant_id ?? x.id), label: x.name })));
    };
    load();
  }, [call]);
  return rows;
}

function CompanyPicker({ value, onChange, companies }: { value: string; onChange: (id: string) => void; companies: CompanyOption[] }) {
  return (
    <SearchableDropdown
      items={companies}
      selectedValue={value}
      onChange={onChange}
      placeholder="Choose the company"
      searchPlaceholder="Search companies"
    />
  );
}

/** Reject = void with a reason: the books and the paid-up date go back, the record stays. */
function RejectSheet({ row, onClose, onDone }: { row: WaitingPayment; onClose: () => void; onDone: () => void }) {
  const { call, busy } = useCall();
  const [reason, setReason] = useState('');
  const save = async () => {
    if (await call('platform_void_payment', { p_payment_id: row.id, p_reason: reason.trim() }, 'Payment rejected.')) onDone();
  };
  return (
    <FormSheet
      title="Reject this payment?"
      subtitle={`${row.company ?? 'Not linked'}   ${formatMoney(num(row.amount))}`}
      onClose={onClose}
      footer={
        <div className="flex gap-2 justify-end">
          <button type="button" className={btnQuiet} onClick={onClose}>Keep it</button>
          <button type="button" className={btnDanger} disabled={busy || reason.trim().length < MIN_REASON} onClick={save}>Reject</button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-xs text-app-text-muted">
          It stays on record, marked void, with your reason, and its entry in the books is reversed. If the money was taken on Paystack, return it from the Paystack dashboard.
        </p>
        <Field label="Why"><TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. paid by mistake, wrong company" autoFocus /></Field>
      </div>
    </FormSheet>
  );
}

/** A payment that arrived with no company: say whose it is and what it was for. */
function LinkSheet({ row, onClose, onDone }: { row: WaitingPayment; onClose: () => void; onDone: () => void }) {
  const { call, busy } = useCall();
  const companies = useCompanies();
  const [tenant, setTenant] = useState('');
  const [kind, setKind] = useState<Kind>('subscription');
  const save = async () => {
    if (await call('platform_link_payment', { p_payment_id: row.id, p_tenant_id: tenant, p_kind: kind, p_charge_id: null }, 'Linked.')) onDone();
  };
  return (
    <FormSheet
      title="Whose payment is this?"
      subtitle={`${formatMoney(num(row.amount))}   ${row.method}${row.reference ? ` ${row.reference}` : ''}`}
      onClose={onClose}
      footer={
        <div className="flex gap-2 justify-end">
          <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
          <button type="button" className={btnMain} disabled={busy || !tenant} onClick={save}>Link payment</button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        {row.note ? <p className="text-xs text-app-text-muted">{row.note}</p> : null}
        <Field label="Company"><CompanyPicker value={tenant} onChange={setTenant} companies={companies} /></Field>
        <Field label="It was for" group>
          <Segmented<Kind> size="sm" value={kind} onChange={setKind} options={KIND_OPTIONS} />
        </Field>
        <p className="text-xs text-app-text-muted">After linking you still approve it. A subscription payment must fit the company's current monthly or yearly price.</p>
      </div>
    </FormSheet>
  );
}

/** An amount due for maintenance or development work: the owner then sees it and pays it. */
function MaintenanceDueSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { call, busy } = useCall();
  const companies = useCompanies();
  const [tenant, setTenant] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const save = async () => {
    const r = await call('platform_set_maintenance_due', { p_tenant_id: tenant, p_amount: amount, p_note: note.trim() }, 'Amount due set. The owner can pay it from their plan screen.');
    if (r) onDone();
  };
  return (
    <FormSheet
      title="Set an amount due"
      onClose={onClose}
      footer={
        <div className="flex gap-2 justify-end">
          <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
          <button type="button" className={btnMain} disabled={busy || !tenant || !amount || note.trim().length < MIN_REASON} onClick={save}>Set amount due</button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <Field label="Company"><CompanyPicker value={tenant} onChange={setTenant} companies={companies} /></Field>
        <Field label="Amount (KSh)"><NumberInput value={amount ?? undefined} onChange={(v) => setAmount(v ?? null)} decimals={0} min={0} /></Field>
        <Field label="What it is for"><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. December support and updates" /></Field>
      </div>
    </FormSheet>
  );
}

/** Cash, bank or mobile money for an add-on or maintenance, taken outside Paystack. Approved on entry. */
function RecordOtherSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { call, busy } = useCall();
  const companies = useCompanies();
  const [tenant, setTenant] = useState('');
  const [kind, setKind] = useState<'addon' | 'maintenance'>('maintenance');
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<ManualMethod>('Cash');
  const [reference, setReference] = useState('');
  const [by, setBy] = useState('');
  const [note, setNote] = useState('');
  const cash = method === 'Cash';
  const ready = tenant && amount && (cash ? by.trim().length >= MIN_NAME : reference.trim().length >= MIN_REASON);
  const save = async () => {
    const row = { tenant_id: tenant, kind, amount, method, reference: cash ? null : reference.trim(), received_by: cash ? by.trim() : null, note: note.trim() || null };
    if (await call('platform_record_other_payment', { p_row: row }, 'Payment recorded.')) onDone();
  };
  return (
    <FormSheet
      title="Record an add-on or maintenance payment"
      onClose={onClose}
      footer={
        <div className="flex gap-2 justify-end">
          <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
          <button type="button" className={btnMain} disabled={busy || !ready} onClick={save}>Record payment</button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <Field label="Company"><CompanyPicker value={tenant} onChange={setTenant} companies={companies} /></Field>
        <Field label="For" group>
          <Segmented<'addon' | 'maintenance'> size="sm" value={kind} onChange={setKind} options={[{ id: 'maintenance', label: 'Maintenance' }, { id: 'addon', label: 'Add-on' }]} />
        </Field>
        <Field label="Amount (KSh)"><NumberInput value={amount ?? undefined} onChange={(v) => setAmount(v ?? null)} min={0} /></Field>
        <Field label="Paid by" group>
          <Segmented<ManualMethod> size="sm" value={method} onChange={setMethod} options={MANUAL_METHODS.map((m) => ({ id: m, label: m }))} />
        </Field>
        {cash
          ? <Field label="Who received the cash"><TextInput value={by} onChange={(e) => setBy(e.target.value)} /></Field>
          : <Field label="Payment code or bank reference"><TextInput value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
        <Field label="Note (optional)"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </FormSheet>
  );
}

// ============================================================================================
// Payments waiting for approval
// ============================================================================================
export function ApprovalsSection({ focusId, onChanged }: { focusId?: string | null; onChanged?: () => void }) {
  const { call } = useCall();
  const [rows, setRows] = useState<WaitingPayment[] | null>(null);
  const [linking, setLinking] = useState<WaitingPayment | null>(null);
  const [rejecting, setRejecting] = useState<WaitingPayment | null>(null);
  const [due, setDue] = useState(false);
  const [recording, setRecording] = useState(false);

  const load = useCallback(async () => {
    const r = await call<WaitingPayment[]>('platform_waiting');
    if (r) setRows(r);
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);
  const done = () => {
    setLinking(null);
    setRejecting(null);
    setDue(false);
    setRecording(false);
    load();
    onChanged?.();
  };
  const approve = async (r: WaitingPayment) => {
    if (await call('platform_approve_payment', { p_payment_id: r.id }, 'Approved.')) done();
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-app-text-muted">
        Money that arrived through Paystack for renewals and maintenance. It is already in the books, but nothing is switched on for the company until you approve it here. We email every admin about each one, and again every 12 hours until it is approved or rejected. Sign-ups and plan changes paid online switch on by themselves and do not wait here; you get a "Paid online" email for each, and can void one from the books if the money is not on Paystack.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button type="button" className={btnSave} onClick={() => setRecording(true)} title="Record an add-on or maintenance payment taken in cash, bank or mobile money">
          <Plus size={15} /> Record payment
        </button>
        <button type="button" className={btnWarn} onClick={() => setDue(true)} title="Set an amount a company owes for maintenance or development">
          <Receipt size={15} /> Amount due
        </button>
      </div>
      {rows === null && <Loader />}
      {rows?.length === 0 && <p className="text-sm text-app-text-muted">Nothing is waiting. Every payment has been decided.</p>}
      {rows?.map((r) => (
        <div key={r.id} className={`${card} space-y-2 text-sm ${focusId === r.id ? 'ring-2 ring-amber-500' : ''}`} id={`payment-${r.id}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{r.company ?? 'Not linked to a company yet'}</span>
            <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] font-semibold text-app-text-muted">{r.unlinked ? 'Unlinked' : KIND_TEXT[r.kind]}</span>
            <span className={`ml-auto text-[11px] font-semibold ${r.hours_waiting >= REMINDER_HOURS ? 'text-red-600' : 'text-app-text-muted'}`}>
              waiting {r.hours_waiting < 1 ? 'less than an hour' : `${Math.round(r.hours_waiting)} h`}
            </span>
          </div>
          <p className="tabular-nums">
            <span className="font-bold">{formatMoney(num(r.amount))}</span>
            {num(r.fee_charged) > 0 ? <span className="text-xs text-app-text-muted">   + {formatMoney(num(r.fee_charged))} processing fee</span> : null}
          </p>
          <p className="text-[11px] text-app-text-muted">
            {r.method}{r.reference ? `   ${r.reference}` : ''}   arrived {when(r.created_at)}
          </p>
          {r.charge_id && num(r.charge_remaining) > 0 ? (
            <p className="text-[11px] font-semibold text-amber-600">
              Not enough yet: {formatMoney(num(r.charge_remaining))} of {formatMoney(num(r.charge_price))} is still to pay. You can approve once it adds up.
            </p>
          ) : null}
          {r.note ? <p className="text-[11px] text-app-text-muted">{r.note}</p> : null}
          {/* One row, always: the main action fills the space, Reject sits beside it. */}
          <div className="flex gap-2 border-t border-app-border pt-3">
            {r.unlinked ? (
              <button type="button" className={`${btnInfo} flex-1`} onClick={() => setLinking(r)}><Link2 size={15} /> Link to a company</button>
            ) : (
              <ConfirmButton
                tone="save"
                className="flex-1"
                icon={<CheckCircle2 size={15} />}
                label="Approve"
                question={`Approve ${formatMoney(num(r.amount))} from ${r.company}?`}
                details="This switches on what they paid for: the paid-up date moves, or the add-on turns on. They get their receipt by email."
                confirmLabel="Yes, approve"
                disabled={num(r.charge_remaining) > 0}
                onConfirm={() => approve(r)}
              />
            )}
            <button type="button" className={`${btnStop} flex-1 sm:flex-none`} onClick={() => setRejecting(r)}><XCircle size={15} /> Reject</button>
          </div>
        </div>
      ))}
      {linking && <LinkSheet row={linking} onClose={() => setLinking(null)} onDone={done} />}
      {rejecting && <RejectSheet row={rejecting} onClose={() => setRejecting(null)} onDone={done} />}
      {due && <MaintenanceDueSheet onClose={() => setDue(false)} onDone={done} />}
      {recording && <RecordOtherSheet onClose={() => setRecording(false)} onDone={done} />}
      <PaymentProblems />
    </div>
  );
}

interface PaymentProblem {
  id: string;
  created_at: string;
  email: string | null;
  reference: string | null;
  message: string;
  mpesa_text: string | null;
  company: string | null;
  amount: number | null;
  channel: string | null;
  checkout_status: string | null;
}

/** "Problem with a payment?" messages (20261231013). Each was also emailed to every admin. */
function PaymentProblems() {
  const { call } = useCall();
  const [rows, setRows] = useState<PaymentProblem[] | null>(null);
  useEffect(() => {
    call<PaymentProblem[]>('platform_payment_problems_list').then((r) => r && setRows(r));
  }, [call]);
  if (!rows?.length) return null;
  return (
    <section className="space-y-2 pt-2">
      <h4 className="text-sm font-semibold">Payment problems sent to us</h4>
      <p className="text-xs text-app-text-muted">Answer them by email. Check the payment on Paystack before you promise anything.</p>
      {rows.map((r) => (
        <div key={r.id} className={`${card} space-y-1 text-sm`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{r.email ?? 'Unknown'}</span>
            {r.company ? <span className="text-xs text-app-text-muted">{r.company}</span> : null}
            <span className="ml-auto text-[11px] text-app-text-muted">{when(r.created_at)}</span>
          </div>
          <p className="whitespace-pre-wrap">{r.message}</p>
          <p className="text-[11px] text-app-text-muted">
            {r.reference ?? 'No reference'}
            {r.amount != null ? `   ${formatMoney(num(r.amount))}` : ''}
            {r.checkout_status ? `   ${r.checkout_status}` : ''}
          </p>
          {r.mpesa_text ? <p className="text-[11px] text-app-text-muted font-mono whitespace-pre-wrap">{r.mpesa_text}</p> : null}
        </div>
      ))}
    </section>
  );
}

// ============================================================================================
// The platform books and fee rates
// ============================================================================================
interface LedgerAccount { code: string; name: string; type: string; debit: number; credit: number; balance: number }
interface LedgerEntry { id: string; entry: string; memo: string | null; created_at: string; lines: Array<{ account: string; debit: number; credit: number }> | null }
interface Ledger { accounts: LedgerAccount[]; recent: LedgerEntry[] }
interface FeeRate { channel: 'mpesa' | 'card'; percent: number; flat: number }

const CHANNEL_TEXT: Record<FeeRate['channel'], string> = { mpesa: 'M-Pesa', card: 'Card' };

function FeeRateRow({ rate, onSaved }: { rate: FeeRate; onSaved: () => void }) {
  const { call, busy } = useCall();
  const [percent, setPercent] = useState<number | null>(num(rate.percent));
  const [flat, setFlat] = useState<number | null>(num(rate.flat));
  const bad = percent === null || percent < 0 || percent >= MAX_PERCENT;
  const save = async () => {
    if (await call('platform_save_fee_rate', { p_channel: rate.channel, p_percent: percent, p_flat: flat ?? 0 }, 'Fee rate saved.')) onSaved();
  };
  return (
    <div className={`${card} space-y-3`}>
      <p className="text-sm font-semibold">{CHANNEL_TEXT[rate.channel]}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Percent Paystack takes"><NumberInput value={percent ?? undefined} onChange={(v) => setPercent(v ?? null)} min={0} /></Field>
        <Field label="Flat amount per payment (KSh)"><NumberInput value={flat ?? undefined} onChange={(v) => setFlat(v ?? null)} min={0} /></Field>
      </div>
      <button type="button" className={btnQuiet} disabled={busy || bad} onClick={save}>Save</button>
    </div>
  );
}

type PayWays = Record<'mpesa' | 'card' | 'wallet', boolean>;
const WAY_TEXT: ReadonlyArray<{ id: keyof PayWays; label: string; description: string }> = [
  { id: 'mpesa', label: 'M-Pesa', description: 'A prompt on their phone.' },
  { id: 'card', label: 'Card', description: "On Paystack's page. Cards already saved still renew by themselves when this is off." },
  { id: 'wallet', label: 'Google Pay and Apple Pay', description: "On Paystack's page." },
];

/** How companies can pay us (20261231039). Saved at once; at least one stays on. */
function PayWaysCard() {
  const { call, busy } = useCall();
  const [ways, setWays] = useState<PayWays | null>(null);
  const load = useCallback(async () => {
    const r = await call<PayWays>('platform_pay_ways');
    if (r) setWays(r);
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);
  if (!ways) return <Loader />;
  const on = Object.values(ways).filter(Boolean).length;
  const change = async (id: keyof PayWays, value: boolean) => {
    const next = { ...ways, [id]: value };
    setWays(next);
    await call('platform_set_pay_ways', { p_mpesa: next.mpesa, p_card: next.card, p_wallet: next.wallet }, 'Saved. Companies see it at their next payment.');
    await load();
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-app-text-muted">What companies can choose when they pay us. At least one stays on.</p>
      <div className={`${card} space-y-4`}>
        {WAY_TEXT.map((w) => (
          <Switch
            key={w.id}
            label={w.label}
            description={w.description}
            checked={ways[w.id]}
            disabled={busy || (ways[w.id] && on === 1)}
            onChange={(v) => void change(w.id, v)}
          />
        ))}
      </div>
    </div>
  );
}

export function LedgerSection() {
  const { call } = useCall();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [rates, setRates] = useState<FeeRate[]>([]);
  const [tab, setTab] = useState<'books' | 'fees' | 'ways'>('books');
  const load = useCallback(async () => {
    const [l, f] = await Promise.all([call<Ledger>('platform_ledger'), call<FeeRate[]>('platform_fee_rates_list')]);
    if (l) setLedger(l);
    if (f) setRates(f);
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const accounts = ledger?.accounts ?? [];
    return {
      debit: accounts.reduce((s, a) => s + num(a.debit), 0),
      credit: accounts.reduce((s, a) => s + num(a.credit), 0),
      held: accounts.filter((a) => a.type === 'asset').reduce((s, a) => s + num(a.balance), 0),
      income: accounts.filter((a) => a.type === 'income').reduce((s, a) => s + num(a.balance), 0),
      spent: accounts.filter((a) => a.type === 'expense').reduce((s, a) => s + num(a.balance), 0),
    };
  }, [ledger]);

  if (!ledger) return <Loader />;
  const balanced = Math.round((totals.debit - totals.credit) * CENTS) === 0;
  return (
    <div className="space-y-4">
      <Segmented<'books' | 'fees' | 'ways'> size="sm" value={tab} onChange={setTab} options={[{ id: 'books', label: 'Books' }, { id: 'fees', label: 'Fee rates' }, { id: 'ways', label: 'Ways to pay' }]} />
      {tab === 'ways' ? <PayWaysCard /> : tab === 'books' ? (
        <>
          <StatGrid>
            <StatTile label="Money held" value={formatMoney(totals.held)} note="Paystack, cash, bank, mobile money" tone="emerald" />
            <StatTile label="Income" value={formatMoney(totals.income)} note="Subscriptions, add-ons, maintenance, fees paid by customers" tone="emerald" />
            <StatTile label="Paystack fees" value={formatMoney(totals.spent)} tone="rose" />
            <StatTile label="Debits and credits" value={balanced ? 'Agree' : 'Do not agree'} note={`${formatMoney(totals.debit)} / ${formatMoney(totals.credit)}`} tone={balanced ? 'slate' : 'red'} />
          </StatGrid>
          <div className={card}>
            <ul className="divide-y divide-app-border/60">
              {ledger.accounts.map((a) => (
                <li key={a.code} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{a.name}</span>
                  <span className="tabular-nums font-semibold">{formatMoney(num(a.balance))}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs font-semibold text-app-text-muted">Latest entries</p>
          <div className="space-y-1.5">
            {ledger.recent.length === 0 && <p className="text-sm text-app-text-muted">No entries yet.</p>}
            {ledger.recent.map((e) => (
              <div key={e.id} className="rounded-xl bg-app-card ring-1 ring-app-border px-3 py-2 text-xs">
                <p className="font-semibold">{e.memo ?? e.entry}   <span className="font-normal text-app-text-muted">{when(e.created_at)}</span></p>
                <p className="text-app-text-muted">
                  {(e.lines ?? []).map((l) => `${l.account} ${num(l.debit) > 0 ? `Dr ${formatMoney(num(l.debit))}` : `Cr ${formatMoney(num(l.credit))}`}`).join('   ')}
                </p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-app-text-muted">
            The customer pays Paystack's fee on top of the price. Set each channel to what Paystack really takes: percent, plus any flat amount. Every payment is checked against Paystack's actual fee, and we email the admins when they differ by more than KSh 1.00.
          </p>
          {rates.map((r) => <FeeRateRow key={r.channel} rate={r} onSaved={load} />)}
        </div>
      )}
    </div>
  );
}
