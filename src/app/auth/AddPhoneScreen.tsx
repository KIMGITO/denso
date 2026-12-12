// After "Continue with Google" makes a new account: Google gives no phone number, so it is asked
// for here before the start screen. A phone another account has is refused with a clear message
// and nothing is saved (owner's rule, 2026-12-12).
import React, { useState } from 'react';
import { Phone } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { Field, TextInput } from '../../components/shared/Input';
import { Actions, PrimaryButton, StepTitle, TextButton } from './AuthKit';
import type { AuthFlow } from './useAuthFlow';

export function AddPhoneScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { saveMyPhone, logout, currentUser } = useAppStore();
  const { authLoading, setAuthLoading, setAuthError, setAuthSuccess } = auth;
  const [phone, setPhone] = useState('');

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!phone.trim()) {
      setAuthError('Enter your phone number.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await saveMyPhone(phone);
    setAuthLoading(false);
    if (!res.success) setAuthError(res.error || 'Could not save your phone number. Try again.');
  };

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-5" noValidate>
      <StepTitle title="Add your phone">
        {currentUser?.email ? `Signed in as ${currentUser.email}. ` : ''}Your team and the business use this number to reach you.
      </StepTitle>
      <Field label="Phone">
        <TextInput
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          icon={<Phone aria-hidden />}
          placeholder="07XX XXX XXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Saving…">Continue</PrimaryButton>
        <TextButton onClick={() => void logout()}>Sign out</TextButton>
      </Actions>
    </form>
  );
}
