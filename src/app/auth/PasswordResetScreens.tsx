// Forgot password: email -> 6-digit code -> new password -> signed in. The reply is the same
// whether or not the email has an account, so nobody can find out who has one. Changing the
// password signs out every other device. A code kept from the Join tab is used afterwards.
import React from 'react';
import { Mail } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { OtpInput } from '../../components/OtpInput';
import PasswordInput from '../../components/shared/PasswordInput';
import { Field, TextInput } from '../../components/shared/Input';
import { applyPendingCode } from '../../services/joinCodes';
import { passwordProblem, PASSWORD_HINT } from '../../utils/passwordRule';
import { Actions, PrimaryButton, StepTitle, TextButton } from './AuthKit';
import { RESEND_WAIT_SECONDS, type AuthFlow } from './useAuthFlow';

const EMAIL_CODE_LENGTH = 6;

/** Step 1: the email. */
export function ForgotPasswordScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { sendPasswordResetOtp } = useAppStore();
  const { go, forgotEmail, setForgotEmail, setResetOtpCode, setResetCountdown, authLoading, setAuthLoading, setAuthError, setAuthSuccess } = auth;
  return (
    <form
      className="flex flex-1 flex-col gap-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!forgotEmail.trim().includes('@')) {
          setAuthError('Enter the email of your account.');
          return;
        }
        setAuthLoading(true);
        setAuthError('');
        const res = await sendPasswordResetOtp(forgotEmail.trim());
        setAuthLoading(false);
        if (!res.success) {
          setAuthError(res.error || 'Could not send the code. Try again.');
          return;
        }
        setResetOtpCode('');
        setResetCountdown(RESEND_WAIT_SECONDS);
        go('verify-reset-code');
        setAuthSuccess(`If ${forgotEmail.trim()} has an account, a code is on its way.`);
      }}
    >
      <StepTitle title="Reset your password" onBack={() => go('login')}>We email you a 6-digit code.</StepTitle>
      <Field label="Email">
        <TextInput
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="off"
          icon={<Mail aria-hidden />}
          placeholder="you@example.com"
          value={forgotEmail}
          onChange={(e) => setForgotEmail(e.target.value)}
        />
      </Field>
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Sending…">Send the code</PrimaryButton>
      </Actions>
    </form>
  );
}

/** Step 2: the code from the email. */
export function VerifyResetCodeScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { sendPasswordResetOtp, verifyPasswordResetOtp } = useAppStore();
  const { go, forgotEmail, resetOtpCode, setResetOtpCode, resetCountdown, setResetCountdown, authLoading, setAuthLoading, setAuthError, setAuthSuccess } = auth;

  const check = async (code: string): Promise<void> => {
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await verifyPasswordResetOtp(forgotEmail, code);
    setAuthLoading(false);
    if (res.success) {
      go('reset-password');
    } else {
      setAuthError(res.error || 'That code is wrong or has expired.');
      setResetOtpCode('');
    }
  };

  return (
    <form
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void check(resetOtpCode);
      }}
    >
      <StepTitle title="Enter the code" onBack={() => go('forgot-password')}>
        We sent it to <strong className="font-semibold text-app-text break-all">{forgotEmail}</strong>. Works 10 minutes.
      </StepTitle>
      <OtpInput length={EMAIL_CODE_LENGTH} label="Reset code" value={resetOtpCode} onChange={setResetOtpCode} onComplete={(c) => void check(c)} disabled={authLoading} />
      <div className="flex justify-center text-sm text-app-text-muted">
        {resetCountdown > 0 ? (
          <span className="inline-flex h-10 items-center">Send a new code in {resetCountdown} s</span>
        ) : (
          <TextButton
            onClick={async () => {
              setAuthError('');
              const res = await sendPasswordResetOtp(forgotEmail);
              if (res.success) {
                setResetCountdown(res.retryIn ?? RESEND_WAIT_SECONDS);
                if (res.skipped) {
                  setAuthSuccess('A code was just sent. Use it, or wait.');
                  return;
                }
                setResetOtpCode('');
                setAuthSuccess(`New code sent to ${forgotEmail}.`);
              } else {
                setAuthError(res.error || 'Could not send a new code.');
              }
            }}
          >
            Send a new code
          </TextButton>
        )}
      </div>
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Checking…" disabled={resetOtpCode.length !== EMAIL_CODE_LENGTH}>
          Continue
        </PrimaryButton>
      </Actions>
    </form>
  );
}

/** Step 3: the new password, then signed in with it. */
export function ResetPasswordScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { updatePassword, loginOnline, logout } = useAppStore();
  const { go, forgotEmail, setLoginEmail, resetOtpCode, newPassword, setNewPassword, confirmPassword, setConfirmPassword, authLoading, setAuthLoading, setAuthError, setAuthSuccess } = auth;
  const mismatch = !!confirmPassword && confirmPassword !== newPassword;

  return (
    <form
      className="flex flex-1 flex-col gap-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const problem = passwordProblem(newPassword);
        if (problem) {
          setAuthError(problem);
          return;
        }
        if (newPassword !== confirmPassword) {
          setAuthError('The two passwords are not the same.');
          return;
        }
        setAuthLoading(true);
        setAuthError('');
        const res = await updatePassword(newPassword, { email: forgotEmail, code: resetOtpCode });
        if (!res.success) {
          setAuthLoading(false);
          setAuthError(res.error || 'Could not change the password.');
          return;
        }
        // Old sessions were signed out by the server; sign in fresh with the new password.
        // Leave this screen first: the screen only follows the session once off 'reset-password',
        // otherwise a successful sign-in stays stuck here.
        await logout();
        setLoginEmail(forgotEmail);
        setNewPassword('');
        setConfirmPassword('');
        go('login');
        const login = await loginOnline(forgotEmail, newPassword);
        if (login.success) await applyPendingCode();
        setAuthLoading(false);
        if (!login.success) setAuthSuccess('Password changed. Sign in with your new password.');
      }}
    >
      <StepTitle title="Choose a new password">Other devices are signed out.</StepTitle>
      <div className="flex flex-col gap-4">
        <PasswordInput label="New password" hint={PASSWORD_HINT} value={newPassword} onChange={setNewPassword} />
        <PasswordInput
          label="Type it again"
          value={confirmPassword}
          onChange={setConfirmPassword}
          invalid={mismatch}
          hint={mismatch ? 'Not the same as above.' : undefined}
        />
      </div>
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Saving…">Save and sign in</PrimaryButton>
      </Actions>
    </form>
  );
}
