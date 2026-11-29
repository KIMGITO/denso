// Confirm the email with the 6-digit code we sent. Signed in (an account made earlier) they can
// change the email; signed out they go back and make the account with the right one.
import React, { useState } from 'react';
import { Mail } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { OtpInput } from '../../components/OtpInput';
import { Field, TextInput } from '../../components/shared/Input';
import { Actions, PrimaryButton, StepTitle, TextButton } from './AuthKit';
import { RESEND_WAIT_SECONDS, type AuthFlow } from './useAuthFlow';

const EMAIL_CODE_LENGTH = 6;

export function VerifyEmailScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { currentUser, logout, updateEmailDuringVerification } = useAppStore();
  const {
    go,
    verifyEmail,
    setVerifyEmail,
    verifyCode,
    setVerifyCode,
    verifyCountdown,
    setVerifyCountdown,
    isResending,
    handleResendCode,
    handleVerifyOtpSubmit,
    authLoading,
    setAuthLoading,
    setAuthError,
    setAuthSuccess,
  } = auth;
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState('');

  if (editing) {
    return (
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!newEmail.trim().includes('@')) {
            setAuthError('Enter a valid email address.');
            return;
          }
          setAuthLoading(true);
          setAuthError('');
          const res = await updateEmailDuringVerification(newEmail);
          setAuthLoading(false);
          if (!res.success) {
            setAuthError(res.error || 'Could not change the email.');
            return;
          }
          setVerifyEmail(newEmail.trim());
          setVerifyCode('');
          setVerifyCountdown(RESEND_WAIT_SECONDS);
          setEditing(false);
          setAuthSuccess(`Email changed. We sent a code to ${newEmail.trim()}.`);
        }}
      >
        <StepTitle title="Change your email" onBack={() => setEditing(false)}>We send a new code to the new address.</StepTitle>
        <Field label="New email">
          <TextInput type="email" inputMode="email" autoComplete="email" autoCapitalize="off" icon={<Mail aria-hidden />} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
        </Field>
        <Actions>
          <PrimaryButton busy={authLoading} busyText="Saving…">Send the code</PrimaryButton>
        </Actions>
      </form>
    );
  }

  return (
    <form
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void handleVerifyOtpSubmit();
      }}
    >
      <StepTitle title="Check your email" onBack={currentUser ? undefined : () => go('login')}>
        Enter the 6-digit code we sent to <strong className="font-semibold text-app-text break-all">{verifyEmail}</strong>. It works for 10 minutes.
      </StepTitle>
      <OtpInput
        length={EMAIL_CODE_LENGTH}
        label="Email code"
        value={verifyCode}
        onChange={setVerifyCode}
        onComplete={(c) => void handleVerifyOtpSubmit(c)}
        disabled={authLoading}
      />
      <div className="flex flex-wrap items-center justify-center gap-x-1 text-sm text-app-text-muted">
        {verifyCountdown > 0 ? (
          <span className="inline-flex h-10 items-center">Send a new code in {verifyCountdown} s</span>
        ) : (
          <TextButton onClick={() => void handleResendCode()} disabled={isResending}>
            {isResending ? 'Sending…' : 'Send a new code'}
          </TextButton>
        )}
      </div>
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Checking…" disabled={verifyCode.length !== EMAIL_CODE_LENGTH}>
          Confirm email
        </PrimaryButton>
        {currentUser ? (
          <div className="flex justify-center gap-2">
            <TextButton
              onClick={() => {
                setNewEmail(verifyEmail);
                setEditing(true);
              }}
            >
              Change email
            </TextButton>
            <TextButton onClick={() => void logout()}>Sign out</TextButton>
          </div>
        ) : (
          <TextButton onClick={() => go('register')}>Wrong email? Start again</TextButton>
        )}
      </Actions>
    </form>
  );
}
