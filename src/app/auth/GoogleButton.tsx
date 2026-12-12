// "Continue with Google" on the sign-in screens (web, Android, desktop), with an "or" line under
// it. Hidden when this build has no Google client. Rules: docs/adr/0001-google-sign-in-staff-app.md.
import React, { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { fitsEmailHint } from '../../services/joinCodes';
import {
  cancelGoogleDesktop,
  googleAvailable,
  googlePlatform,
  renderGoogleWebButton,
  signInWithGoogleNative,
  type GoogleOutcome,
} from '../../services/googleSignIn';
import { Loader } from '../../components/shared/Loader';
import { OutlineButton, TextButton } from './AuthKit';

/** Google's "G" in its own colours (Google's sign-in branding rules). */
function GoogleMark(): React.JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** "- or -" between the Google button and the email form. */
export function OrLine(): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 text-xs text-app-text-muted" role="separator">
      <span className="h-px flex-1 bg-app-border" />
      or
      <span className="h-px flex-1 bg-app-border" />
    </div>
  );
}

export function GoogleButton({
  onSignedIn,
  onError,
  busy,
  setBusy,
  emailHint,
}: {
  /** After the app has opened the session (e.g. use a join code, open the branch chooser). */
  readonly onSignedIn: () => Promise<void> | void;
  readonly onError: (message: string) => void;
  readonly busy: boolean;
  readonly setBusy: (v: boolean) => void;
  /** An invitation's masked email: the Google account must match it. */
  readonly emailHint?: string;
}): React.JSX.Element | null {
  const { loginWithGoogle, logout } = useAppStore();
  const platform = googlePlatform();
  const webSlot = useRef<HTMLDivElement>(null);
  const [waitingForBrowser, setWaitingForBrowser] = useState(false);
  const [webProblem, setWebProblem] = useState('');
  // The web button keeps its first callback: read the newest props through a ref.
  const latest = useRef({ onSignedIn, onError, emailHint });
  latest.current = { onSignedIn, onError, emailHint };

  const finish = async (o: GoogleOutcome): Promise<void> => {
    const { onSignedIn: done, onError: fail, emailHint: hint } = latest.current;
    if (!o.ok) {
      setBusy(false);
      if (!o.cancelled) fail(o.error);
      return;
    }
    const res = await loginWithGoogle(o.session);
    if (!res.success) {
      setBusy(false);
      fail(res.error || 'Google sign-in failed. Please try again.');
      return;
    }
    const email = useAuthStore.getState().currentUser?.email ?? '';
    if (hint && !fitsEmailHint(email, hint)) {
      await logout();
      setBusy(false);
      fail(`This Google account is ${email}. The invitation was sent to ${hint}: choose that Google account, or use email.`);
      return;
    }
    await done();
    setBusy(false);
  };

  useEffect(() => {
    if (platform !== 'web' || !googleAvailable() || !webSlot.current) return;
    let live = true;
    void (async () => {
      const problem = await renderGoogleWebButton(
        webSlot.current as HTMLDivElement,
        () => {
          latest.current.onError('');
          setBusy(true);
        },
        (o) => {
          if (live) void finish(o);
        },
      );
      if (live && problem) setWebProblem(problem);
    })();
    return () => {
      live = false;
    };
    // Drawn once per screen; the callback reads the newest props through `latest`.
  }, [platform]);

  if (!googleAvailable()) return null;

  const startNative = async (): Promise<void> => {
    onError('');
    setBusy(true);
    if (platform === 'desktop') setWaitingForBrowser(true);
    const o = await signInWithGoogleNative();
    setWaitingForBrowser(false);
    await finish(o);
  };

  return (
    <div className="flex flex-col gap-4">
      {platform === 'web' && !webProblem && (
        <div className="relative flex min-h-[44px] justify-center">
          <div ref={webSlot} className={`flex w-full justify-center ${busy ? 'pointer-events-none opacity-50' : ''}`} />
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center">
              <Loader size="inline" px={18} />
            </span>
          )}
        </div>
      )}
      {platform !== 'web' && (
        <div className="flex flex-col gap-1">
          <OutlineButton onClick={() => void startNative()} disabled={busy}>
            {busy ? <Loader size="inline" px={18} /> : <GoogleMark />}
            {waitingForBrowser ? 'Finish in your browser…' : 'Continue with Google'}
          </OutlineButton>
          {waitingForBrowser && <TextButton onClick={() => void cancelGoogleDesktop()}>Cancel</TextButton>}
        </div>
      )}
      {!(platform === 'web' && webProblem) && <OrLine />}
    </div>
  );
}
