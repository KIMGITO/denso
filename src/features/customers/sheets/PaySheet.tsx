// Pay debt, top up, pay wallet money back, or add to debt: one sheet, four modes. Each mode is one
// server function, so the customer's balance, the Payments balance and the books move together.
// Money that comes in or goes out (pay, top up, pay back) says how (20261231099).
import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { FormSheet, primaryBtn } from '../../../components/shared/FormSheet';
import { Segmented, ChoiceGrid, type ChoiceOption } from '../../../components/shared/Choice';
import { Field, NumberInput, TextInput } from '../../../components/shared/Input';
import { useAppStore } from '../../../stores/appStore';
import { usePaymentMethods } from '../../../hooks/usePaymentMethods';
import { openPaymentPrompt, usePromptProviders } from '../../PaymentPromptView';
import { formatMoney } from '../../../utils/money';
import { toUserMessage } from '../../../utils/userError';
import type { Customer, MoneyMethod } from '../../../types';
import { balanceSummary, payBlockReason, type PayMode } from '../customerSummary';
import { Loader } from '@/src/components/shared/Loader';

interface Props {
  customer: Customer;
  initialMode: PayMode;
  onClose: () => void;
  /** Called after the money was recorded, before the sheet closes. */
  onDone: () => void;
}

const MODES: ChoiceOption<PayMode>[] = [
  { id: 'pay', label: 'Pay debt' },
  { id: 'topup', label: 'Top up' },
  { id: 'use', label: 'Pay back' },
  { id: 'add', label: 'Add debt' },
];

const CODE_METHODS: MoneyMethod[] = ['M-Pesa', 'Airtel Money', 'Bank'];

const BUTTON_LABEL: Record<PayMode, string> = {
  pay: 'Record payment',
  topup: 'Add to wallet',
  use: 'Pay back from wallet',
  add: 'Add to debt',
};

const HINT: Record<PayMode, string> = {
  pay: 'Money paid towards what they owe.',
  topup: 'Money kept for their next purchases.',
  use: 'Give wallet money back to them.',
  add: 'For an old balance owed outside a sale.',
};

export function PaySheet({ customer, initialMode, onClose, onDone }: Props) {
  const { currentEmployee, payCustomerDebt, depositCustomerWallet, spendCustomerWallet, adjustCustomerDebt, showToast } =
    useAppStore();
  const payMethods = usePaymentMethods();
  const promptProviders = usePromptProviders();
  const [mode, setMode] = useState<PayMode>(initialMode);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<MoneyMethod>('M-Pesa');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const { owes, wallet, owesText, walletText } = balanceSummary(customer);
  // Money coming in by M-Pesa, Airtel Money or bank needs its code, as at the till (20261231101).
  const needsCode = (mode === 'pay' || mode === 'topup') && CODE_METHODS.includes(method);
  const blocked = payBlockReason(mode, amount, owes, wallet) ?? (needsCode && amount > 0 && code.trim().length < 6
    ? `Enter the ${method === 'Bank' ? 'bank' : method} code from the message.` : null);
  const cashier = currentEmployee?.name || 'System';

  useEffect(() => {
    if (!payMethods.includes(method)) setMethod(payMethods[0]);
  }, [payMethods, method]);

  // Each mode: the store call (same arguments and idempotency key prefix as before) and its toast.
  const RUN: Record<PayMode, () => { call: Promise<void>; title: string; text: string }> = {
    pay: () => ({
      call: payCustomerDebt(customer.id, amount, method, cashier, note, `pay-${Date.now()}`, needsCode ? code : undefined),
      title: 'Payment recorded',
      text: `${formatMoney(amount)} by ${method} from ${customer.name}.`,
    }),
    topup: () => ({
      call: depositCustomerWallet(customer.id, amount, method, cashier, note, `dep-${Date.now()}`, needsCode ? code : undefined),
      title: 'Wallet topped up',
      text: `${formatMoney(amount)} by ${method} added for ${customer.name}.`,
    }),
    use: () => ({
      call: spendCustomerWallet(customer.id, amount, method, cashier, note, `spend-${Date.now()}`),
      title: 'Wallet money paid back',
      text: `${formatMoney(amount)} by ${method} paid back to ${customer.name}.`,
    }),
    add: () => ({
      call: adjustCustomerDebt(customer.id, amount, 'add', cashier, note, `debt-${Date.now()}`),
      title: 'Debt added',
      text: `${formatMoney(amount)} added to what ${customer.name} owes.`,
    }),
  };

  const save = async () => {
    if (blocked || busy) return;
    setBusy(true);
    try {
      const run = RUN[mode]();
      await run.call;
      showToast(run.title, run.text, undefined, 'success');
      onDone();
      onClose();
    } catch (err) {
      showToast('Not saved', toUserMessage(err, 'That did not go through. Try again.'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet
      title={customer.name}
      subtitle={`Owes ${owesText} · Wallet ${walletText}`}
      onClose={onClose}
      footer={
        <div className="w-full">
          {blocked && amount > 0 && <p className="mb-2 text-xs text-red-600 dark:text-red-400">{blocked}</p>}
          <button type="button" disabled={!!blocked || busy} onClick={save} className={`${primaryBtn} w-full h-11`}>
            {busy ? <Loader size="inline" px={16} /> : <Check size={16} />}
            {BUTTON_LABEL[mode]}
          </button>
        </div>
      }
    >
      <Segmented options={MODES} value={mode} onChange={setMode} size="lg" ariaLabel="What to record" />
      <p className="text-xs text-app-text-muted">{HINT[mode]}</p>

      <Field label="Amount (KSh)">
        <NumberInput
          autoFocus
          min={0}
          placeholder="0"
          value={amount === 0 ? '' : amount}
          onChange={(v) => setAmount(Math.max(0, v ?? 0))}
          inputClassName="font-semibold tabular-nums"
        />
      </Field>
      {mode === 'pay' && owes > 0 && amount !== owes && (
        <button type="button" onClick={() => setAmount(owes)} className="text-sm font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer">
          Pay all {owesText}
        </button>
      )}

      {mode !== 'add' && (
        <Field label={mode === 'use' ? 'Paid back by' : 'Paid by'}>
          <ChoiceGrid
            options={payMethods.map((m) => ({ id: m, label: m }))}
            value={method}
            onChange={setMethod}
            columns="grid-cols-2 sm:grid-cols-3"
            compact
            ariaLabel={mode === 'use' ? 'Paid back by' : 'Paid by'}
          />
        </Field>
      )}

      {needsCode && (
        <Field label={`${method === 'Bank' ? 'Bank' : method} code`}>
          <TextInput
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
            placeholder="e.g. QHX3K9P2ZT"
            autoCapitalize="characters"
            maxLength={40}
          />
        </Field>
      )}

      <Field label="Note (optional)">
        <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason" />
      </Field>

      {mode === 'pay' && promptProviders.length > 0 && (
        <button
          type="button"
          onClick={() => openPaymentPrompt({ customerId: customer.id, phone: customer.phone, amount: amount > 0 ? amount : owes })}
          className="text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          Send a payment prompt to their phone
        </button>
      )}
    </FormSheet>
  );
}

export default PaySheet;
