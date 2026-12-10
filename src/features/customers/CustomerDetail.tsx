// The customer page: read only. Every action opens a sheet over it, so the page never jumps.
// Phones: one column. Wide screens: activity on the left, details and rewards on the right.
import { useEffect, useState } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { useBusinessStore } from '../../stores/businessStore';
import { useUiStore } from '../../stores/uiStore';
import { hasRolePermission, type PermissionCode } from '../../utils/permissions';
import { formatCurrency } from '../../utils/helpers';
import { usePointsEnabled } from '../../services/loyalty/pointValue';
import { useDeliveryZones } from '../../components/CustomerDetailsFields';
import { InvoiceSheet } from '../../components/invoices/InvoiceSheet';
import { EmailDocumentSheet } from '../../components/EmailDocumentSheet';
import { ReceiptSheet } from '../../components/receipts/ReceiptSheet';
import CustomerRewards from '../../components/CustomerRewards';
import CustomerReferralCard from '../../components/loyalty/CustomerReferralCard';
import CustomerRegularOrders from '../../components/regular/CustomerRegularOrders';
import { NO_EMAIL_PLACEHOLDER } from '../../services/customerMerge';
import type { InvoiceDocument } from '../../services/invoice/types';
import type { Customer, Transaction } from '../../types';
import { balanceSummary, quickActionState, type PayMode } from './customerSummary';
import { useCustomerDetail } from './useCustomerDetail';
import { exportCustomerData } from '../../services/customerExport';
import { toUserMessage } from '../../utils/userError';
import { DetailTopBar } from './DetailTopBar';
import { CustomerSummaryCard } from './CustomerSummaryCard';
import { ActivitySection } from './ActivitySection';
import { InvoicesSection } from './InvoicesSection';
import { DetailsSection } from './DetailsSection';
import { PaySheet } from './sheets/PaySheet';
import { MessageSheet } from './sheets/MessageSheet';
import { EditCustomerSheet } from './sheets/EditCustomerSheet';

export type OpenSheet =
  | null
  | { kind: 'pay'; mode: PayMode }
  | { kind: 'message' }
  | { kind: 'edit' }
  | { kind: 'invoice' }
  | { kind: 'statement' };

interface Props {
  customerId: string;
  listCollapsed: boolean;
  onClose: () => void;
  onOpenList: () => void;
  onDelete: (c: Customer) => void;
  onErase: (c: Customer) => void;
}

const scrollToSection = (id: string) =>
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

export function CustomerDetail({ customerId, listCollapsed, onClose, onOpenList, onDelete, onErase }: Props) {
  const { currentEmployee, activeBusinessId, showToast } = useAppStore();
  const role = currentEmployee?.role;
  const can = (permission: PermissionCode) => (role ? hasRolePermission(role, permission) : false);
  const canInvoice = can('customers.debts');
  const pointsOn = usePointsEnabled(activeBusinessId);
  const zones = useDeliveryZones(activeBusinessId);
  const shopName = useBusinessStore((st) => st.businesses.find((b) => b.id === st.activeBusinessId)?.name) || 'us';
  const data = useCustomerDetail(customerId);
  const { customer } = data;

  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [openInvoice, setOpenInvoice] = useState<InvoiceDocument | null>(null);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [invoiceView, setInvoiceView] = useState<'active' | 'archived'>('active');

  // Another customer: close anything open, so no action runs against the wrong person.
  useEffect(() => {
    setSheet(null);
    setOpenInvoice(null);
    setReceiptTx(null);
    setInvoiceView('active');
  }, [customerId]);

  // Search jumps: an account entry scrolls to Activity; an invoice opens once the list is in.
  const searchTarget = useUiStore((st) => st.searchTarget);
  useEffect(() => {
    if (searchTarget?.kind !== 'ledger' && searchTarget?.kind !== 'invoice') return;
    if (searchTarget.customerId !== customerId) return;
    if (searchTarget.kind === 'ledger') {
      scrollToSection('customer-activity');
      useUiStore.getState().setSearchTarget(null);
      return;
    }
    if (data.invoicesState === 'loading') return;
    const found = data.invoices.find((i) => i.id === searchTarget.invoiceId);
    if (found) {
      if (found.archivedAt) setInvoiceView('archived');
      setOpenInvoice(found.document);
      scrollToSection('customer-invoices');
    }
    useUiStore.getState().setSearchTarget(null);
  }, [searchTarget, customerId, data.invoices, data.invoicesState]);

  if (!customer) return null;
  const balance = balanceSummary(customer);
  const actions = quickActionState(customer);
  const close = () => setSheet(null);

  const onInvoice = () => {
    if (canInvoice && balance.owes > 0) setSheet({ kind: 'invoice' });
    else scrollToSection('customer-invoices');
  };

  const rewards = (
    <>
      <CustomerRewards customer={customer} formatCurrency={formatCurrency} />
      <CustomerReferralCard customer={customer} />
      <CustomerRegularOrders customer={customer} />
    </>
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      {listCollapsed && (
        <button
          type="button"
          onClick={onOpenList}
          className="hidden lg:flex fixed left-3 bottom-6 z-30 items-center gap-1.5 px-3 min-h-10 rounded-xl bg-app-card ring-1 ring-app-border text-sm font-medium shadow-sm hover:bg-app-bg cursor-pointer"
        >
          <PanelLeftOpen size={16} /> Customers
        </button>
      )}

      <DetailTopBar
        customer={customer}
        balance={balance}
        onClose={onClose}
        onEdit={() => setSheet({ kind: 'edit' })}
        onStatement={canInvoice ? () => setSheet({ kind: 'statement' }) : undefined}
        onDelete={can('customers.delete') ? () => onDelete(customer) : undefined}
        onErase={can('customers.erase') ? () => onErase(customer) : undefined}
        onExport={can('customers.export') ? async () => {
          try {
            const name = await exportCustomerData(customer.id, customer.name);
            showToast('Saved', `${name}: everything held about ${customer.name}.`, undefined, 'success');
          } catch (err) {
            showToast("Couldn't export", toUserMessage(err, 'Please try again.'), undefined, 'error');
          }
        } : undefined}
      />

      <div className="max-w-6xl mx-auto w-full px-3 sm:px-4 lg:px-5 pt-3 pb-nav lg:pb-8 grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-3">
          <CustomerSummaryCard
            customer={customer}
            balance={balance}
            can={actions}
            pointsOn={pointsOn}
            zones={zones}
            onMessage={() => setSheet({ kind: 'message' })}
            onPay={() => setSheet({ kind: 'pay', mode: balance.owes > 0 ? 'pay' : 'topup' })}
            onInvoice={onInvoice}
          />
          <ActivitySection events={data.timeline} state={data.timelineState} onOpenReceipt={setReceiptTx} />
          <InvoicesSection
            invoices={data.invoices}
            setInvoices={data.setInvoices}
            state={data.invoicesState}
            error={data.invoicesError}
            canInvoice={canInvoice}
            view={invoiceView}
            onViewChange={setInvoiceView}
            onOpen={setOpenInvoice}
            onReload={() => void data.reloadInvoices()}
            onStatement={() => setSheet({ kind: 'statement' })}
          />
          <div className="lg:hidden space-y-3">{rewards}</div>
        </div>
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <DetailsSection customer={customer} pointsOn={pointsOn} onEdit={() => setSheet({ kind: 'edit' })} />
          <div className="hidden lg:block space-y-3">{rewards}</div>
        </div>
      </div>

      {sheet?.kind === 'pay' && <PaySheet customer={customer} initialMode={sheet.mode} onClose={close} onDone={() => void data.reload()} />}
      {sheet?.kind === 'message' && <MessageSheet customer={customer} shopName={shopName} onClose={close} />}
      {sheet?.kind === 'edit' && <EditCustomerSheet customer={customer} onClose={close} />}
      {sheet?.kind === 'statement' && (
        <EmailDocumentSheet
          type="statement"
          id={customer.id}
          title={`statement for ${customer.name}`}
          defaultTo={customer.email && customer.email !== NO_EMAIL_PLACEHOLDER ? customer.email : ''}
          onClose={close}
        />
      )}
      <InvoiceSheet
        customer={sheet?.kind === 'invoice' ? customer : null}
        issued={openInvoice}
        onClose={() => {
          if (sheet?.kind === 'invoice') close();
          setOpenInvoice(null);
        }}
        onIssued={() => void data.reloadInvoices()}
      />
      <ReceiptSheet transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </div>
  );
}

export default CustomerDetail;
