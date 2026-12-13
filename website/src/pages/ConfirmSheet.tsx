import { FormEvent, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { needsConfirm } from '../../../supabase/functions/shared/freshSignIn';
import { confirmWithGoogle, confirmWithPassword, friendlyError } from '../api';
import { renderGoogleButton } from '../GoogleOneTap';
import { useAuth } from '../store';
import { ErrorText, fieldClass, primaryButton } from '../ui';

/** Whether this person has to confirm before a payment. The server decides again. */
export function mustConfirm(): boolean {
  const session = useAuth.getState().session;
  return !!session && needsConfirm(session.access_token, session.user.app_metadata, Date.now());
}

/** "It's you?" before money is asked for: Google, or the account's password. */
export function ConfirmSheet({ onClose, onConfirmed }: { onClose: () => void; onConfirmed: () => void }) {
  const userId = useAuth((s) => s.session?.user.id) ?? '';
  const email = useAuth((s) => s.account?.email) ?? '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(true);
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!slot.current) return;
    void renderGoogleButton(slot.current, setError, async (credential, nonce) => {
      const problem = await confirmWithGoogle(credential, nonce, userId).catch((e) => friendlyError(e));
      if (!problem) onConfirmed();
      return problem;
    }).then((unavailable) => { if (unavailable) setGoogle(false); });
    // Drawn once: Google's button keeps the handler it was given.
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const problem = await confirmWithPassword(email, password, userId);
      if (problem) setError(problem);
      else onConfirmed();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="signin-sheet fixed inset-0 z-[80] flex items-end justify-center lg:items-center" role="presentation">
      <button type="button" aria-label="Close" onClick={onClose} className="signin-sheet-backdrop absolute inset-0 bg-black/45" />
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-sheet-title" className="signin-sheet-panel relative w-full max-w-md rounded-t-3xl bg-white px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-6 shadow-2xl lg:rounded-3xl">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid size-11 place-items-center rounded-full text-muted hover:bg-sand"><X size={20} /></button>
        <h2 id="confirm-sheet-title" className="pr-10 text-2xl font-semibold">Confirm it's you to pay</h2>
        <p className="mt-1.5 text-muted">{email}</p>
        {google && <div ref={slot} className="mt-5 flex min-h-11 justify-center" />}
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block font-medium">
            Password
            <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} />
          </label>
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>{busy ? 'Please wait…' : 'Confirm and pay'}</button>
        </form>
        <a href="/account" className="mt-3 inline-block text-sm underline" onClick={onClose}>Forgot password? Sign out, then reset it.</a>
      </div>
    </div>
  );
}
