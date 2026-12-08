// src/components/CustomerDetailsFields.tsx
// A customer's contact details and delivery location: the same fields, words and rules as the
// website's sign-up and profile (website/src/customerProfile.ts). Used by Add and Edit customer.
// A person is a first name (required) and a last name (optional); a business, institution or other
// customer type keeps its whole name in the first name (20261231018_first_last_names.sql).

import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { CUSTOMER_FIELDS as F, LIMITS, MESSAGES, NAME_MAX, normalizePhone } from '../../website/src/customerProfile';
import { SUPPORTED_COUNTRIES } from '../utils/phoneUtils';
import { Field, TextInput } from './shared/Input';
import { PersonNameFields } from './shared/PersonNameFields';
import { joinName, nameError, nameParts, splitName } from '../utils/personName';
import SearchableDropdown from './SearchableDropdown';
import { DeliveryZone, fetchActiveZones } from './DeliveryZonesEditor';
import type { Customer, CustomerType } from '../types';

export interface CustomerDetailsDraft {
  firstName: string;
  lastName: string;
  countryCode: string;
  phone: string;
  email: string;
  deliveryZoneId: string;
  deliveryAddress: string;
  deliveryBuilding: string;
  deliveryLandmark: string;
  deliveryNotes: string;
}

export const emptyDetails = (): CustomerDetailsDraft => ({
  firstName: '', lastName: '', countryCode: '+254', phone: '', email: '',
  deliveryZoneId: '', deliveryAddress: '', deliveryBuilding: '', deliveryLandmark: '', deliveryNotes: '',
});

/** A saved customer as the form edits it: Kenyan numbers shown as 07…, others split from their code. */
export function detailsOf(c: Customer): CustomerDetailsDraft {
  const country = SUPPORTED_COUNTRIES.find((x) => x.code !== '+254' && c.phone.startsWith(x.code));
  const kenyan = c.phone.match(/^\+254(\d{9})$/);
  return {
    ...nameParts({ first_name: c.firstName, last_name: c.lastName, name: c.name }),
    countryCode: country?.code ?? '+254',
    phone: country ? c.phone.slice(country.code.length) : kenyan ? `0${kenyan[1]}` : c.phone,
    email: c.email && c.email !== 'no-email@kaykays.com' ? c.email : '',
    deliveryZoneId: c.deliveryZoneId ?? '',
    deliveryAddress: c.deliveryAddress ?? '',
    deliveryBuilding: c.deliveryBuilding ?? '',
    deliveryLandmark: c.deliveryLandmark ?? '',
    deliveryNotes: c.deliveryNotes ?? '',
  };
}

export type DetailsErrors = Partial<Record<'name' | 'phone' | 'email', string>>;

/** Only a person has a first and last name; other customer types keep one whole name. */
export const isPersonType = (t: CustomerType | undefined) => (t ?? 'individual') === 'individual';

/** The one-box label for a customer that isn't a person. */
const WHOLE_NAME_LABEL: Record<Exclude<CustomerType, 'individual'>, string> = {
  business: 'Business name',
  institution: 'Institution name',
  other: 'Name',
};

/** The full name the draft will save as ("First Last", or the whole name). */
export const draftName = (d: CustomerDetailsDraft) => joinName(d.firstName, d.lastName);

export function checkDetails(d: CustomerDetailsDraft, customerType?: CustomerType): DetailsErrors {
  const errors: DetailsErrors = {};
  if (isPersonType(customerType)) {
    const err = nameError(d);
    if (err) errors.name = err;
  } else if (!draftName(d)) errors.name = 'Enter the name.';
  if (!normalizePhone(d.phone, d.countryCode)) errors.phone = MESSAGES.phone;
  if (d.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) errors.email = 'Please check the email address.';
  return errors;
}

/** The values to save. Call only after checkDetails found nothing. */
export function detailsToCustomer(d: CustomerDetailsDraft, customerType?: CustomerType): Partial<Customer> {
  const person = isPersonType(customerType);
  const firstName = person ? joinName(d.firstName) : draftName(d);
  const lastName = person ? joinName(d.lastName) : '';
  return {
    firstName,
    lastName,
    name: joinName(firstName, lastName),
    phone: normalizePhone(d.phone, d.countryCode) ?? d.phone,
    email: d.email.trim().toLowerCase(),
    deliveryZoneId: d.deliveryZoneId || null,
    deliveryAddress: d.deliveryAddress.trim(),
    deliveryBuilding: d.deliveryBuilding.trim(),
    deliveryLandmark: d.deliveryLandmark.trim(),
    deliveryNotes: d.deliveryNotes.trim(),
  };
}

/** The branch's delivery areas, loaded once per form. */
export function useDeliveryZones(businessId: string | null | undefined): DeliveryZone[] {
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  useEffect(() => {
    if (!businessId) return;
    fetchActiveZones(businessId).then(setZones).catch(() => setZones([]));
  }, [businessId]);
  return zones;
}

export default function CustomerDetailsFields({ value, onChange, errors = {}, zones, phoneExtra, customerType }: {
  value: CustomerDetailsDraft;
  /** Decides the name boxes: First + Last for a person, one whole-name box otherwise. */
  customerType?: CustomerType;
  onChange: (next: CustomerDetailsDraft) => void;
  errors?: DetailsErrors;
  zones: DeliveryZone[];
  /** Shown under the phone box, e.g. "Jane already has this number". */
  phoneExtra?: React.ReactNode;
}) {
  const set = (key: keyof CustomerDetailsDraft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [key]: e.target.value });
  const type = customerType ?? 'individual';
  const person = isPersonType(type);

  // Switching type moves the name between the two layouts: a person's parts join into one box,
  // and a whole name splits (first word / the rest) when the customer becomes a person.
  const lastType = useRef(type);
  useEffect(() => {
    if (lastType.current === type) return;
    const wasPerson = isPersonType(lastType.current);
    lastType.current = type;
    if (wasPerson && !person) onChange({ ...value, firstName: draftName(value), lastName: '' });
    else if (!wasPerson && person && !value.lastName.trim()) onChange({ ...value, ...splitName(value.firstName) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  return (
    <div className="flex flex-col gap-3">
      {person ? (
        <PersonNameFields
          value={{ firstName: value.firstName, lastName: value.lastName }}
          onChange={(n) => onChange({ ...value, ...n })}
          error={errors.name}
          firstLabel="First name *"
        />
      ) : (
        <Field label={`${WHOLE_NAME_LABEL[type as Exclude<CustomerType, 'individual'>]} *`} error={errors.name}>
          <TextInput
            autoComplete="off"
            maxLength={NAME_MAX}
            value={value.lastName ? draftName(value) : value.firstName}
            onChange={(e) => onChange({ ...value, firstName: e.target.value, lastName: '' })}
            invalid={!!errors.name}
          />
        </Field>
      )}

      <Field label={`${F.phone.label} *`} error={errors.phone} group>
        <div className="flex gap-2">
          <div className="w-24 shrink-0">
            <SearchableDropdown
              items={SUPPORTED_COUNTRIES.map((c) => ({ id: c.code, label: c.code }))}
              selectedValue={value.countryCode}
              onChange={(code) => onChange({ ...value, countryCode: code })}
              placeholder="Code"
            />
          </div>
          <TextInput type="tel" inputMode="tel" autoComplete="off" placeholder={F.phone.placeholder} value={value.phone} onChange={set('phone')} invalid={!!errors.phone} inputClassName="tabular-nums" aria-label={F.phone.label} />
        </div>
        {phoneExtra}
      </Field>

      <Field label={F.email.label} error={errors.email}>
        <TextInput type="email" inputMode="email" autoComplete="off" placeholder={F.email.placeholder} value={value.email} onChange={set('email')} invalid={!!errors.email} />
      </Field>

      <div className="flex items-center gap-1.5 pt-1 text-xs font-semibold text-app-text">
        <MapPin size={14} className="text-amber-500" /> Delivery location
      </div>
      {zones.length > 0 && (
        <Field label={F.zone.label} group>
          <SearchableDropdown
            items={[{ id: '', label: 'No area' }, ...zones.map((z) => ({ id: z.id, label: z.name }))]}
            selectedValue={value.deliveryZoneId}
            onChange={(id) => onChange({ ...value, deliveryZoneId: id })}
            placeholder={F.zone.placeholder}
          />
        </Field>
      )}
      <Field label={F.address.label}>
        <TextInput maxLength={LIMITS.address} placeholder={F.address.placeholder} value={value.deliveryAddress} onChange={set('deliveryAddress')} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={F.building.label}>
          <TextInput maxLength={LIMITS.building} placeholder={F.building.placeholder} value={value.deliveryBuilding} onChange={set('deliveryBuilding')} />
        </Field>
        <Field label={F.landmark.label}>
          <TextInput maxLength={LIMITS.landmark} placeholder={F.landmark.placeholder} value={value.deliveryLandmark} onChange={set('deliveryLandmark')} />
        </Field>
      </div>
      <Field label={F.notes.label}>
        <TextInput maxLength={LIMITS.notes} placeholder={F.notes.placeholder} value={value.deliveryNotes} onChange={set('deliveryNotes')} />
      </Field>
    </div>
  );
}
