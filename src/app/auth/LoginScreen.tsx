// Sign-in screen. After signing in, a code kept from the Join tab is used, and someone in more
// than one branch picks one.
import { LegalLink } from '../../components/legal/LegalLink';
import React, { useEffect } from 'react';
import { IDLE_NOTICE, takeIdleNotice } from '../../services/idleSignOut';
import { Mail } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { AuthOtpService } from '../../services/authOtpService';
import { applyPendingCode } from '../../services/joinCodes';
import PasswordInput from '../../components/shared/PasswordInput';
import { Field, TextInput } from '../../components/shared/Input';
import { Actions, FinePrint, PrimaryButton, StepTitle, TextButton } from './AuthKit';
import { GoogleButton } from './GoogleButton';
import { RESEND_WAIT_SECONDS, type AuthFlow } from './useAuthFlow';

export function LoginScreen({
  auth,
  onOpenBranchChooser,
}: {
  readonly auth: AuthFlow;
  readonly onOpenBranchChooser: () => void;
}): React.JSX.Element {
  const { loginOnline } = useAppStore();
  const {
    go,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    setVerifyEmail,
    setVerifyCountdown,
    setForgotEmail,
    setAuthTermsOpen,
    authLoading,
    setAuthLoading,
    setAuthError,
    setAuthSuccess,
    pendingCode,
    resumePendingCode,
  } = auth;

  // Say why they're back here, once.
  useEffect(() => {
    if (takeIdleNotice()) setAuthError(IDLE_NOTICE);
  }, []);

  /** Signed in (password or Google): use a code kept from the Join tab, then pick a branch. */
  const afterSignIn = async (): Promise<void> => {
    await applyPendingCode();
    const { currentUser, memberships } = useAuthStore.getState();
    if (memberships.filter((m) => m.userId === currentUser?.id && m.status === 'Active').length > 1) onOpenBranchChooser();
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setAuthError('Enter your email and password.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await loginOnline(loginEmail, loginPassword);
    if (res.success) {
      await afterSignIn();
      setAuthLoading(false);
      return;
    }
    setAuthLoading(false);
    if (!res.emailConfirmRequired) {
      setAuthError(res.error || 'That email and password do not match.');
      return;
    }
    // Not confirmed yet: send a new code and go to the code screen.
    setVerifyEmail(loginEmail.trim());
    go('verify');
    const sent = await AuthOtpService.sendSignupCode(loginEmail.trim(), loginEmail.split('@')[0]);
    if (sent.success) {
      setVerifyCountdown(RESEND_WAIT_SECONDS);
      setAuthSuccess(`Email not confirmed. We sent a code to ${loginEmail.trim()}.`);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-5" noValidate>
      <StepTitle title="Welcome back">Sign in with your email or Google.</StepTitle>

      {/* A code was emailed and not used yet (e.g. the phone closed the app meanwhile). */}
      {pendingCode && (
        <div className="flex flex-col gap-1 rounded-xl border border-amber-500/30 bg-amber-50 px-3 py-2.5 text-sm text-slate-700">
          <span>
            {pendingCode.screen === 'verify' ? 'We emailed a code to confirm ' : 'We emailed a password reset code to '}
            <span className="font-medium">{pendingCode.email}</span>.
          </span>
          <button type="button" onClick={resumePendingCode} className="self-start min-h-10 font-semibold text-amber-700 underline underline-offset-2">Enter the code</button>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <Field label="Email">
          <TextInput
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            icon={<Mail aria-hidden />}
            placeholder="you@example.com"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
          />
        </Field>
        <div className="flex flex-col">
          <PasswordInput label="Password" required={false} placeholder="Your password" value={loginPassword} onChange={setLoginPassword} autoComplete="current-password" />
          <TextButton
            align="end"
            onClick={() => {
              setForgotEmail(loginEmail);
              go('forgot-password');
            }}
          >
            Forgot password?
          </TextButton>
        </div>
      </div>

      <Actions>
        <PrimaryButton busy={authLoading} busyText="Signing in…">Sign in</PrimaryButton>
        {/* Email first, Google at the bottom (owner, 2026-12-19). */}
        <GoogleButton divider="above" onSignedIn={afterSignIn} onError={setAuthError} busy={authLoading} setBusy={setAuthLoading} />
        <FinePrint>
          By signing in you agree to the{' '}
          <button type="button" onClick={() => setAuthTermsOpen(true)} className="font-medium text-amber-700 underline underline-offset-2">
            Terms of Use
          </button>{' '}
          and the <LegalLink page="privacy" />.
        </FinePrint>
      </Actions>
    </form>
  );
}
