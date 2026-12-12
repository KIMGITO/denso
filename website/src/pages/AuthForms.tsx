import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Eye, EyeOff, X } from 'lucide-react';
import { CheckCircle2 } from 'lucide-react';
import { authErrorMessage, createAccount, friendlyError, saveOffersChoice, shopConfirm, shopReset, shopSendReset, shopSignIn, shopSignUp, startGuest, supabase } from '../api';
import { GOOGLE_POPUP, renderGoogleButton, showGoogleOneTap, signInWithGoogle } from '../GoogleOneTap';
import { shopPictures } from '../shopPictures';
import { useAuth, useStorefront } from '../store';
import { ErrorText, fieldClass, primaryButton, secondaryButton } from '../ui';
import { CUSTOMER_FIELDS as F, isValidPhone, MESSAGES, NAME_MAX, namePartsFromMeta } from '../customerProfile';
import { confirmProblem, passwordsDiffer } from '../../../src/utils/passwordRule';

type Mode = 'signin' | 'signup' | 'forgot' | 'confirm';

/** Shortest password Supabase Auth accepts for a customer here. */
const PASSWORD_MIN = 8;

/** The second password box on every form that makes an account. Marked as soon as it differs. */
function PasswordAgain({ password, value, onChange, shown = false }: { password: string; value: string; onChange: (value: string) => void; shown?: boolean }) {
  const differs = passwordsDiffer(password, value);
  return (
    <label className="block font-medium">
      Type your password again
      <input required type={shown ? 'text' : 'password'} autoComplete="new-password" aria-invalid={differs} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} />
      {differs && <span className="mt-1 block text-sm font-normal text-red-700">Not the same as above.</span>}
    </label>
  );
}

/** Where the shopper returns after signing in by email from a "sign in to continue" prompt. */
export const RETURN_KEY = 'kaykays-return-to';

/** "- or -" between a form and the Google button. */
function OrDivider() {
  return (
    <p className="flex items-center gap-3 py-1 text-sm text-muted" role="separator">
      <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
    </p>
  );
}

/** The sign-in sheet: one per page, opened by anything that needs an account. */
const useSignInSheet = create<{ open: boolean; message: string }>(() => ({ open: false, message: '' }));

/** Opens the sign-in sheet (Google first, email second). Safe to call when already signed in: it then does nothing. */
export function askToSignIn(message = 'Sign in to continue.') {
  if (useAuth.getState().session) return;
  useSignInSheet.setState({ open: true, message });
}

function rememberReturn() {
  try { sessionStorage.setItem(RETURN_KEY, window.location.pathname); } catch { /* they can navigate back */ }
}

/** The big "Continue with Google" button. Always shown; it never waits on any check. */
function GoogleButton({ onError, className = '' }: { onError: (message: string) => void; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  // One Tap stayed silent (new browser, no Google session): show Google's own popup button instead.
  useEffect(() => {
    if (!popup || !slot.current) return;
    void renderGoogleButton(slot.current, onError).then((problem) => { if (problem) { setPopup(false); onError(problem); } });
  }, [popup]);
  if (popup) return <div ref={slot} className={`flex min-h-11 justify-center ${className}`} />;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        rememberReturn();
        const problem = await signInWithGoogle();
        if (problem === GOOGLE_POPUP) setPopup(true);
        else if (problem) onError(problem);
        setBusy(false);
      }}
      className={`google-button ${className}`}
    >
      <GoogleMark /> {busy ? 'Opening Google…' : 'Continue with Google'}
    </button>
  );
}

/** Mounted once in the layout. Slides up from the bottom on phones, sits centred on wide screens. */
export function SignInSheet() {
  const { open, message } = useSignInSheet();
  const session = useAuth((s) => s.session);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const close = () => { useSignInSheet.setState({ open: false }); setError(''); };
  useEffect(() => { if (session && open) close(); }, [session, open]);
  useEffect(() => {
    if (!open) return;
    void showGoogleOneTap();
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  const goEmail = () => { rememberReturn(); close(); window.location.assign('/account'); };
  return (
    <div className="signin-sheet fixed inset-0 z-[80] flex items-end justify-center lg:items-center" role="presentation">
      <button type="button" aria-label="Close" onClick={close} className="signin-sheet-backdrop absolute inset-0 bg-black/45" />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="signin-sheet-title" className="signin-sheet-panel relative w-full max-w-md rounded-t-3xl bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-3 shadow-2xl outline-none lg:rounded-3xl lg:pb-7">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line lg:hidden" aria-hidden />
        <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 grid size-11 place-items-center rounded-full text-muted hover:bg-sand"><X size={20} /></button>
        <h2 id="signin-sheet-title" className="pr-10 text-2xl font-semibold">Sign in to continue</h2>
        <p className="mt-1.5 text-muted">{message}</p>
        <GoogleButton onError={setError} className="mt-6 w-full" />
        <OrDivider />
        <button type="button" onClick={goEmail} className={`${secondaryButton} w-full`}>Use my email instead</button>
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}

/**
 * Shown instead of a "you need to sign in" error wherever an action needs an account: Google
 * right there, and the full sign-in sheet for email. Google returns to this same page.
 */
export function SignInPrompt({ message, className = '' }: { message?: string; className?: string }) {
  const [error, setError] = useState('');
  return (
    <div className={`space-y-3 ${className}`}>
      {message && <p>{message}</p>}
      <GoogleButton onError={setError} className="w-full" />
      <button type="button" onClick={() => askToSignIn(message)} className={`${primaryButton} w-full`}>Sign in or create an account</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** The panel beside every sign-in form. It drops away on phones. */
function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { business, products } = useStorefront();
  // One of the shop's own product photos behind the words; the plain brand colour when it has none.
  const photo = shopPictures(products, 1)[0]?.src;
  return (
    <div className="grid lg:min-h-[44rem] lg:grid-cols-2">
      <div className="relative isolate hidden overflow-hidden bg-hero text-cream lg:block">
        {photo && <img src={photo} alt="" className="hero-photo absolute inset-0 -z-20 size-full object-cover" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/20 to-black/10" />
        <div className="rise-in flex h-full flex-col justify-end p-12 xl:p-16">
          <p className="display-lg max-w-md font-display leading-[1.08]">Your shopping, a few taps away.</p>
          <p className="mt-4 max-w-sm text-lg leading-relaxed text-cream/85">
            Order from {business.name}, follow your deliveries, and set up regular orders.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="rise-in w-full max-w-md">
          <h1 className="display-lg">{title}</h1>
          {subtitle && <p className="mt-3 text-lg text-muted">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Checkout without an account: a name is all it takes. An email and password are optional and make
 * it a saved account (orders, points, faster next time). The phone number is asked at payment.
 */
export function GuestCheckoutForm() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordAgain, setPasswordAgain] = useState('');
  const [save, setSave] = useState(false);
  const [offers, setOffers] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firstName.trim()) return setError(MESSAGES.firstName);
    if (save && password.length < PASSWORD_MIN) return setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
    const mismatch = save ? confirmProblem(password, passwordAgain) : null;
    if (mismatch) return setError(mismatch);
    setBusy(true);
    try {
      const problem = await startGuest({ firstName, lastName, email: save ? email : '', password: save ? password : '', offers });
      if (problem) setError(problem);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <NameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
        <span>Save my details for next time <span className="text-muted">(optional)</span></span>
      </label>
      {save && (
        <>
          <label className="block font-medium">
            Email
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
          </label>
          <label className="block font-medium">
            Password
            <input required type="password" minLength={PASSWORD_MIN} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
            <span className="mt-1 block text-sm font-normal text-muted">At least {PASSWORD_MIN} characters.</span>
          </label>
          <PasswordAgain password={password} value={passwordAgain} onChange={setPasswordAgain} />
        </>
      )}
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
        <span>Send me offers and news</span>
      </label>
      <ErrorText>{error}</ErrorText>
      <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>{busy ? 'Please wait…' : 'Continue as guest'}</button>
    </form>
  );
}

/** What a visitor sees at checkout: Google in one tap, or a guest checkout, or their own sign-in. Nobody is forced to make an account. */
export function CheckoutSignIn() {
  const [error, setError] = useState('');
  return (
    <div className="site-gutter w-standard py-8">
      <div className="mx-auto w-full max-w-md">
        <h1 className="display-lg">How would you like to check out?</h1>
        <p className="mt-3 text-muted">Your cart is saved. No account is needed, and no phone number yet.</p>
        <GoogleButton onError={setError} className="mt-6 w-full" />
        <ErrorText>{error}</ErrorText>
        <div className="mt-4"><OrDivider /></div>
        <h2 className="mt-4 text-lg font-medium">Continue as a guest</h2>
        <div className="mt-3"><GuestCheckoutForm /></div>
        <p className="mt-6 text-center text-sm text-muted">
          Already have an account?{' '}
          <button type="button" className="font-medium text-ink underline" onClick={() => askToSignIn('Sign in to finish your order. Your cart is saved.')}>Sign in</button>
        </p>
      </div>
    </div>
  );
}

export function AuthForms() {
  const [mode, setMode] = useState<Mode>('signin');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordAgain, setPasswordAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [offers, setOffers] = useState(false);
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [resetCode, setResetCode] = useState('');

  // Someone who declines on Google's page comes back with an error in the address.
  useEffect(() => {
    // Drops the leading "#" of the address hash: matches "#" in "#error=x"; rejects the "#" in "a#b".
    // https://regex101.com/?regex=%5E%23&testString=%23error%3Dx
    const params = new URLSearchParams(`${window.location.search}&${window.location.hash.replace(/^#/, '')}`);
    if (params.get('error')) {
      setError("That sign-in didn't finish. Please try again, or use your email.");
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const showProviders = !done && mode !== 'confirm';
  // Sign-up is two short steps: email and password, then name and phone.
  const [signupStep, setSignupStep] = useState<1 | 2>(1);
  const [showPassword, setShowPassword] = useState(false);
  const switchMode = (next: Mode) => { setError(''); setSignupStep(1); setPasswordAgain(''); setMode(next); };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        const problem = await shopSignIn(email, password);
        if (problem) setError(problem);
      } else if (mode === 'signup' && signupStep === 1) {
        if (password.length < PASSWORD_MIN) {
          setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
          return;
        }
        const mismatch = confirmProblem(password, passwordAgain);
        if (mismatch) {
          setError(mismatch);
          return;
        }
        setSignupStep(2);
        return;
      } else if (mode === 'signup') {
        if (!firstName.trim()) {
          setError(MESSAGES.firstName);
          return;
        }
        if (password.length < PASSWORD_MIN) {
          setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
          return;
        }
        // No phone number here: it is asked later, when delivery or payment needs it.
        const problem = await shopSignUp({ firstName, lastName, phone: '', email, password, offers });
        if (problem) setError(problem);
        else switchMode('confirm');
      } else if (mode === 'confirm') {
        const problem = await shopConfirm(email.trim(), signupCode.trim(), password);
        if (problem) setError(problem);
        else setSignupCode('');
      } else if (!resetCodeSent) {
        // Step 1: a 6-digit code goes to the email (through our own mail, not Supabase's).
        await shopSendReset(email.trim());
        setResetCodeSent(true);
      } else {
        // Step 2: the code and a new password, then straight into the account.
        if (password.length < PASSWORD_MIN) {
          setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
          return;
        }
        const problem = await shopReset(email.trim(), resetCode.trim(), password);
        if (problem) setError(problem);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const titles = { signin: 'Welcome back', signup: 'Create your account', forgot: 'Reset your password', confirm: 'Confirm your email' };
  const actions = { signin: 'Sign in', signup: signupStep === 1 ? 'Continue' : 'Create account', forgot: resetCodeSent ? 'Save new password' : 'Send me a code', confirm: 'Confirm and sign in' };
  const subtitles = {
    signin: 'Sign in to order and follow your deliveries.',
    signup: signupStep === 1 ? 'Step 1 of 2: your email and a password.' : 'Step 2 of 2: your name.',
    forgot: resetCodeSent ? `We emailed a 6-digit code to ${email}. Enter it with your new password.` : "Enter your email and we'll send you a code.",
    confirm: `We emailed a 6-digit code to ${email}. Enter it here and your account is ready.`,
  };

  return (
    <AuthLayout title={titles[mode]} subtitle={subtitles[mode]}>
      {done && (
        <div role="status" className="card mt-8 p-6 text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-700" aria-hidden />
          <p className="mt-3 text-lg">{done}</p>
          <button
            onClick={() => { setDone(''); setMode('signin'); }}
            className={`${secondaryButton} mt-5`}
          >
            Back to sign in
          </button>
        </div>
      )}
      {!done && (
        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          {mode === 'confirm' && (
            <label className="block font-medium">
              6-digit code
              <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={signupCode} onChange={(e) => setSignupCode(e.target.value)} className={fieldClass} />
              <span className="mt-1 block text-sm font-normal text-muted">Check your spam folder too. The code works for a few minutes.</span>
            </label>
          )}
          {mode === 'signup' && signupStep === 2 && (
            <>
              <NameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
            </>
          )}
          {mode !== 'confirm' && !(mode === 'signup' && signupStep === 2) && (
          <label className="block font-medium">
            Email
            <input required type="email" autoComplete="email" value={email} disabled={mode === 'forgot' && resetCodeSent} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
          </label>
          )}
          {mode === 'forgot' && resetCodeSent && (
            <label className="block font-medium">
              6-digit code
              <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={resetCode} onChange={(e) => setResetCode(e.target.value)} className={fieldClass} />
              <span className="mt-1 block text-sm font-normal text-muted">Check your spam folder too. The code works for a few minutes.</span>
            </label>
          )}
          {mode !== 'confirm' && (mode !== 'forgot' || resetCodeSent) && !(mode === 'signup' && signupStep === 2) && (
            <label className="block font-medium">
              {mode === 'forgot' ? 'New password' : 'Password'}
              <span className="relative block">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                minLength={8}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${fieldClass} pr-12`}
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink">
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              </span>
              {mode !== 'signin' && <span className="mt-1 block text-sm font-normal text-muted">At least {PASSWORD_MIN} characters.</span>}
            </label>
          )}
          {mode === 'signup' && signupStep === 1 && (
            <PasswordAgain password={password} value={passwordAgain} onChange={setPasswordAgain} shown={showPassword} />
          )}
          {mode === 'signup' && signupStep === 2 && (
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
              <span>Send me offers and news</span>
            </label>
          )}
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
            {busy ? 'Please wait…' : actions[mode]}
          </button>
          {mode === 'signup' && signupStep === 2 && (
            <button type="button" onClick={() => { setError(''); setSignupStep(1); }} className="block min-h-11 w-full text-muted underline">Back</button>
          )}
        </form>
      )}
      {showProviders && (
        <div className="mt-4 space-y-2">
          <OrDivider />
          <GoogleButton onError={setError} className="w-full" />
        </div>
      )}
      {!done && (
        <div className="mt-6 space-y-1 text-center">
          {mode === 'signin' && (
            <>
              <button onClick={() => switchMode('signup')} className="block min-h-11 w-full font-medium text-brand-deep underline">New here? Create an account</button>
              <button onClick={() => { setResetCodeSent(false); setResetCode(''); switchMode('forgot'); }} className="block min-h-11 w-full text-muted underline">Forgot your password?</button>
            </>
          )}
          {mode !== 'signin' && (
            <button onClick={() => switchMode('signin')} className="block min-h-11 w-full font-medium text-brand-deep underline">Back to sign in</button>
          )}
        </div>
      )}
    </AuthLayout>
  );
}

/** First name (required) and last name (optional), side by side on wide screens. */
export function NameFields({ firstName, lastName, onFirstName, onLastName }: {
  firstName: string; lastName: string; onFirstName: (v: string) => void; onLastName: (v: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block font-medium">
        {F.firstName.label}
        <input required maxLength={NAME_MAX} autoComplete="given-name" placeholder={F.firstName.placeholder} value={firstName} onChange={(e) => onFirstName(e.target.value)} className={fieldClass} />
      </label>
      <label className="block font-medium">
        {F.lastName.label}
        <input maxLength={NAME_MAX} autoComplete="family-name" placeholder={F.lastName.placeholder} value={lastName} onChange={(e) => onLastName(e.target.value)} className={fieldClass} />
      </label>
    </div>
  );
}

/** Asks for the details a confirmed login is missing, which Google doesn't provide. */
export function FinishAccountForm() {
  const session = useAuth((s) => s.session);
  const accountError = useAuth((s) => s.accountError);
  const meta = session?.user.user_metadata ?? {};
  const provider = session?.user.app_metadata?.provider;
  // Only a customer sign-up or Google gives us the person's own name. A staff login made in the
  // ISMS app carries the name typed there, often the business name, so it isn't offered here.
  const isCustomerSignup = meta.account_type === 'customer' || (provider && provider !== 'email' && provider !== 'phone');
  const metaName = isCustomerSignup ? namePartsFromMeta(meta) : { firstName: '', lastName: '' };
  const [firstName, setFirstName] = useState<string>(metaName.firstName);
  const [lastName, setLastName] = useState<string>(metaName.lastName);
  const [phone, setPhone] = useState<string>(isCustomerSignup ? (meta.customer_phone ?? '') : '');
  const [offers, setOffers] = useState<boolean>(meta.offers === true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firstName.trim()) {
      setError('Please enter your own first name.');
      return;
    }
    if (phone.trim() && !isValidPhone(phone)) {
      setError(MESSAGES.phone);
      return;
    }
    setBusy(true);
    try {
      await createAccount(firstName, lastName, phone);
      if (offers) await saveOffersChoice(true);
      await useAuth.getState().refreshAccount();
      if (!useAuth.getState().account) {
        setError(useAuth.getState().accountError || 'Your account was created, but we couldn\'t open it. Please refresh the page.');
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="One last step" subtitle="Your name. Your phone number can wait.">
      {!isCustomerSignup && (
        <p className="mt-6 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          {session?.user.email ?? 'This account'} is also a staff login. To shop with it, enter your own name.
        </p>
      )}
      {accountError && !error && <div className="mt-6"><ErrorText>{accountError}</ErrorText></div>}
      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <NameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
        <label className="block font-medium">
          {F.phone.label} <span className="font-normal text-muted">(optional, add it later)</span>
          <input type="tel" autoComplete="tel" placeholder={F.phone.placeholder} value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
          <span>Send me offers and news</span>
        </label>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>{busy ? 'Please wait…' : 'Continue'}</button>
      </form>
    </AuthLayout>
  );
}

export function NewPasswordForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: authError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (authError) {
      setError(authErrorMessage(authError, 'password'));
      return;
    }
    useAuth.getState().setRecovering(false);
  };

  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <label className="block font-medium">
          New password
          <input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
        </label>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>Save password</button>
      </form>
    </AuthLayout>
  );
}
