import { FormEvent, useEffect, useState } from 'react';
import { usePaysOnline } from './usePaysOnline';
import { Copy, MessageCircle, Search } from 'lucide-react';
import { fetchOrderByToken, fetchOrders, findOrderByPhone, friendlyError, isGuest, PublicOrder, supabase } from '../api';
import { navigate } from '../router';
import { useAuth, useStorefront } from '../store';
import { rememberToken } from '../trackedOrders';
import { savePrefill } from '../signupPrefill';
import { ErrorText, fieldClass, formatDateTime, formatPrice, formatQuantity, Loading, pageClass, primaryButton, secondaryButton, StatusBadge } from '../ui';

export const SHORT_GUEST_NOTE = 'You ordered as a guest, so you have no account. Keep this link, or use your order number and phone number on our Track page or with our support.';
const NOT_FOUND = "We couldn't find an order with those details.";

/** Leaves the guest login and opens sign-up filled in with what they gave at checkout. */
export async function createAccountFromGuest(): Promise<void> {
  const a = useAuth.getState().account;
  if (a) savePrefill({ firstName: a.firstName ?? '', lastName: a.lastName ?? '', phone: a.phone ?? '', email: a.email ?? '' });
  await supabase.auth.signOut({ scope: 'local' });
  navigate('/account');
}

export const statusUrl = (token: string) => `${window.location.origin}/track/${token}`;

/** The order's status link with Copy and WhatsApp, and the guest warning. */
export function StatusLinkCard({ token, orderNumber, guest }: { token: string; orderNumber: string; guest: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = statusUrl(token);
  const share = `https://wa.me/?text=${encodeURIComponent(`Order ${orderNumber} status: ${url}`)}`;
  // The browser that placed a guest order keeps its link, so a later account here can take it.
  useEffect(() => { if (guest) rememberToken(token); }, [guest, token]);
  return (
    <section className="card mt-6 space-y-3 p-5 sm:p-6">
      <h2 className="text-lg font-medium">Your order status link</h2>
      <p className="break-all text-sm text-muted">{url}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={secondaryButton} onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => undefined)}>
          <Copy size={16} aria-hidden /> {copied ? 'Copied' : 'Copy link'}
        </button>
        <a href={share} target="_blank" rel="noreferrer" className={secondaryButton}>
          <MessageCircle size={16} aria-hidden /> Share to WhatsApp
        </a>
      </div>
      <p className="text-sm text-muted">Anyone with this link can see the order's status.</p>
      {guest && (
        <>
          <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm">{SHORT_GUEST_NOTE}</p>
          <button type="button" className={primaryButton} onClick={() => void createAccountFromGuest()}>
            Create an account
          </button>
        </>
      )}
    </section>
  );
}

/** What anyone holding the link (or number and phone) sees: no address, no email, read only. */
export function OrderStatusView({ order }: { order: PublicOrder }) {
  const { business } = useStorefront();
  const session = useAuth((s) => s.session);
  const [ownId, setOwnId] = useState<string | null>(null);
  const unpaid = order.status === 'pending_payment' || order.status === 'payment_failed';
  const paysOnline = usePaysOnline();
  // Only the browser that placed it (or its account) can pay.
  useEffect(() => {
    if (!session || !unpaid) return;
    fetchOrders().then((list) => setOwnId(list.find((o) => o.order_number === order.orderNumber)?.id ?? null)).catch(() => undefined);
  }, [session, unpaid, order.orderNumber]);

  return (
    <div className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display-md">Order #{order.orderNumber}</h2>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-1 text-muted">
        {order.customerName} {order.phoneMasked} · {formatDateTime(order.createdAt)} · {order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}
      </p>
      <ul className="mt-4 divide-y divide-line">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3 py-3">
            <span>{item.name} <span className="text-muted">  {formatQuantity(item.quantity, item.unit ?? '')}</span></span>
            <span className="font-medium">{formatPrice(business.currency, item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-line pt-3 text-xl font-semibold">
        <span>Total</span><span>{formatPrice(business.currency, order.total)}</span>
      </div>
      {unpaid && (paysOnline === false
        ? <p className="mt-4 text-sm text-muted">Not paid yet. {business.name} isn't taking payments online: pay the shop directly.</p>
        : ownId
          ? <a href={`/account/orders/${ownId}`} className={`${primaryButton} mt-4`}>Pay now</a>
          : <p className="mt-4 text-sm text-muted">Not paid yet. Pay from the browser you ordered in, or contact us.</p>)}
      <p className="mt-4 text-sm text-muted">Questions about this order? <a href="/contact" className="underline">Contact {business.name}</a> and give the order number.</p>
    </div>
  );
}

/** /track/:token */
export function OrderStatusPage({ token }: { token: string }) {
  const [order, setOrder] = useState<PublicOrder | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    fetchOrderByToken(token).then(setOrder).catch((e) => { setError(friendlyError(e)); setOrder(null); });
  }, [token]);
  if (order === undefined) return <Loading />;
  return (
    <div className={`${pageClass} w-prose`}>
      {order ? <OrderStatusView order={order} /> : (
        <div className="text-center">
          <h1 className="display-md">{error || NOT_FOUND}</h1>
          <a href="/track" className={`${primaryButton} mt-6`}>Track an order</a>
        </div>
      )}
    </div>
  );
}

/** Order number and phone, for anyone without an account signed in. */
export function FindOrderForm() {
  const session = useAuth((s) => s.session);
  const [number, setNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setOrder(null);
    try {
      const found = await findOrderByPhone(number.trim(), phone.trim());
      if (found) setOrder(found); else setError(NOT_FOUND);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={find} className="card space-y-4 p-5">
        <label className="block font-medium">
          Order number
          <input required autoCapitalize="characters" maxLength={12} value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} placeholder="For example K7M2Q" className={fieldClass} />
        </label>
        <label className="block font-medium">
          Phone number on the order
          <input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" className={fieldClass} />
        </label>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={`${primaryButton} w-full`}><Search size={17} aria-hidden /> {busy ? 'Looking…' : 'Find order'}</button>
      </form>
      {order && <OrderStatusView order={order} />}
      {isGuest(session) && <p className="text-sm text-muted">{SHORT_GUEST_NOTE}</p>}
    </div>
  );
}
