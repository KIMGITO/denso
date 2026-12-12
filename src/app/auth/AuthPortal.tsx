// Sign-in and onboarding screens (always light). On a phone the screen is the page: brand row,
// the three tabs (Sign in / New account / Join), the screen's title and fields, and its button at
// the bottom within thumb reach. From a tablet up the same thing sits in a centred card.
import React from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { setConsoleOpen } from '../../utils/platformConsole';
import { TermsDialog } from '../../components/legal/TermsDialog';
import StartScreen from '../../components/signup/StartScreen';
import { Segmented } from '../../components/shared/Choice';
import type { AuthFlow, AuthViewTab } from './useAuthFlow';
import { BranchChooser } from './BranchChooser';
import { LoginScreen } from './LoginScreen';
import { RegisterScreen } from './RegisterScreen';
import { VerifyEmailScreen } from './VerifyEmailScreen';
import { CreateBusinessScreen } from './CreateBusinessScreen';
import { JoinAccountScreen, JoinCodeScreen } from './JoinTeamScreen';
import { ForgotPasswordScreen, VerifyResetCodeScreen, ResetPasswordScreen } from './PasswordResetScreens';
import { Actions, Notice, PrimaryButton, StepTitle } from './AuthKit';
import { AddPhoneScreen } from './AddPhoneScreen';

type EntryTab = 'login' | 'register' | 'join';
const ENTRY_TABS: ReadonlyArray<{ id: EntryTab; label: string }> = [
  { id: 'login', label: 'Sign in' },
  { id: 'register', label: 'New account' },
  { id: 'join', label: 'Join' },
];
const isEntryTab = (t: AuthViewTab): t is EntryTab => ENTRY_TABS.some((e) => e.id === t);

/** Screens that need the wider card (plans, the start choices). */
const WIDE: readonly AuthViewTab[] = ['start', 'create-biz'];

export function AuthPortal({
  auth,
  showBranchChooser,
  companyNames,
  isPlatformAdmin,
  onOpenBranchChooser,
  onCloseBranchChooser,
}: {
  readonly auth: AuthFlow;
  /** Someone in more than one branch picks one before any screen opens. */
  readonly showBranchChooser: boolean;
  /** Company names for the chooser's headings, by tenant id. */
  readonly companyNames: Record<string, string>;
  readonly isPlatformAdmin: boolean;
  readonly onOpenBranchChooser: () => void;
  readonly onCloseBranchChooser: () => void;
}): React.JSX.Element {
  const { currentUser, canCreateBusiness, logout } = useAppStore();
  const { authViewTab, go, setAdminPlanCode, authTermsOpen, setAuthTermsOpen, authError, authSuccess } = auth;
  const wide = WIDE.includes(authViewTab) && !showBranchChooser;

  const screen = (): React.ReactNode => {
    if (showBranchChooser && currentUser) {
      return (
        <BranchChooser
          currentUser={currentUser}
          companyNames={companyNames}
          isPlatformAdmin={isPlatformAdmin}
          onCloseBranchChooser={onCloseBranchChooser}
        />
      );
    }
    const screens: Record<AuthViewTab, () => React.ReactNode> = {
      'login': () => <LoginScreen auth={auth} onOpenBranchChooser={onOpenBranchChooser} />,
      'register': () => <RegisterScreen auth={auth} />,
      'join': () => <JoinCodeScreen auth={auth} />,
      'join-account': () => <JoinAccountScreen auth={auth} />,
      'verify': () => <VerifyEmailScreen auth={auth} />,
      'create-biz': () => canCreateBusiness ? <CreateBusinessScreen auth={auth} /> : null,
      'forgot-password': () => <ForgotPasswordScreen auth={auth} />,
      'verify-reset-code': () => <VerifyResetCodeScreen auth={auth} />,
      'reset-password': () => <ResetPasswordScreen auth={auth} />,
      'add-phone': () => (currentUser ? <AddPhoneScreen auth={auth} /> : null),
      'session-expired': () => (
          <div className="flex flex-1 flex-col gap-5">
            <Clock size={28} className="text-amber-600" aria-hidden />
            <StepTitle title="You were signed out">Sign in again to carry on.</StepTitle>
            <Actions>
              <PrimaryButton type="button" onClick={() => go('login')}>Sign in</PrimaryButton>
            </Actions>
          </div>
        ),
      'unauthorized': () => (
          <div className="flex flex-1 flex-col gap-5">
            <ShieldCheck size={28} className="text-red-600" aria-hidden />
            <StepTitle title="No access">Your account is not allowed to open this business.</StepTitle>
            <Actions>
              <PrimaryButton
                type="button"
                onClick={async () => {
                  await logout();
                  go('login');
                }}
              >
                Sign out
              </PrimaryButton>
            </Actions>
          </div>
        ),
      'start': () => currentUser ? (
          <StartScreen
            onCreateBusiness={(planCode) => {
              setAdminPlanCode(planCode);
              go('create-biz');
            }}
            onSignOut={() => logout()}
            onOpenConsole={isPlatformAdmin ? () => setConsoleOpen(true) : undefined}
          />
        ) : null,
    };
    return screens[authViewTab]();
  };

  return (
    <div className="light-scope flex-1 min-h-0 overflow-y-auto bg-app-card text-app-text sm:bg-slate-100 select-none">
      <div
        className={`mx-auto flex min-h-full w-full flex-col gap-6 px-4 pt-[calc(1rem+var(--inset-top))] pb-[calc(1.5rem+var(--inset-bottom))] sm:min-h-0 sm:my-10 sm:rounded-3xl sm:border sm:border-slate-200 sm:bg-white sm:px-8 sm:py-8 sm:shadow-sm ${
          wide ? 'max-w-3xl' : 'max-w-md'
        }`}
      >
        <header className="flex items-center gap-2.5">
          <img src="/denso.svg" alt="" className="h-9 w-9 rounded-xl border border-amber-500/30 object-cover" />
          <span className="font-display text-lg font-semibold tracking-tight text-app-text">Denso</span>
        </header>

        {!currentUser && isEntryTab(authViewTab) && (
          <Segmented size="lg" ariaLabel="Sign in or join" value={authViewTab} onChange={(t) => go(t)} options={[...ENTRY_TABS]} />
        )}

        {(authError || authSuccess) && (
          <div className="flex flex-col gap-2" aria-live="polite">
            {authError && <Notice tone="error">{authError}</Notice>}
            {authSuccess && <Notice tone="success">{authSuccess}</Notice>}
          </div>
        )}

        <main className="flex flex-1 flex-col">{screen()}</main>
      </div>
      <TermsDialog open={authTermsOpen} onClose={() => setAuthTermsOpen(false)} />
    </div>
  );
}
