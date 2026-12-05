// Customers: the list on the left (the whole screen on phones) and the open customer's page.
// The page and its sheets live in ./customers/ (docs/superpowers/specs/2026-12-05-customer-detail-design.md).
import React, { useEffect, useState } from 'react';
import { ChevronDown, RefreshCw, ShieldAlert, Award } from 'lucide-react';
import { confirmDelete } from '../components/DeleteImpact';
import { appDialog } from '../components/AppDialog';
import { toUserMessage } from '../utils/userError';
import { titleCase, searchMatch } from '../utils/stringUtils';
import { FormSheet, primaryBtn, secondaryBtn } from '../components/shared/FormSheet';
import { Field, TextArea } from '../components/shared/Input';
import { useOverlay } from '../hooks/useOverlay';
import { useAppStore } from '../stores/appStore';
import { useCustomerStore } from '../stores/customerStore';
import { useUiStore } from '../stores/uiStore';
import { usePointsEnabled } from '../services/loyalty/pointValue';
import { hasRolePermission, type PermissionCode } from '../utils/permissions';
import { normalizePhone } from '../../website/src/customerProfile';
import CustomerDetailsFields, {
  checkDetails,
  detailsToCustomer,
  emptyDetails,
  useDeliveryZones,
  type CustomerDetailsDraft,
  type DetailsErrors,
} from '../components/CustomerDetailsFields';
import CustomerGroupFields, { type CustomerGroupValues } from '../components/CustomerGroupFields';
import DuplicateCustomers from '../components/DuplicateCustomers';
import { InvoiceSheet } from '../components/invoices/InvoiceSheet';
import { EmailDocumentSheet } from '../components/EmailDocumentSheet';
import { eraseCustomer, findDuplicateCustomers, phoneKey, NO_EMAIL_PLACEHOLDER } from '../services/customerMerge';
import type { Customer } from '../types';
import { CustomerList } from './customers/CustomerList';
import { CustomerDetail } from './customers/CustomerDetail';

const NEW_GROUPS: CustomerGroupValues = {
  customerType: 'individual',
  paymentTerms: 'pay_now',
  deliveryFrequency: 'none',
  notifyService: true,
  notifyPromotions: false,
};

const LIST_COLLAPSED_KEY = 'kkm_loyalty_list_collapsed';

const readCollapsed = () => {
  try {
    return localStorage.getItem(LIST_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
};

export default function CustomersView() {
  const { customers, addCustomer, currentEmployee, deleteCustomer, selectedCustomerId, setSelectedCustomerId, showToast, activeBusinessId } =
    useAppStore();
  // The phone's back button closes a customer's page before leaving the screen.
  useOverlay(!!selectedCustomerId, () => setSelectedCustomerId(null), 'screen');
  const pointsOn = usePointsEnabled(activeBusinessId);
  const zones = useDeliveryZones(activeBusinessId);
  const role = currentEmployee?.role;
  const can = (permission: PermissionCode) => (role ? hasRolePermission(role, permission) : false);
  const perms = {
    view: can('customers.view'),
    create: can('customers.create'),
    delete: can('customers.delete'),
    merge: can('customers.manage'),
    invoice: can('customers.debts'),
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(readCollapsed);
  const toggleList = () =>
    setListCollapsed((v) => {
      try {
        localStorage.setItem(LIST_COLLAPSED_KEY, v ? '0' : '1');
      } catch {
        /* storage blocked */
      }
      return !v;
    });

  // Invoice or statement started from a list row (the customer need not be open).
  const [invoiceFor, setInvoiceFor] = useState<Customer | null>(null);
  const [statementFor, setStatementFor] = useState<Customer | null>(null);

  // Duplicates: count on the button, the merge sheet when tapped.
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const refreshDuplicateCount = React.useCallback(async () => {
    if (!perms.merge || !activeBusinessId) return;
    try {
      setDuplicateCount((await findDuplicateCustomers(activeBusinessId)).length);
    } catch (err) {
      console.error('Could not check for duplicate customers:', err);
    }
  }, [perms.merge, activeBusinessId]);
  useEffect(() => {
    void refreshDuplicateCount();
  }, [refreshDuplicateCount, customers.length]);

  // A record found by search (account entry or invoice) opens its customer; the page does the rest.
  const searchTarget = useUiStore((st) => st.searchTarget);
  useEffect(() => {
    if ((searchTarget?.kind === 'ledger' || searchTarget?.kind === 'invoice') && searchTarget.customerId !== selectedCustomerId) {
      setSelectedCustomerId(searchTarget.customerId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTarget]);

  // New customer: full name and phone are needed; everything else can be added now or later.
  const [isAdding, setIsAdding] = useState(false);
  const [newDetails, setNewDetails] = useState<CustomerDetailsDraft>(emptyDetails);
  const [newErrors, setNewErrors] = useState<DetailsErrors>({});
  const [newGroups, setNewGroups] = useState<CustomerGroupValues>(NEW_GROUPS);
  const [newDescription, setNewDescription] = useState('');
  const [newMore, setNewMore] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const enteredPhoneKey = phoneKey(normalizePhone(newDetails.phone, newDetails.countryCode) ?? '');
  const samePhoneCustomer = enteredPhoneKey ? customers.find((c) => phoneKey(c.phone) === enteredPhoneKey) : undefined;

  const resetForm = () => {
    setNewDetails(emptyDetails());
    setNewErrors({});
    setNewDescription('');
    setNewMore(false);
    setNewGroups(NEW_GROUPS);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = checkDetails(newDetails);
    setNewErrors(errs);
    if (Object.keys(errs).length) return;
    setIsSubmitting(true);
    try {
      const details = detailsToCustomer(newDetails);
      await addCustomer({ ...details, loyaltyPoints: 0, tier: 'Bronze', description: newDescription, ...newGroups } as Customer);
      setIsAdding(false);
      resetForm();
      showToast('Customer added', details.name ?? '', undefined, 'success');
    } catch (err) {
      showToast('Not added', toUserMessage(err, 'Could not add the customer.'), undefined, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const removeCustomer = async (cust: Customer) => {
    if (!(await confirmDelete({ kind: 'customer', id: cust.id, name: cust.name }))) return;
    setIsDeleting(true);
    try {
      await deleteCustomer(cust.id);
      if (selectedCustomerId === cust.id) setSelectedCustomerId(null);
      showToast('Customer deleted', `${cust.name} was deleted.`, undefined, 'success');
    } catch (err) {
      showToast('Not deleted', toUserMessage(err, 'Could not delete the customer.'), undefined, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const erasePersonalDetails = async (cust: Customer) => {
    const ok = await appDialog.confirm({
      title: `Erase ${cust.name}'s details?`,
      message:
        'Their name, phone, email, delivery details and website account are removed for good. Their sales stay, as tax law requires, under "Erased customer". Settle debt and wallet first.',
      confirmLabel: 'Erase',
      destructive: true,
    });
    if (!ok) return;
    setIsDeleting(true);
    try {
      await eraseCustomer(cust.id);
      useCustomerStore.getState().setCustomers(customers.filter((x) => x.id !== cust.id));
      if (selectedCustomerId === cust.id) setSelectedCustomerId(null);
      showToast('Details erased', "The customer's personal details were removed.", undefined, 'success');
    } catch (err) {
      showToast('Not erased', toUserMessage(err, "Could not erase the customer's details."), undefined, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredCustomers = customers.filter(
    (c) =>
      searchMatch(c.name, searchQuery) ||
      searchMatch(c.phone, searchQuery) ||
      searchMatch(c.email, searchQuery) ||
      searchMatch(c.accountNumber ?? '', searchQuery) ||
      searchMatch(c.tier, searchQuery),
  );

  if (!perms.view) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 bg-app-bg text-center">
        <div className="p-4 bg-red-500/10 rounded-2xl ring-1 ring-red-500/20 text-red-600 dark:text-red-400 max-w-sm flex flex-col items-center gap-2.5">
          <ShieldAlert size={36} />
          <h4 className="font-semibold text-sm">No access</h4>
          <p className="text-sm text-app-text-muted">Your role ({role || 'Guest'}) can't open customers.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-full bg-app-bg text-app-text relative overflow-hidden">
      <div
        className={`w-full lg:w-80 xl:w-[21rem] shrink-0 flex-col lg:border-r border-app-border h-full min-h-0 bg-app-card ${
          selectedCustomerId ? 'hidden lg:flex' : 'flex'
        } ${listCollapsed ? 'lg:!hidden' : ''}`}
      >
        <CustomerList
          customers={filteredCustomers}
          selectedId={selectedCustomerId}
          search={searchQuery}
          onSearch={setSearchQuery}
          pointsOn={pointsOn}
          duplicateCount={duplicateCount}
          can={perms}
          busy={isDeleting}
          onOpen={setSelectedCustomerId}
          onAdd={() => {
            resetForm();
            setIsAdding(true);
          }}
          onDuplicates={() => setShowDuplicates(true)}
          onHide={toggleList}
          onInvoice={setInvoiceFor}
          onStatement={setStatementFor}
          onDelete={removeCustomer}
        />
      </div>

      <div className={`relative flex-1 min-w-0 flex-col h-full min-h-0 bg-app-bg ${selectedCustomerId ? 'flex' : 'hidden lg:flex'}`}>
        {selectedCustomerId ? (
          <CustomerDetail
            customerId={selectedCustomerId}
            listCollapsed={listCollapsed}
            onClose={() => setSelectedCustomerId(null)}
            onOpenList={toggleList}
            onDelete={removeCustomer}
            onErase={erasePersonalDetails}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-app-text-muted">
            <div className="max-w-xs flex flex-col items-center gap-3">
              <div className="p-3 bg-amber-500/10 text-amber-600 rounded-full">
                <Award size={24} />
              </div>
              <h3 className="text-base font-semibold text-app-text">Pick a customer</h3>
              <p className="text-sm">Debt, payments, invoices and purchases.</p>
            </div>
          </div>
        )}
      </div>

      {statementFor && (
        <EmailDocumentSheet
          type="statement"
          id={statementFor.id}
          title={`statement for ${statementFor.name}`}
          defaultTo={statementFor.email && statementFor.email !== NO_EMAIL_PLACEHOLDER ? statementFor.email : ''}
          onClose={() => setStatementFor(null)}
        />
      )}
      <InvoiceSheet customer={invoiceFor} onClose={() => setInvoiceFor(null)} />

      {showDuplicates && activeBusinessId && (
        <DuplicateCustomers
          businessId={activeBusinessId}
          customers={customers}
          onClose={() => {
            setShowDuplicates(false);
            void refreshDuplicateCount();
          }}
          onMerged={setSelectedCustomerId}
        />
      )}

      {isAdding && (
        <FormSheet
          title="New customer"
          onClose={() => setIsAdding(false)}
          wide
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setIsAdding(false);
                }}
                className={secondaryBtn}
              >
                Cancel
              </button>
              <button type="submit" form="new-customer-form" disabled={isSubmitting} className={`${primaryBtn} flex-1 sm:flex-none`}>
                {isSubmitting && <RefreshCw size={14} className="animate-spin" />}
                <span className="whitespace-nowrap">{isSubmitting ? 'Adding…' : 'Add customer'}</span>
              </button>
            </>
          }
        >
          <form id="new-customer-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
            <CustomerDetailsFields
              value={newDetails}
              onChange={setNewDetails}
              errors={newErrors}
              zones={zones}
              phoneExtra={
                samePhoneCustomer && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl ring-1 ring-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-app-text">
                    <span>{titleCase(samePhoneCustomer.name)} already has this number.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAdding(false);
                        setSelectedCustomerId(samePhoneCustomer.id);
                      }}
                      className="shrink-0 font-semibold text-amber-700 dark:text-amber-400 underline cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                )
              }
            />
            <button
              type="button"
              onClick={() => setNewMore((v) => !v)}
              aria-expanded={newMore}
              className="flex items-center justify-between rounded-xl ring-1 ring-app-border px-3 min-h-11 text-sm font-medium text-app-text cursor-pointer"
            >
              Type, payment terms and notes
              <ChevronDown size={16} className={`transition-transform ${newMore ? 'rotate-180' : ''}`} />
            </button>
            {newMore && (
              <>
                <CustomerGroupFields values={newGroups} onChange={(key, value) => setNewGroups((prev) => ({ ...prev, [key]: value }))} />
                <Field label="Notes">
                  <TextArea rows={2} placeholder="e.g. Prefers delivery after 5 pm" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} />
                </Field>
              </>
            )}
          </form>
        </FormSheet>
      )}
    </div>
  );
}
