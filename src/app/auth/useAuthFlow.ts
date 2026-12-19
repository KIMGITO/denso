// Sign-in, sign-up, joining, verification and password reset: every field and step of the auth
// screens (AuthPortal). App calls it once, so typed values survive screen swaps.
//
// The flow (agreed 2026-11-29):
//   Sign in | New account | Join          <- the three tabs before sign-in
//   Join: code (8 boxes, scan, picture) -> what it is for -> new account or sign in
//         -> confirm the email (6 digits) -> signed in -> the code is used (joined, or request sent)
//   Forgot password: email -> 6-digit code -> new password -> sign in
//   Continue with Google (every entry tab): Google proves the email, no code; a new account
//         adds its phone ('add-phone') before the start screen (docs/adr/0001)
// One email is one account; it can belong to any number of businesses.
import { useEffect, useState } from 'react';
import { useAppStore } from '../../stores/appStore';
import { joinName, type PersonName } from '../../utils/personName';
import { AuthOtpService } from '../../services/authOtpService';
import { toUserMessage } from '../../utils/userError';
import { captureWantedPlan } from '../../utils/wantedPlan';
import { applyPendingCode, codeFrom, savePendingCode, type CodeCheck } from '../../services/joinCodes';
import { clearPendingCodeStep, readPendingCodeStep, savePendingCodeStep, type PendingCodeStep } from './pendingCode';

export type AuthViewTab =
  | 'login'
  | 'register'
  | 'join'
  | 'join-account'
  | 'verify'
  | 'create-biz'
  | 'forgot-password'
  | 'verify-reset-code'
  | 'reset-password'
  | 'session-expired'
  | 'unauthorized'
  | 'add-phone'
  | 'start';

/** Screens someone signed out may be on. */
const GUEST_TABS: readonly AuthViewTab[] = [
  'login',
  'register',
  'join',
  'join-account',
  'forgot-password',
  'verify-reset-code',
  'reset-password',
  'verify',
  'session-expired',
  'unauthorized',
];

/** Seconds before another email code can be asked for (the server allows one per 45 s). */
export const RESEND_WAIT_SECONDS = 60;
const TICK_MS = 1000;
const MS_PER_SECOND = 1000;

/** A ?invite= or ?join= link: the code it carries, removed from the address bar at once. */
function codeFromAddress(): string | null {
  const url = new URL(window.location.href);
  const raw = url.searchParams.get('invite') ?? url.searchParams.get('join');
  if (raw === null) return null;
  url.searchParams.delete('invite');
  url.searchParams.delete('join');
  window.history.replaceState(null, '', url.pathname + url.search);
  return codeFrom(raw);
}

/** Counts down once a second while `active`. */
function useCountdown(active: boolean): [number, (s: number) => void] {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!active || left <= 0) return undefined;
    const t = window.setTimeout(() => setLeft((s) => s - 1), TICK_MS);
    return () => window.clearTimeout(t);
  }, [active, left]);
  return [left, setLeft];
}

export function useAuthFlow() {
  const { currentUser, memberships, canCreateBusiness, verifyEmailCode, loginOnline } = useAppStore();

  const [businessType, setBusinessType] = useState('');
  const finalBusinessType = businessType.trim();

  // A code in the link opens the Join tab with it filled in.
  const [linkCode] = useState(codeFromAddress);
  // A code emailed before the app was closed: open its screen again, email filled in.
  const [pendingAtStart] = useState(() => readPendingCodeStep());
  const [authViewTab, setAuthViewTab] = useState<AuthViewTab>(() => {
    if (linkCode) return 'join';
    if (pendingAtStart) return pendingAtStart.screen;
    return new URLSearchParams(window.location.search).has('plan') ? 'register' : 'login';
  });
  /** Platform admin only: the plan a new company is created on (no payment). */
  const [adminPlanCode, setAdminPlanCode] = useState<string | undefined>(undefined);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regName, setRegName] = useState<PersonName>({ firstName: '', lastName: '' });
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordAgain, setRegPasswordAgain] = useState('');

  // Join: the code, what it is for, and whether they make an account or sign in.
  const [joinCode, setJoinCode] = useState(linkCode ?? '');
  const [joinCheck, setJoinCheck] = useState<CodeCheck | null>(null);
  const [joinMode, setJoinMode] = useState<'new' | 'signin'>('new');

  const [verifyEmail, setVerifyEmail] = useState(pendingAtStart?.screen === 'verify' ? pendingAtStart.email : '');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyCountdown, setVerifyCountdown] = useCountdown(authViewTab === 'verify');
  const [isResending, setIsResending] = useState(false);

  const [forgotEmail, setForgotEmail] = useState(pendingAtStart?.screen === 'verify-reset-code' ? pendingAtStart.email : '');
  const [resetOtpCode, setResetOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCountdown, setResetCountdown] = useCountdown(authViewTab === 'verify-reset-code');

  const [authTermsOpen, setAuthTermsOpen] = useState(false);
  const [bizNameField, setBizNameField] = useState('');
  const [bizCountryField, setBizCountryField] = useState('Kenya');
  const [bizCurrencyField, setBizCurrencyField] = useState('Ksh');

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // The resend wait carries on from when the code was sent, not from zero.
  useEffect(() => {
    if (!pendingAtStart) return;
    const left = RESEND_WAIT_SECONDS - Math.floor((Date.now() - pendingAtStart.sentAt) / MS_PER_SECOND);
    if (left <= 0) return;
    if (pendingAtStart.screen === 'verify') setVerifyCountdown(left);
    else setResetCountdown(left);
  }, []);

  // Keep the code step while it is open; forget it once it is used (signed in, or on to a new password).
  const [pendingCode, setPendingCode] = useState<PendingCodeStep | null>(pendingAtStart);
  useEffect(() => {
    if (currentUser?.isVerified || authViewTab === 'reset-password') {
      clearPendingCodeStep();
      setPendingCode(null);
      return;
    }
    const email = authViewTab === 'verify' ? verifyEmail.trim() : authViewTab === 'verify-reset-code' ? forgotEmail.trim() : '';
    if (!email) return;
    savePendingCodeStep(authViewTab as PendingCodeStep['screen'], email);
    setPendingCode(readPendingCodeStep());
  }, [authViewTab, verifyEmail, forgotEmail, currentUser?.isVerified]);

  /** Back to the code screen for the code still waiting (from Sign in). */
  const resumePendingCode = (): void => {
    const step = readPendingCodeStep();
    if (!step) {
      setPendingCode(null);
      return;
    }
    if (step.screen === 'verify') setVerifyEmail(step.email);
    else setForgotEmail(step.email);
    setAuthError('');
    setAuthSuccess('');
    setAuthViewTab(step.screen);
  };

  /** Moves to another screen with no message left over from this one. */
  const go = (tab: AuthViewTab): void => {
    setAuthError('');
    setAuthSuccess('');
    setAuthViewTab(tab);
  };

  // A plan picked on the public plans page (?plan=pro&cycle=monthly): kept until they are
  // signed in; the start screen then opens it.
  useEffect(() => {
    captureWantedPlan();
  }, []);

  // A code link while already signed in: the start screen (or the app's Join sheet) uses it.
  useEffect(() => {
    if (linkCode) savePendingCode(linkCode);
  }, [linkCode]);

  // ?screen=login&email=... opens a screen with the email filled in. Codes never travel in the
  // address (they would stay in the browser history).
  useEffect(() => {
    const open = (): void => {
      const params = new URLSearchParams(window.location.search);
      const screen = params.get('screen') as AuthViewTab | null;
      const email = params.get('email') ?? '';
      if (!screen || !GUEST_TABS.includes(screen)) return;
      setAuthViewTab(screen);
      if (!email) return;
      if (screen === 'verify') setVerifyEmail(email);
      else if (screen === 'login') setLoginEmail(email);
      else if (screen === 'register') setRegEmail(email);
      else if (screen === 'forgot-password' || screen === 'verify-reset-code') setForgotEmail(email);
    };
    open();
    window.addEventListener('popstate', open);
    return () => window.removeEventListener('popstate', open);
  }, []);

  // The address bar follows the screen (phone Back works).
  useEffect(() => {
    if (currentUser) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('screen') !== authViewTab) {
      url.searchParams.set('screen', authViewTab);
      url.searchParams.delete('code');
      url.searchParams.delete('token');
      url.searchParams.delete('otp');
      window.history.pushState(null, '', url.pathname + url.search);
    }
  }, [authViewTab, currentUser]);

  // The screen follows the session: not confirmed -> verify; in no business -> start screen.
  useEffect(() => {
    if (!currentUser) {
      if (!GUEST_TABS.includes(authViewTab)) setAuthViewTab('login');
      return;
    }
    if (authViewTab === 'reset-password') return;
    if (!currentUser.isVerified) {
      setVerifyEmail(currentUser.email);
      setAuthViewTab('verify');
      return;
    }
    const inBusiness = memberships.some((m) => m.userId === currentUser.id && m.status === 'Active');
    // A Google sign-up has no phone yet: ask for it before anything else (a taken one is refused).
    if (!inBusiness && !currentUser.phone?.trim()) {
      if (authViewTab !== 'add-phone') setAuthViewTab('add-phone');
      return;
    }
    if (!inBusiness) {
      const stay = authViewTab === 'start' || (authViewTab === 'create-biz' && canCreateBusiness);
      if (!stay) setAuthViewTab('start');
    } else if (authViewTab === 'create-biz' || authViewTab === 'start' || authViewTab === 'add-phone') {
      setAuthViewTab('login');
    }
  }, [currentUser, canCreateBusiness, memberships, authViewTab]);

  const handleResendCode = async (): Promise<void> => {
    if (!verifyEmail.trim()) {
      setAuthError('Go back and enter your email.');
      return;
    }
    setIsResending(true);
    setAuthError('');
    setAuthSuccess('');
    const res = await AuthOtpService.sendSignupCode(verifyEmail.trim(), joinName(regName.firstName, regName.lastName) || verifyEmail.split('@')[0]);
    setIsResending(false);
    if (!res.success) {
      setAuthError(res.error || 'Could not send a new code. Try again.');
      return;
    }
    setVerifyCountdown(res.retryIn ?? RESEND_WAIT_SECONDS);
    if (res.skipped) {
      setAuthSuccess('A code was just sent. Use it, or wait.');
      return;
    }
    setVerifyCode('');
    setAuthSuccess(`New code sent to ${verifyEmail}.`);
  };

  /** The email code is right: sign in, then use a code kept from the Join tab (if any). */
  const handleVerifyOtpSubmit = async (codeToSubmit?: string): Promise<void> => {
    const code = codeToSubmit ?? verifyCode;
    if (!verifyEmail.trim()) {
      setAuthError('Go back and enter your email.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('');
    try {
      const res = await verifyEmailCode(verifyEmail, code);
      if (!res.success) {
        setAuthError(res.error || 'That code is wrong or has expired.');
        setVerifyCode('');
        return;
      }
      clearPendingCodeStep();
      setPendingCode(null);
      setAuthSuccess('Email confirmed. Signing you in…');
      const login = regPassword ? await loginOnline(verifyEmail, regPassword) : { success: false };
      if (login.success) {
        setAuthSuccess('');
        await applyPendingCode();
      } else {
        setLoginEmail(verifyEmail);
        setAuthViewTab('login');
        setAuthSuccess('Email confirmed. Enter your password to sign in.');
      }
    } catch (err) {
      setAuthError(toUserMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setAuthLoading(false);
    }
  };

  return {
    businessType,
    setBusinessType,
    finalBusinessType,
    authViewTab,
    setAuthViewTab,
    go,
    adminPlanCode,
    setAdminPlanCode,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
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
    joinCode,
    setJoinCode,
    joinCheck,
    setJoinCheck,
    joinMode,
    setJoinMode,
    verifyEmail,
    setVerifyEmail,
    verifyCode,
    setVerifyCode,
    verifyCountdown,
    setVerifyCountdown,
    isResending,
    forgotEmail,
    setForgotEmail,
    authTermsOpen,
    setAuthTermsOpen,
    resetOtpCode,
    setResetOtpCode,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    resetCountdown,
    setResetCountdown,
    handleResendCode,
    handleVerifyOtpSubmit,
    pendingCode,
    resumePendingCode,
    bizNameField,
    setBizNameField,
    bizCountryField,
    setBizCountryField,
    bizCurrencyField,
    setBizCurrencyField,
    authLoading,
    setAuthLoading,
    authError,
    setAuthError,
    authSuccess,
    setAuthSuccess,
  };
}

export type AuthFlow = ReturnType<typeof useAuthFlow>;
