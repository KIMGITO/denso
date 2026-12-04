import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { authErrorMessage, createAccount, friendlyError, isProviderEnabled, joinShop, resetPasswordWithCode, saveOffersChoice, sendResetCode, storeSlug, supabase } from '../api';
import { showGoogleOneTap } from '../GoogleOneTap';
import { shopPictures } from '../shopPictures';
import { useAuth, useStorefront } from '../store';
import { ErrorText, fieldClass, primaryButton, secondaryButton } from '../ui';
import { CUSTOMER_FIELDS as F, isValidPhone, MESSAGES, NAME_MAX, normalizePhone } from '../customerProfile';

type Mode = 'signin' | 'signup' | 'forgot' | 'phone';

// Google shows by default, but only once Supabase says the provider is on (a button that can't
// work is never shown). Phone and Apple only appear once listed here, after they work in Supabase.
const ENABLED_PROVIDERS = (import.meta.env.VITE_AUTH_PROVIDERS ?? 'google').split(',').map((p: string) => p.trim());

/** Shortest password Supabase Auth accepts for a customer here. */
const PASSWORD_MIN = 8;

const toE164 = (phone: string) => normalizePhone(phone) ?? phone;

/**
 * Where a provider sign-in comes back to: this same page on this same shop address (the shop's
 * own subdomain or domain), so a customer is never sent to another shop or a general page. Only
 * the path is kept, never a host from the address bar. Supabase must allow
 * https://*.<shops domain>/** (and each shop's own domain) as redirect URLs.
 */
export function signInReturnUrl(): string {
  const path = window.location.pathname.startsWith('/') && !window.location.pathname.startsWith('//') ? window.location.pathname : '/account';
  return `${window.location.origin}${path}`;
}

/** Hides provider buttons Supabase has switched off. Undefined while checking. */
function useProviderOn(provider: 'google' | 'apple'): boolean | undefined {
  const [on, setOn] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let live = true;
    if (!ENABLED_PROVIDERS.includes(provider)) {
      setOn(false);
      return;
    }
    const load = async () => {
      const v = await isProviderEnabled(provider);
      if (live) setOn(v);
    };
    void load();
    return () => { live = false; };
  }, [provider]);
  return on;
}

/** Where the shopper returns after signing in by email from a "sign in to continue" prompt. */
export const RETURN_KEY = 'kaykays-return-to';

/** Opens Google/Apple sign-in. Returns a sentence when it can't start, or null when the page is leaving for the provider. */
async function startProviderSignIn(provider: 'google' | 'apple'): Promise<string | null> {
  const label = provider === 'google' ? 'Google' : 'Apple';
  if (!(await isProviderEnabled(provider))) return `${label} sign-in isn't available yet. Please use your email for now.`;
  const { error: authError } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: signInReturnUrl() } });
  return authError ? `We couldn't open ${label} sign-in (${authErrorMessage(authError, 'signin')}). Please use your email instead.` : null;
}

/** "- or -" between a form and the Google button. */
function OrDivider() {
  return (
    <p className="flex items-center gap-3 py-1 text-sm text-muted" role="separator">
      <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
    </p>
  );
}

/**
 * Shown instead of a "you need to sign in" error wherever an action needs an account: Google
 * (also offered automatically by One Tap) and a button to the sign-in form. Google returns to this
 * same page; the email form returns here after sign-in.
 */
export function SignInPrompt({ message, className = '' }: { message?: string; className?: string }) {
  const googleOn = useProviderOn('google');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const goEmail = () => {
    try { sessionStorage.setItem(RETURN_KEY, window.location.pathname); } catch { /* they can navigate back */ }
    window.location.assign('/account');
  };
  useEffect(() => { void showGoogleOneTap(); }, []);
  return (
    <div className={`space-y-3 ${className}`}>
      {message && <p>{message}</p>}
      {googleOn && (
        <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(await startProviderSignIn('google') ?? ''); setBusy(false); }} className={`${secondaryButton} w-full`}>
          <GoogleMark /> Continue with Google
        </button>
      )}
      <button type="button" onClick={goEmail} className={`${primaryButton} w-full`}>Sign in or create an account</button>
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

export function AuthForms() {
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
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

  const signInWith = async (provider: 'google' | 'apple') => {
    setError('');
    setBusy(true);
    const problem = await startProviderSignIn(provider);
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  const googleOn = useProviderOn('google');
  const appleOn = useProviderOn('apple');
  const showProviders = !done && (mode === 'signin' || mode === 'signup');

  const phoneButton = codeSent ? 'Sign in' : 'Send me a code';

  const handlePhone = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidPhone(phone)) {
      setError(MESSAGES.phone);
      return;
    }
    setBusy(true);
    try {
      if (!codeSent) {
        const { error: authError } = await supabase.auth.signInWithOtp({
          phone: toE164(phone),
          options: { data: { account_type: 'customer' } },
        });
        if (authError) setError(authErrorMessage(authError, 'phone'));
        else setCodeSent(true);
      } else {
        const { error: authError } = await supabase.auth.verifyOtp({ phone: toE164(phone), token: code, type: 'sms' });
        if (authError) setError(authErrorMessage(authError, 'code'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) setError(authErrorMessage(authError, 'signin'));
      } else if (mode === 'signup') {
        if (!name.trim()) {
          setError(MESSAGES.name);
          return;
        }
        if (password.length < PASSWORD_MIN) {
          setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
          return;
        }
        if (!isValidPhone(phone)) {
          setError(MESSAGES.phone);
          return;
        }
        const { error: authError, data } = await supabase.auth.signUp({
          email,
          password,
          options: {
            // Not "phone": the staff signup trigger copies that key into public.users, where it must be unique,
            // and customers may share a number, such as one family M-Pesa line.
            // shop_slug lets the database make the customer at sign-up (20261218002), so they appear
            // in the shop's Customers list even if they confirm their email on another device.
            data: { name, customer_phone: phone, account_type: 'customer', offers, shop_slug: storeSlug() },
            emailRedirectTo: `${window.location.origin}/account`,
          },
        });
        if (authError) {
          setError(authErrorMessage(authError, 'signup'));
        } else if (data.user && (data.user.identities ?? []).length === 0) {
          // Supabase answers a sign-up for an existing email with an empty user instead of an error.
          // The email may belong to a customer of another shop on the platform; never say so.
          // A sign-in link goes to that email instead, and the same words show as for a new
          // account. Opening the link signs them in here, and this shop gets its own record.
          await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/account` } });
          setDone('Please check your email and tap the link to confirm your account.');
        } else if (!data.session) {
          setDone('Please check your email and tap the link to confirm your account.');
        }
        // The database has made the account; with a session the auth listener loads it.
      } else if (!resetCodeSent) {
        // Step 1: a 6-digit code goes to the email (through our own mail, not Supabase's).
        await sendResetCode(email.trim());
        setResetCodeSent(true);
      } else {
        // Step 2: the code and a new password, then straight into the account.
        if (password.length < PASSWORD_MIN) {
          setError(`Your password needs at least ${PASSWORD_MIN} characters.`);
          return;
        }
        const problem = await resetPasswordWithCode(email.trim(), resetCode.trim(), password);
        if (problem) {
          setError(problem);
          return;
        }
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) {
          setDone('Your password is changed. Please sign in with it.');
          setMode('signin');
        }
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const titles = { signin: 'Welcome back', signup: 'Create your account', forgot: 'Reset your password', phone: 'Use your phone number' };
  const actions = { signin: 'Sign in', signup: 'Create account', forgot: resetCodeSent ? 'Save new password' : 'Send me a code', phone: 'Send me a code' };
  const subtitles = {
    signin: 'Sign in to order and follow your deliveries.',
    signup: 'Name and phone now, the rest later.',
    forgot: resetCodeSent ? `We emailed a 6-digit code to ${email}. Enter it with your new password.` : "Enter your email and we'll send you a code.",
    phone: "We'll text you a code to sign in.",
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
      {!done && mode === 'phone' && (
        <form onSubmit={handlePhone} className="mt-8 space-y-4">
          <label className="block font-medium">
            {F.phone.label}
            <input required type="tel" autoComplete="tel" placeholder={F.phone.placeholder} value={phone} disabled={codeSent} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
          </label>
          {codeSent && (
            <label className="block font-medium">
              Code we sent you
              <input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className={fieldClass} />
            </label>
          )}
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
            {busy ? 'Please wait…' : phoneButton}
          </button>
        </form>
      )}
      {!done && mode !== 'phone' && (
        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          {mode === 'signup' && (
            <>
              <label className="block font-medium">
                {F.name.label}
                <input required maxLength={NAME_MAX} autoComplete="name" placeholder={F.name.placeholder} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
              </label>
              <label className="block font-medium">
                {F.phone.label}
                <input required type="tel" autoComplete="tel" placeholder={F.phone.placeholder} value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
              </label>
            </>
          )}
          <label className="block font-medium">
            Email
            <input required type="email" autoComplete="email" value={email} disabled={mode === 'forgot' && resetCodeSent} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
          </label>
          {mode === 'forgot' && resetCodeSent && (
            <label className="block font-medium">
              6-digit code
              <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={resetCode} onChange={(e) => setResetCode(e.target.value)} className={fieldClass} />
              <span className="mt-1 block text-sm font-normal text-muted">Check your spam folder too. The code works for a few minutes.</span>
            </label>
          )}
          {(mode !== 'forgot' || resetCodeSent) && (
            <label className="block font-medium">
              {mode === 'forgot' ? 'New password' : 'Password'}
              <input
                required
                type="password"
                minLength={8}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={fieldClass}
              />
            </label>
          )}
          {mode === 'signup' && (
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
              <span>Send me offers and news</span>
            </label>
          )}
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
            {busy ? 'Please wait…' : actions[mode]}
          </button>
        </form>
      )}
      {showProviders && (googleOn || appleOn || ENABLED_PROVIDERS.includes('phone')) && (
        <div className="mt-4 space-y-2">
          <OrDivider />
          {googleOn && (
            <button type="button" disabled={busy} onClick={() => signInWith('google')} className={`${secondaryButton} w-full`}>
              <GoogleMark /> Continue with Google
            </button>
          )}
          {appleOn && (
            <button type="button" disabled={busy} onClick={() => signInWith('apple')} className={`${secondaryButton} w-full`}>Continue with Apple</button>
          )}
          {ENABLED_PROVIDERS.includes('phone') && (
            <button type="button" onClick={() => setMode('phone')} className={`${secondaryButton} w-full`}>Continue with phone number</button>
          )}
        </div>
      )}
      {!done && (
        <div className="mt-6 space-y-1 text-center">
          {mode === 'signin' && (
            <>
              <button onClick={() => setMode('signup')} className="block min-h-11 w-full font-medium text-brand-deep underline">New here? Create an account</button>
              <button onClick={() => { setResetCodeSent(false); setResetCode(''); setMode('forgot'); }} className="block min-h-11 w-full text-muted underline">Forgot your password?</button>
            </>
          )}
          {mode !== 'signin' && (
            <button onClick={() => setMode('signin')} className="block min-h-11 w-full font-medium text-brand-deep underline">Back to sign in</button>
          )}
        </div>
      )}
    </AuthLayout>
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
  const [name, setName] = useState<string>(isCustomerSignup ? (meta.name ?? meta.full_name ?? '') : '');
  const [phone, setPhone] = useState<string>(isCustomerSignup ? (meta.customer_phone ?? '') : '');
  const [offers, setOffers] = useState<boolean>(meta.offers === true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Please enter your own name.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError(MESSAGES.phone);
      return;
    }
    setBusy(true);
    try {
      await createAccount(name, phone);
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
    <AuthLayout title="One last step" subtitle="Your name and phone number.">
      {!isCustomerSignup && (
        <p className="mt-6 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          {session?.user.email ?? 'This account'} is also a staff login. To shop with it, enter your own name.
        </p>
      )}
      {accountError && !error && <div className="mt-6"><ErrorText>{accountError}</ErrorText></div>}
      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <label className="block font-medium">
          {F.name.label}
          <input required maxLength={NAME_MAX} autoComplete="name" placeholder={F.name.placeholder} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
        </label>
        <label className="block font-medium">
          {F.phone.label}
          <input required type="tel" autoComplete="tel" placeholder={F.phone.placeholder} value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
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

/**
 * Signed in, but this shop's own customer record couldn't be made (the store joins silently
 * when someone signs in here; 2026-12-03). Shows only the reason, never another shop's name.
 * Nothing from any other shop (orders, points, debts, addresses) comes along.
 */
export function JoinShopForm() {
  const site = useStorefront();
  const session = useAuth((s) => s.session);
  const reason = useAuth((s) => s.otherShop);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const join = async () => {
    setError('');
    setBusy(true);
    try {
      await joinShop(storeSlug());
      await useAuth.getState().refreshAccount();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={`Shop at ${site.business.name}`} subtitle={`You're signed in as ${session?.user.email ?? 'your account'}.`}>
      <p className="mt-6 text-muted">{reason}</p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-6 space-y-2">
        <button type="button" disabled={busy} onClick={join} className={`${primaryButton} w-full`}>{busy ? 'Please wait…' : 'Try again'}</button>
        <button type="button" disabled={busy} onClick={() => void supabase.auth.signOut()} className={`${secondaryButton} w-full`}>Use a different login</button>
      </div>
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
