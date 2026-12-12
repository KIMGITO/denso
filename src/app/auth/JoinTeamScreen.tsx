// Joining a business before sign-in, in two steps:
//   1. the code (8 boxes, scan, or a picture): the server says what it is for, nothing personal;
//   2. a new account, or sign in to an existing one (the same email can be in many businesses).
// The code is kept for this tab and used once they are signed in with a confirmed email:
// an invitation puts them straight in; a join code sends a request a manager approves.
import React, { useState } from 'react';
import { Mail } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { AuthOtpService } from '../../services/authOtpService';
import {
  CODE_LENGTH,
  applyPendingCode,
  checkCode,
  clearPendingCode,
  fitsEmailHint,
  savePendingCode,
  showCode,
  type CodeCheck,
} from '../../services/joinCodes';
import CodeEntry from '../../components/signup/CodeEntry';
import PasswordInput from '../../components/shared/PasswordInput';
import { Field, TextInput } from '../../components/shared/Input';
import { Segmented } from '../../components/shared/Choice';
import { Actions, JoiningCard, PrimaryButton, StepTitle, TextButton } from './AuthKit';
import { NewAccountForm } from './RegisterScreen';
import { GoogleButton } from './GoogleButton';
import { RESEND_WAIT_SECONDS, type AuthFlow } from './useAuthFlow';

/** "As Cashier", or what happens with a join code. */
export function joiningDetail(c: CodeCheck): string {
  if (c.kind === 'join') return 'A manager lets you in and chooses your role.';
  if (c.supplier) return 'As their supplier';
  return `As ${c.role ?? 'team member'}`;
}

/** Step 1: the code. */
export function JoinCodeScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { go, joinCode, setJoinCode, setJoinCheck, setJoinMode, setRegEmail, authLoading, setAuthLoading, setAuthError } = auth;
  const [wrong, setWrong] = useState(false);

  const check = async (code: string): Promise<void> => {
    setAuthLoading(true);
    setAuthError('');
    setWrong(false);
    const res = await checkCode(code);
    setAuthLoading(false);
    if (!res.ok) {
      setWrong(true);
      setAuthError(res.error);
      return;
    }
    savePendingCode(code);
    setJoinCheck(res.data);
    setJoinMode('new');
    setRegEmail('');
    go('join-account');
  };

  return (
    <form
      className="flex flex-1 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void check(joinCode);
      }}
    >
      <StepTitle title="Join a business">Enter the 8-character code from your invitation email or the shop's QR picture.</StepTitle>
      <CodeEntry
        value={joinCode}
        onChange={(v) => {
          setJoinCode(v);
          setWrong(false);
        }}
        onComplete={(v) => void check(v)}
        onProblem={(m) => setAuthError(m)}
        disabled={authLoading}
        invalid={wrong}
      />
      <Actions>
        <PrimaryButton busy={authLoading} busyText="Checking the code…" disabled={joinCode.length !== CODE_LENGTH}>
          Continue
        </PrimaryButton>
        <TextButton onClick={() => go('login')}>I'm already in this business: sign in</TextButton>
      </Actions>
    </form>
  );
}

/** Step 2: make an account, or sign in to one. */
export function JoinAccountScreen({ auth }: { readonly auth: AuthFlow }): React.JSX.Element {
  const { loginOnline } = useAppStore();
  const {
    go,
    joinCode,
    setJoinCode,
    joinCheck,
    setJoinCheck,
    joinMode,
    setJoinMode,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    setForgotEmail,
    setVerifyEmail,
    setVerifyCountdown,
    authLoading,
    setAuthLoading,
    setAuthError,
    setAuthSuccess,
  } = auth;

  if (!joinCheck) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        <StepTitle title="Join a business" onBack={() => go('join')}>Enter your code first.</StepTitle>
      </div>
    );
  }
  const hint = joinCheck.kind === 'invite' ? joinCheck.email_hint : undefined;
  const wrongEmail = !!loginEmail.trim() && loginEmail.includes('@') && !fitsEmailHint(loginEmail, hint);

  const startAgain = (): void => {
    clearPendingCode();
    setJoinCheck(null);
    setJoinCode('');
    go('join');
  };

  const signIn = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setAuthError('Enter your email and password.');
      return;
    }
    if (wrongEmail) {
      setAuthError(`Sign in with the email the invitation was sent to (${hint}).`);
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await loginOnline(loginEmail, loginPassword);
    if (res.success) {
      // Signed in: use the code now (the app opens the business, or shows the request waiting).
      await applyPendingCode();
      setAuthLoading(false);
      if (!useAuthStore.getState().currentUser) go('login');
      return;
    }
    setAuthLoading(false);
    if (!res.emailConfirmRequired) {
      setAuthError(res.error || 'That email and password do not match.');
      return;
    }
    // The account exists but the email was never confirmed: confirm it, then the code is used.
    setVerifyEmail(loginEmail.trim());
    go('verify');
    const sent = await AuthOtpService.sendSignupCode(loginEmail.trim(), loginEmail.split('@')[0]);
    if (sent.success) {
      setVerifyCountdown(RESEND_WAIT_SECONDS);
      setAuthSuccess(`Confirm your email first. We sent a code to ${loginEmail.trim()}.`);
    }
  };

  const top = (
    <div className="flex flex-col gap-5">
      <StepTitle title="Almost there" onBack={startAgain} backLabel={`Code ${showCode(joinCode)}`}>
        {joinMode === 'new' ? 'Create your account to join.' : 'Sign in to add this business to your account.'}
      </StepTitle>
      <JoiningCard business={joinCheck.business_name} detail={joiningDetail(joinCheck)} />
      <Segmented
        size="lg"
        ariaLabel="Do you have an account?"
        value={joinMode}
        onChange={(m) => {
          setAuthError('');
          setJoinMode(m);
        }}
        options={[
          { id: 'new', label: "I'm new here" },
          { id: 'signin', label: 'I have an account' },
        ]}
      />
    </div>
  );

  if (joinMode === 'new') {
    return <NewAccountForm auth={auth} submitLabel="Create account and join" emailHint={hint} beforeFields={top} />;
  }

  return (
    <form onSubmit={signIn} className="flex flex-1 flex-col gap-5" noValidate>
      {top}
      <GoogleButton
        onSignedIn={async () => {
          await applyPendingCode();
          if (!useAuthStore.getState().currentUser) go('login');
        }}
        onError={setAuthError}
        busy={authLoading}
        setBusy={setAuthLoading}
        emailHint={hint}
      />
      <div className="flex flex-col gap-4">
        <Field
          label="Email"
          error={wrongEmail ? `The invitation was sent to ${hint}.` : undefined}
          hint={hint && !wrongEmail ? `Use the invited email: ${hint}` : undefined}
        >
          <TextInput
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            icon={<Mail aria-hidden />}
            placeholder="you@example.com"
            value={loginEmail}
            invalid={wrongEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
          />
        </Field>
        <div className="flex flex-col">
          <PasswordInput label="Password" placeholder="Your password" value={loginPassword} onChange={setLoginPassword} autoComplete="current-password" />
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
        <PrimaryButton busy={authLoading} busyText="Signing in…">Sign in and join</PrimaryButton>
      </Actions>
    </form>
  );
}
