// Refund some or all of a till sale. The sale stays in the Sales Log; a credit note is made
// and the customer gets the money back (cash, M-Pesa, …), into their wallet, or off the debt
// this sale left. Ticking "Put back in stock" returns the items to stock.
// Money back is never more than the sale actually received. Cash is paid at the counter; other
// money counts as paid only with the code of the money sent back, otherwise it is saved as
// "To pay" and finished later in Payments > Reconcile (20261224003). Each sheet sends one
// request key, so a retry after a lost connection never records the refund twice.
import SearchableDropdown from '../SearchableDropdown';
import { Checkbox } from '../shared/Checkbox';
import { displayName } from '../../utils/stringUtils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Undo2, Pencil } from 'lucide-react';
import { useCartStore, type CarriedMoney } from '../../stores/cartStore';
import { useInventoryStore } from '../../stores/inventoryStore';
import { useCustomerStore } from '../../stores/customerStore';
import { useUiStore } from '../../stores/uiStore';
import type { CartItem } from '../../types';
import { FormSheet, Field, primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { useNotificationStore } from '../../stores/notificationStore';
import { useBusinessStore } from '../../stores/businessStore';
import { toUserMessage } from '../../utils/userError';
import { formatCurrency } from '../../utils/helpers';
import {
  createCreditNote, loadSaleRefund, REFUND_EVENT, EDIT_REFUND_REASON, refundPreview, MONEY_METHODS,
  type MoneyMethod, type SaleRefundInfo, type Settlement,
} from '../../services/salesDocs';
import { NumberInput, TextInput } from '../shared/Input';
import { QTY_DECIMALS } from '../../utils/money';
import { newUuid } from '../../utils/idUtils';
import { isNetworkError } from '../../services/offline/salesOutbox';
import { Loader } from '@/src/components/shared/Loader';

interface Props {
  transactionId: string;
  onClose: () => void;
  onDone?: (creditNoteId: string) => void;
  /** 'edit': take the whole sale back, then open its items in the till to fix and charge again. */
  mode?: 'refund' | 'edit';
}

const EDIT_REASON = EDIT_REFUND_REASON;

const REASONS = ['Returned', 'Damaged or spoilt', 'Wrong item', 'Wrong price', 'Customer changed their mind'];

export function RefundSheet({ transactionId, onClose, onDone, mode = 'refund' }: Props) {
  const editing = mode === 'edit';
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const showToast = useNotificationStore((s) => s.showToast);
  const [info, setInfo] = useState<SaleRefundInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState(editing ? EDIT_REASON : REASONS[0]);
  // 'keep' (Edit only): the money stays here and pays for the fixed sale.
  const [settlement, setSettlement] = useState<Settlement | 'keep'>(editing ? 'keep' : 'refund');
  const [method, setMethod] = useState<MoneyMethod>('Cash');
  const [returnStock, setReturnStock] = useState(true);
  const [payCode, setPayCode] = useState('');
  // One key per refund request: sending it again returns the refund already made.
  const clientRef = useRef(newUuid());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadSaleRefund(transactionId)
      .then((r) => {
        if (!live) return;
        setInfo(r);
        // Everything still refundable is ticked to start with.
        setQty(Object.fromEntries(r.lines.filter((l) => l.left > 0).map((l) => [l.id, l.left])));
        const paid = r.paymentMethod as MoneyMethod;
        if (MONEY_METHODS.includes(paid)) setMethod(paid);
        if (r.owedOnSale > 0) setSettlement('debt');
        else if (editing && r.moneyBackLeft <= 0) setSettlement('refund');
      })
      .catch((err) => live && setLoadError(toUserMessage(err, 'Could not load this sale.')));
    return () => { live = false; };
  }, [transactionId, editing]);

  const preview = useMemo(() => (info ? refundPreview(info.lines, qty) : { net: 0, vat: 0, total: 0 }), [info, qty]);
  const blocked = info && !info.fullAccess && !info.today;
  const nothingLeft = info && info.lines.every((l) => l.left <= 0);
  // Money other than cash is paid out only when its code is known; until then it is owed.
  const owedLater = settlement === 'refund' && method !== 'Cash' && !payCode.trim();

  const submit = async () => {
    if (!info || !businessId || busy) return;
    // The fixed sale opens in the till, which is taken while a customer is paying.
    if (editing && useCartStore.getState().payLock) return setError('Finish the sale being paid in POS first.');
    if (preview.total <= 0) return setError('Choose items and how many came back.');
    if (!reason.trim()) return setError('Say why.');
    if (settlement === 'debt' && preview.total > info.owedOnSale + 0.01) {
      return setError(`Only ${formatCurrency(info.owedOnSale)} is owed on this sale. Refund the rest elsewhere.`);
    }
    if (settlement !== 'debt' && preview.total > info.moneyBackLeft + 0.05) {
      return setError(info.moneyBackLeft <= 0
        ? 'Nothing paid yet, so no money goes back.'
        : `Only ${formatCurrency(info.moneyBackLeft)} of this sale is left to refund.`);
    }
    setError(null);
    setBusy(true);
    try {
      const id = await createCreditNote(businessId, {
        transactionId, quantities: qty, reason, method, returnStock: editing ? true : returnStock,
        settlement: settlement === 'keep' ? 'refund' : settlement, holdForFix: settlement === 'keep',
        reference: settlement === 'keep' ? undefined : payCode, clientRef: clientRef.current,
      });
      window.dispatchEvent(new Event(REFUND_EVENT));
      onDone?.(id);
      if (editing) openInTill(info, settlement === 'keep' ? { creditNoteId: id, amount: preview.total, receipt: info.receipt, method } : null);
      else if (owedLater) showToast('Refund to pay', `${info.receipt} ${formatCurrency(preview.total)} by ${method}. Finish in Reconcile.`, undefined, 'info');
      else showToast('Refund paid', `${info.receipt}   ${formatCurrency(preview.total)} by ${method}`, undefined, 'success');
      onClose();
    } catch (err) {
      // The same request key goes with a retry, so tapping again can't refund twice.
      setError(isNetworkError(err)
        ? 'Connection dropped. Tap Refund again; no double record.'
        : toUserMessage(err, 'Could not record the refund.'));
    } finally {
      setBusy(false);
    }
  };

  // After the sale is taken back: its items go into the till at the prices they sold for,
  // for the same customer, so the person fixes what was wrong and charges again.
  const openInTill = (sale: SaleRefundInfo, carry: CarriedMoney | null) => {
    const products = useInventoryStore.getState().products;
    const items: CartItem[] = [];
    const skipped: string[] = [];
    for (const l of sale.lines) {
      const n = qty[l.id] || 0;
      if (n <= 0) continue;
      const product = l.productId ? products.find((p) => p.id === l.productId) : undefined;
      if (!product) { skipped.push(displayName(l.name)); continue; }
      items.push({ product: { ...product, price: Math.round(l.unitNet * 100) / 100, priceIncludesVat: false }, quantity: n, discountPercentage: 0 });
    }
    const customer = sale.customerId ? useCustomerStore.getState().customers.find((c) => c.id === sale.customerId) ?? null : null;
    // A sale already on the till is put on hold, not lost.
    useCartStore.getState().holdSale();
    useCartStore.setState({ cart: items, selectedCustomer: customer, quote: null, carry });
    useUiStore.getState().setActiveTab('pos');
    showToast(
      'Sale taken back',
      [
        carry ? `${formatCurrency(carry.amount)} already paid counts. Charge only the rest.`
          : owedLater ? `${formatCurrency(preview.total)} by ${method} is not sent back yet. Finish in Reconcile.`
          : 'Fix it in the till and charge again.',
        skipped.length ? `Not found: ${skipped.join(', ')}` : '',
      ].filter(Boolean).join(' '),
      undefined,
      skipped.length || (!carry && owedLater) ? 'info' : 'success',
    );
  };

  const choices: { id: Settlement | 'keep'; label: string; hint: string; hidden?: boolean }[] = [
    { id: 'keep', label: 'Use it for the fixed sale', hint: 'They pay only the difference', hidden: !editing || !info || info.moneyBackLeft <= 0 },
    { id: 'refund', label: 'Give money back', hint: 'Takes it out of the money you hold' },
    { id: 'wallet', label: 'Into their wallet', hint: 'They spend it next time', hidden: !info?.customerId },
    { id: 'debt', label: 'Off their debt', hint: info ? `${formatCurrency(info.owedOnSale)} still owed on this sale` : '', hidden: !info || info.owedOnSale <= 0 },
  ];

  return (
    <FormSheet
      wide
      title={info ? `${editing ? 'Edit' : 'Refund'} ${info.receipt}` : editing ? 'Edit sale' : 'Refund'}
      subtitle={info ? `${info.customerName || 'Walk-in'}   ${formatCurrency(info.finalTotal)}${info.refunded ? `   ${formatCurrency(info.refunded)} refunded before` : ''}${info.refundOwed > 0 ? `   ${formatCurrency(info.refundOwed)} still to pay out` : ''}` : undefined}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto self-center text-sm">{settlement === 'keep' ? 'Kept for the fixed sale' : 'Back to customer'} <b className="tabular-nums">{formatCurrency(preview.total)}</b></span>
          <button className={secondaryBtn} onClick={onClose}>Cancel</button>
          <button className={primaryBtn} disabled={busy || !info || !!blocked || !!nothingLeft} onClick={() => void submit()}>
            {editing ? <Pencil size={15} /> : <Undo2 size={15} />} {busy ? 'Saving…' : editing ? 'Take back and fix in till' : owedLater ? 'Save as to pay' : 'Refund'}
          </button>
        </>
      }
    >
      {loadError ? (
        <div className="text-center space-y-2 py-4">
          <p className="text-sm text-red-600 dark:text-red-400">{loadError}</p>
          <button onClick={onClose} className="inline-flex items-center gap-1.5 text-sm underline cursor-pointer"><RotateCcw size={14} /> Close</button>
        </div>
      ) : !info ? (
        <Loader />
      ) : (
        <>
          {blocked && <p className="text-xs rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 p-3">Only today's sales can be refunded. Ask manager.</p>}
          {nothingLeft && <p className="text-xs rounded-xl bg-app-bg p-3 text-app-text-muted">Everything on this sale was already refunded.</p>}
          <p className="text-[11px] text-app-text-muted">
            {editing
              ? 'Sale is undone and reopened in the till.'
              : 'A credit note is made.'}
          </p>

          <div className="rounded-2xl ring-1 ring-app-border divide-y divide-app-border/60">
            {info.lines.map((l) => (
              <div key={l.id} className="flex items-center gap-3 px-3 py-2">
                {!editing && <Checkbox checked={(qty[l.id] || 0) > 0} onChange={(on) => setQty((q) => ({ ...q, [l.id]: on ? l.left : 0 }))} disabled={l.left <= 0} ariaLabel={`Refund ${displayName(l.name)}`} />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm truncate">{displayName(l.name)}</p>
                  <p className="text-[11px] text-app-text-muted">
                    {l.left < l.quantity ? `${l.left} of ${l.quantity} left` : `${l.quantity} sold`}   {formatCurrency(l.unitNet * (1 + l.vatRate / 100))} each
                  </p>
                </div>
                {editing ? (
                  <span className="text-sm tabular-nums">× {l.left}</span>
                ) : <NumberInput decimals={QTY_DECIMALS}
                  min={0}
                  max={l.left}
                  aria-label={`How many ${l.name} came back`}
                  value={qty[l.id] ?? ''}
                  disabled={l.left <= 0}
                  onChange={(v) => setQty((q) => ({ ...q, [l.id]: Math.max(0, Math.min(l.left, (v ?? 0) || 0)) }))} className="w-20" inputClassName="text-right"
                />}
              </div>
            ))}
          </div>

          {!editing && <Field label="Why">
            <SearchableDropdown
              items={[...REASONS.map((r) => ({ id: r, label: r })), { id: '__other', label: 'Something else…' }]}
              selectedValue={REASONS.includes(reason) ? reason : '__other'}
              onChange={(v) => setReason(v === '__other' ? '' : v)}
              placeholder="Choose why"
            />
            {!REASONS.includes(reason) && (
              <TextInput autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Say why" className="mt-2" />
            )}
          </Field>}

          <div className="space-y-2">
            <p className="text-xs font-medium text-app-text-muted">{editing ? 'Money already paid' : 'How they get it back'}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {choices.filter((c) => !c.hidden).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={settlement === c.id}
                  onClick={() => setSettlement(c.id)}
                  className={`text-left rounded-xl px-3 py-2 ring-1 cursor-pointer ${settlement === c.id ? 'ring-amber-500 bg-amber-500/10' : 'ring-app-border'}`}
                >
                  <span className="block text-sm font-medium">{c.label}</span>
                  <span className="block text-[11px] text-app-text-muted">{c.hint}</span>
                </button>
              ))}
            </div>
            {settlement === 'refund' && (
              <>
                <Field label="Paid back from">
                  <SearchableDropdown items={MONEY_METHODS.map((m) => ({ id: m, label: m === info.paymentMethod ? `${m} (how they paid)` : m }))} selectedValue={method} onChange={(v) => setMethod(v as MoneyMethod)} placeholder="Choose the account" />
                </Field>
                {method !== 'Cash' && (
                  <Field label={`Code of the ${method} money sent back`}>
                    <TextInput value={payCode} onChange={(e) => setPayCode(e.target.value)} maxLength={40} placeholder="e.g. QK12AB34CD" autoCapitalize="characters" autoComplete="off" spellCheck={false} inputClassName="uppercase tracking-wide" />
                    <span className="block mt-1 text-[11px] text-app-text-muted">
                      {owedLater ? 'No code? Leave empty; saved as To pay.' : 'The money leaves this account now.'}
                    </span>
                  </Field>
                )}
                {info.moneyBackLeft < info.finalTotal && (
                  <p className="text-[11px] text-app-text-muted">Up to {formatCurrency(info.moneyBackLeft)} can go back as money.</p>
                )}
              </>
            )}
          </div>

          {!editing && <label className="flex items-start gap-2 text-sm cursor-pointer">
            <Checkbox checked={returnStock} onChange={(on) => setReturnStock(on)} />
            <span>Put items back in stock. Off if spoilt.</span>
          </label>}
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </>
      )}
    </FormSheet>
  );
}

export default RefundSheet;
