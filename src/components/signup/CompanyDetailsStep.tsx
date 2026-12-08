// src/components/signup/CompanyDetailsStep.tsx
// A paid plan for a new company, step 2: the company details, then Create. The company is made
// at once, locked until its checkout is paid (create_company_for_checkout, 20261231016), and the
// app opens on that checkout (CompanyCheckoutGate), where add-ons can still be ticked.

import { useState, type FormEvent } from 'react';
import { ArrowLeft, Building } from 'lucide-react';
import SearchableDropdown from '../SearchableDropdown';
import { Field, TextInput } from '../shared/Input';
import { useAuthStore } from '../../stores/authStore';

type Cycle = 'monthly' | 'annual';

const COUNTRIES = [
  { id: 'Kenya', label: 'Kenya' },
  { id: 'Uganda', label: 'Uganda' },
  { id: 'Tanzania', label: 'Tanzania' },
  { id: 'Rwanda', label: 'Rwanda' },
  { id: 'Somalia', label: 'Somalia' },
];
const CURRENCIES = [
  { id: 'Ksh', label: 'Ksh (Kenyan Shilling)' },
  { id: 'USh', label: 'USh (Ugandan Shilling)' },
  { id: 'TSh', label: 'TSh (Tanzanian Shilling)' },
  { id: 'RWF', label: 'RWF (Rwandan Franc)' },
  { id: 'USD', label: 'USD (US Dollar)' },
];
const MAX_TYPE_LENGTH = 60;
const MIN_NAME_LENGTH = 2;

export default function CompanyDetailsStep({ planCode, planName, cycle, addons, onBack }: {
  planCode: string;
  planName: string;
  cycle: Cycle;
  addons: string[];
  onBack: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [country, setCountry] = useState('Kenya');
  const [currency, setCurrency] = useState('Ksh');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < MIN_NAME_LENGTH) {
      setError('Enter the business name.');
      return;
    }
    if (type.trim().length < MIN_NAME_LENGTH) {
      setError('Type what kind of business it is.');
      return;
    }
    setBusy(true);
    const res = await useAuthStore.getState().createCompanyForCheckout({ planCode, cycle, addons, name, type, country, currency });
    setBusy(false);
    // On success the app opens the new company on its checkout; nothing more to do here.
    if (!res.success) setError(res.error ?? 'Could not create the business.');
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 text-app-text">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} disabled={busy} className="p-1.5 -ml-1.5 rounded-lg hover:bg-app-bg disabled:opacity-40" aria-label="Back to the plan">
          <ArrowLeft size={16} />
        </button>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Your business</h3>
          <p className="text-[11px] text-app-text-muted">
            {planName}, paid {cycle === 'annual' ? 'yearly' : 'monthly'}. You pay on the next screen.
          </p>
        </div>
      </div>

      <Field label="Business name *">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mama Njeri Shop" autoComplete="organization" />
      </Field>
      <Field label="Kind of business *">
        <TextInput value={type} onChange={(e) => setType(e.target.value)} placeholder="e.g. Shop, Butchery, Salon" maxLength={MAX_TYPE_LENGTH} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Country *">
          <SearchableDropdown items={COUNTRIES} selectedValue={country} onChange={setCountry} placeholder="Select country..." />
        </Field>
        <Field label="Currency *">
          <SearchableDropdown items={CURRENCIES} selectedValue={currency} onChange={setCurrency} placeholder="Select currency..." />
        </Field>
      </div>

      {error ? <p role="alert" className="text-xs font-semibold text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={busy}
        className="w-full h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Building size={15} aria-hidden />
        {busy ? 'Creating…' : 'Create and go to checkout'}
      </button>
      <p className="text-[11px] text-app-text-muted leading-relaxed">
        Your business is created now and opens as soon as you pay. Add-ons can still be added at checkout.
        If it is not paid for within 30 days, the business and your sign-in are deleted (the sign-in stays
        if you use it for another business). We email you reminders before that.
      </p>
    </form>
  );
}
