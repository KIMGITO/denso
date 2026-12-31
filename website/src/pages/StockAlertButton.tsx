import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { cancelStockAlert, fetchMyStockAlerts, friendlyError, isGuest, Product, requestStockAlert } from '../api';
import { useAuth } from '../store';
import { secondaryButton } from '../ui';

/**
 * On a sold-out product: one email when it is back (20261231088). Signed-in shoppers only, so the
 * email is their own verified one; guests and visitors are asked to sign in.
 */
export function StockAlertButton({ product }: { product: Product }) {
  const session = useAuth((s) => s.session);
  const account = useAuth((s) => s.account);
  const signedIn = !!session && !!account && !isGuest(session);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (!signedIn) return setWaiting(false);
    let live = true;
    fetchMyStockAlerts().then((ids) => { if (live) setWaiting(ids.includes(product.id)); }, () => undefined);
    return () => { live = false; };
  }, [signedIn, product.id]);

  if (!signedIn) {
    return (
      <a href="/account" className={`${secondaryButton} mt-3 min-h-11`}>
        <Bell size={18} aria-hidden /> Sign in to get an alert
      </a>
    );
  }

  const change = async (ask: boolean) => {
    setBusy(true);
    setError('');
    try {
      await (ask ? requestStockAlert(product.id) : cancelStockAlert(product.id));
      setWaiting(ask);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      {waiting ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-2 font-medium"><Check size={18} aria-hidden /> We'll email you when it's back</span>
          <button type="button" onClick={() => change(false)} disabled={busy} className="text-sm font-medium underline">Cancel</button>
        </p>
      ) : (
        <button type="button" onClick={() => change(true)} disabled={busy} className={`${secondaryButton} min-h-11`}>
          <Bell size={18} aria-hidden /> Tell me when it's back
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
