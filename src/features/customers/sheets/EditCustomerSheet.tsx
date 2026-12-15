// Edit a customer's details, groups, points, tier and notes in a sheet.
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { FormSheet, primaryBtn } from '../../../components/shared/FormSheet';
import { Field, NumberInput, TextArea, TextInput } from '../../../components/shared/Input';
import { isValidKraPin } from '../../../services/kra/kraMonths';
import SearchableDropdown from '../../../components/SearchableDropdown';
import CustomerDetailsFields, {
  checkDetails,
  detailsOf,
  detailsToCustomer,
  draftName,
  useDeliveryZones,
  type CustomerDetailsDraft,
  type DetailsErrors,
} from '../../../components/CustomerDetailsFields';
import CustomerGroupFields, { type CustomerGroupValues } from '../../../components/CustomerGroupFields';
import { useAppStore } from '../../../stores/appStore';
import { hasRolePermission } from '../../../utils/permissions';
import { toUserMessage } from '../../../utils/userError';
import type { Customer, CustomerTier } from '../../../types';
import { Loader } from '@/src/components/shared/Loader';

interface Props {
  customer: Customer;
  onClose: () => void;
}

const TIERS: { id: CustomerTier; label: string }[] = [
  { id: 'Bronze', label: 'Bronze' },
  { id: 'Silver', label: 'Silver' },
  { id: 'Gold', label: 'Gold' },
];

const groupsOf = (c: Customer): CustomerGroupValues => ({
  customerType: c.customerType ?? 'individual',
  paymentTerms: c.paymentTerms ?? 'pay_now',
  deliveryFrequency: c.deliveryFrequency ?? 'none',
  notifyService: c.notifyService ?? true,
  notifyPromotions: c.notifyPromotions ?? false,
});

export function EditCustomerSheet({ customer, onClose }: Props) {
  const { currentEmployee, updateCustomer, showToast, activeBusinessId } = useAppStore();
  const zones = useDeliveryZones(activeBusinessId);
  const canAdjustPoints = currentEmployee ? hasRolePermission(currentEmployee.role, 'loyalty.adjust') : false;
  const [details, setDetails] = useState<CustomerDetailsDraft>(() => detailsOf(customer));
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [groups, setGroups] = useState<CustomerGroupValues>(() => groupsOf(customer));
  const [tier, setTier] = useState<CustomerTier>(customer.tier);
  const [points, setPoints] = useState(customer.loyaltyPoints || 0);
  const [notes, setNotes] = useState(customer.description || '');
  const [kraPin, setKraPin] = useState(customer.kraPin || '');
  const pinBad = !!kraPin.trim() && !isValidKraPin(kraPin.trim().toUpperCase());
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const errs = checkDetails(details, groups.customerType);
    setErrors(errs);
    if (Object.keys(errs).length || pinBad) return;
    setSaving(true);
    try {
      await updateCustomer({
        ...customer,
        ...detailsToCustomer(details, groups.customerType),
        tier,
        loyaltyPoints: points,
        description: notes,
        kraPin: kraPin.trim() ? kraPin.trim().toUpperCase() : null,
        ...groups,
      });
      showToast('Saved', draftName(details), undefined, 'success');
      onClose();
    } catch (err) {
      showToast('Not saved', toUserMessage(err, 'Could not save the customer.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSheet
      title={`Edit ${customer.name}`}
      onClose={onClose}
      wide
      footer={
        <button type="button" disabled={saving} onClick={save} className={`${primaryBtn} w-full h-11`}>
          {saving && <Loader size="inline" px={16} />}
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      }
    >
      <CustomerDetailsFields value={details} onChange={setDetails} errors={errors} zones={zones} customerType={groups.customerType} />
      <CustomerGroupFields values={groups} onChange={(key, value) => setGroups((prev) => ({ ...prev, [key]: value }))} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Points" hint={canAdjustPoints ? undefined : 'Only managers can change points.'}>
          <NumberInput
            value={points}
            disabled={!canAdjustPoints}
            onChange={(v) => setPoints(Math.trunc(v ?? 0))}
            inputClassName="tabular-nums"
          />
        </Field>
        <Field label="Tier">
          <SearchableDropdown items={TIERS} selectedValue={tier} onChange={(v) => setTier(v as CustomerTier)} placeholder="Choose a tier" />
        </Field>
      </div>
      <Field label="KRA PIN" hint="Optional. With it, this customer's purchases are listed by name in the monthly KRA file." error={pinBad ? 'A KRA PIN looks like P051234567X.' : undefined}>
        <TextInput value={kraPin} onChange={(e) => setKraPin(e.target.value)} placeholder="P051234567X" invalid={pinBad} />
      </Field>
      <Field label="Notes">
        <TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything to remember about this customer" />
      </Field>
    </FormSheet>
  );
}

export default EditCustomerSheet;
