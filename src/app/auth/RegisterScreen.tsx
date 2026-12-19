// Create an account in two short steps (owner, 2026-12-19): first name and email (or Google), then
// phone and password (typed twice); then a 6-digit code is emailed. Used by the "New account" tab
// (someone starting a business) and by the Join flow (someone with a code). The last name is
// optional and can be added later in My profile.
import { LegalLink } from '../../components/legal/LegalLink';
import React, { useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { confirmProblem, passwordProblem, passwordsDiffer, PASSWORD_HINT } from '../../utils/passwordRule';
import PasswordInput from '../../components/shared/PasswordInput';
import { Field, TextInput } from '../../components/shared/Input';
import { Actions, FinePrint, PrimaryButton, StepTitle } from './AuthKit';
import { GoogleButton } from './GoogleButton';
import { applyPendingCode } from '../../services/joinCodes';
import { RESEND_WAIT_SECONDS, type AuthFlow } from './useAuthFlow';
import { fitsEmailHint } from '../../services/joinCodes';

/** The account fields and button. `emailHint`: an invitation's masked email the account must use. */
export function NewAccountForm({
  auth,
  submitLabel,
  emailHint,
  beforeFields,
}: {
  readonly auth: AuthFlow;
  readonly submitLabel: string;
  readonly emailHint?: string;
  readonly beforeFields?: React.ReactNode;
}): React.JSX.Element {
  const { signUpOwner } = useAppStore();
  const {
    go,
    regName,
    setRegName,
    regEmail,
    setRegEmail,
    regPhone,
    setRegPhone,
    regPassword,
    setRegPassword,
    regPasswordAgain,
    setRegPasswordAgain,
    setVerifyEmail,
    setVerifyCountdown,
    setAuthTermsOpen,
    authLoading,
    setAuthLoading,
    setAuthError,
    setAuthSuccess,
  } = auth;
  const [step, setStep] = useState<'about' | 'secure'>('about');
  const wrongEmail = !!regEmail.trim() && regEmail.includes('@') && !fitsEmailHint(regEmail, emailHint);
  const mismatch = passwordsDiffer(regPassword, regPasswordAgain);

  /** Step 1: a first name and an email that looks like one. */
  const aboutProblem = (): string | null => {
    if (!regName.firstName.trim()) return 'Enter your first name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) return 'Enter your email address.';
    if (wrongEmail) return `Use the invited email (${emailHint}).`;
    return null;
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const first = aboutProblem();
    if (first) {
      setStep('about');
      setAuthError(first);
      return;
    }
    if (step === 'about') {
      setAuthError('');
      setStep('secure');
      return;
    }
    if (!regPhone.trim() || !regPassword) {
      setAuthError('Fill in your phone and password.');
      return;
    }
    const problem = passwordProblem(regPassword) ?? confirmProblem(regPassword, regPasswordAgain);
    if (problem) {
      setAuthError(problem);
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await signUpOwner(regName, regEmail, regPhone, regPassword);
    setAuthLoading(false);
    if (!res.success) {
      setAuthError(res.error || 'Could not create the account. Try again.');
      return;
    }
    setVerifyEmail(regEmail.trim());
    setVerifyCountdown(RESEND_WAIT_SECONDS);
    go('verify');
    setAuthSuccess(`We sent a 6-digit code to ${regEmail.trim()}.`);
  };

  const finePrint = (
    <FinePrint>
      By creating an account you agree to the{' '}
      <button type="button" onClick={() => setAuthTermsOpen(true)} className="font-medium text-amber-700 underline underline-offset-2">
        Terms of Use
      </button>{' '}
      and the <LegalLink page="privacy" />.
    </FinePrint>
  );

  if (step === 'secure') {
    return (
      <form onSubmit={submit} className="flex flex-1 flex-col gap-5" noValidate>
        <StepTitle title="Secure your account" onBack={() => { setAuthError(''); setStep('about'); }}>
          {regEmail.trim()}
        </StepTitle>
        <div className="flex flex-col gap-4">
          <Field label="Phone">
            <TextInput type="tel" inputMode="tel" autoComplete="tel" autoFocus icon={<Phone aria-hidden />} placeholder="07XX XXX XXX" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} />
          </Field>
          <PasswordInput label="Password" hint={PASSWORD_HINT} value={regPassword} onChange={setRegPassword} autoComplete="new-password" />
          <PasswordInput
            label="Type it again"
            value={regPasswordAgain}
            onChange={setRegPasswordAgain}
            invalid={mismatch}
            hint={mismatch ? 'Not the same as above.' : undefined}
            autoComplete="new-password"
          />
        </div>
        <Actions>
          <PrimaryButton busy={authLoading} busyText="Creating your account…">{submitLabel}</PrimaryButton>
          {finePrint}
        </Actions>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-5" noValidate>
      {beforeFields}
      <div className="flex flex-col gap-4">
        <Field label="First name">
          <TextInput
            autoComplete="given-name"
            autoCapitalize="words"
            maxLength={60}
            value={regName.firstName}
            onChange={(e) => setRegName({ ...regName, firstName: e.target.value })}
          />
        </Field>
        <Field
          label="Email"
          error={wrongEmail ? `The invitation was sent to ${emailHint}.` : undefined}
          hint={emailHint && !wrongEmail ? `Use the invited email: ${emailHint}` : undefined}
        >
          <TextInput
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            icon={<Mail aria-hidden />}
            placeholder="you@example.com"
            value={regEmail}
            invalid={wrongEmail}
            onChange={(e) => setRegEmail(e.target.value)}
          />
        </Field>
      </div>
      <Actions>
        <PrimaryButton>Continue</PrimaryButton>
        {/* Google proves the email, so no code is needed; a new Google account adds its phone next. */}
        <GoogleButton
          divider="above"
          onSignedIn={async () => {
            await applyPendingCode();
          }}
          onError={setAuthError}
          busy={authLoading}
          setBusy={setAuthLoading}
          emailHint={emailHint}
        />
        {finePrint}
      </Actions>
    </form>
  );
}

/** The "New account" tab. */
export function RegisterScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  return (
    <NewAccountForm
      auth={auth}
      submitLabel="Create account"
      beforeFields={<StepTitle title="Create your account">Next, set up or join a business.</StepTitle>}
    />
  );
}
