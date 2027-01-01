import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, CreditCard, RotateCcw, Smartphone } from 'lucide-react';
import { acceptsAirtel, acceptsCards, acceptsMpesa, cancelOrder, checkCardPayment, checkPayment, fetchOrder, fetchOrders, friendlyError, Order, startCardPayment, startPayment, fetchOrderToken, isGuest, orderItemName, orderItemUnit } from '../api';
import { navigate } from '../router';
import { detectProvider, NETWORK_NAMES, normalizeKenyanPhone, PROVIDER_NAMES, providerByPrefix, type PromptProvider } from '../../../supabase/functions/shared/kenyaPhone';
import mpesaLogo from '../assets/payments/mpesa.png';
import airtelLogo from '../assets/payments/airtel.png';
import { CheckoutSteps } from './CartPage';
import { useAuth, useCart, useStorefront } from '../store';
import { ConfirmSheet, mustConfirm } from './ConfirmSheet';
import { StatusLinkCard } from './OrderStatus';
import { cardClass, ErrorText, fieldClass, formatDateTime, formatPrice, formatQuantity, Loading, primaryButton, secondaryButton, STATUS_CARD, StatusBadge } from '../ui';

const PAYABLE = ['pending_payment', 'payment_failed'];

type Method = 'mpesa' | 'airtel' | 'card';
const METHOD_NAMES: Record<Method, string> = { mpesa: 'M-Pesa', airtel: 'Airtel Money', card: 'card' };
const PAYMENT_WAIT_MS = 120_000;
/** A prompt sent through Paystack lasts 3 minutes; only after it may a payment page replace it. */
const LINKED_WAIT_MS = 185_000;
const LOGOS: Record<PromptProvider, string> = { mpesa: mpesaLogo, airtel: airtelLogo };

function ProviderLogo({ provider, muted = false }: { provider: PromptProvider; muted?: boolean }) {
  return (
    <span className="inline-flex h-8 shrink-0 items-center rounded-md bg-white px-1.5 ring-1 ring-black/5">
      <img src={LOGOS[provider]} alt={PROVIDER_NAMES[provider]} className={`h-full w-auto py-0.5 ${muted ? 'opacity-50 grayscale' : ''}`} />
    </span>
  );
}

/** Paystack sends the customer back with ?reference=… (and trxref). */
function cardReturnReference(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('reference') || params.get('trxref');
}

function PaymentPanel({ order, onChange }: { order: Order; onChange: () => Promise<void> }) {
  const account = useAuth((s) => s.account)!;
  const { currency } = useStorefront().business;
  // Mobile money or card. Which mobile money comes from the phone number, never a choice.
  const [kind, setKind] = useState<'mobile' | 'card'>('mobile');
  const [movedTo, setMovedTo] = useState<PromptProvider | null>(null);
  const [cardsOn, setCardsOn] = useState(false);
  const [airtelOn, setAirtelOn] = useState(false);
  const [mpesaOn, setMpesaOn] = useState(true);
  const [waysKnown, setWaysKnown] = useState(false);
  // The last prompt didn't work out, and Paystack's page can take the payment instead.
  const [linkOffered, setLinkOffered] = useState(false);
  const promptCanLink = useRef(false);
  const [phone, setPhone] = useState(account.phone);
  const [waiting, setWaiting] = useState(false);
  const [confirmingCard, setConfirmingCard] = useState<string | null>(() => cardReturnReference());
  const [timedOut, setTimedOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const startedAt = useRef(0);
  const mobileRef = useRef('');

  useEffect(() => {
    Promise.all([acceptsCards(), acceptsMpesa(), acceptsAirtel()]).then(([cards, mpesa, airtel]) => {
      setCardsOn(cards);
      setMpesaOn(mpesa);
      setAirtelOn(airtel);
      if (cards && !mpesa && !airtel) setKind('card');
      setWaysKnown(true);
    });
  }, []);

  // What the shop can send prompts with. The server checks again.
  const mobileOn: Record<PromptProvider, boolean> = { mpesa: mpesaOn, airtel: airtelOn };
  const anyMobile = mpesaOn || airtelOn;
  const mobileNames = [mpesaOn && 'M-Pesa', airtelOn && 'Airtel Money'].filter(Boolean).join(' or ');
  mobileRef.current = mobileNames;
  const detection = detectProvider(phone, movedTo);
  const mobileProvider = detection.kind === 'provider' ? detection.provider : null;
  const method: Method = kind === 'card' ? 'card' : mobileProvider ?? 'mpesa';
  const canPayMobile = detection.kind === 'provider' && mobileOn[detection.provider];
  const changePhone = (value: string) => {
    if (movedTo && normalizeKenyanPhone(value) !== normalizeKenyanPhone(phone)) setMovedTo(null);
    setPhone(value);
  };

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      if (Date.now() - startedAt.current > (promptCanLink.current ? LINKED_WAIT_MS : PAYMENT_WAIT_MS)) {
        setWaiting(false);
        setTimedOut(true);
        setLinkOffered(promptCanLink.current);
        return;
      }
      try {
        const { status } = await checkPayment(order.id);
        if (status !== 'pending_payment') {
          setWaiting(false);
          if (status === 'payment_failed') {
            setLinkOffered(promptCanLink.current);
            setError(`The ${METHOD_NAMES[method]} payment didn't complete. You can try again.`);
          }
          if (status === 'paid' || status === 'preparing') {
            navigate(`/order-confirmed/${order.id}`);
            return;
          }
          await onChange();
        }
      } catch {
        // A failed check shouldn't stop the wait; the next tick tries again.
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [waiting, order.id, onChange, method]);

  // Back from Paystack: ask until the payment is confirmed (the webhook usually beats us).
  useEffect(() => {
    if (!confirmingCard) return;
    const began = Date.now();
    let stopped = false;
    const finish = (message?: string) => {
      stopped = true;
      setConfirmingCard(null);
      window.history.replaceState(null, '', window.location.pathname);
      if (message) setError(message);
    };
    const tick = async () => {
      if (stopped) return;
      try {
        const { status } = await checkCardPayment(order.id, confirmingCard);
        if (status === 'paid' || status === 'preparing') {
          finish();
          navigate(`/order-confirmed/${order.id}`);
          return;
        }
        if (status === 'payment_failed') {
          finish(`Payment didn't go through. Try again${mobileRef.current ? `, or pay with ${mobileRef.current}` : ''}.`);
          await onChange();
          return;
        }
      } catch {
        // Keep asking.
      }
      if (Date.now() - began > 60_000) {
        finish('No Paystack confirmation yet. If paid, refresh in minutes.');
        return;
      }
      setTimeout(tick, 3000);
    };
    void tick();
    return () => { stopped = true; };
  }, [confirmingCard, order.id, onChange]);

  /** The payment waiting for "it's you?"; null when no confirmation is open. */
  const [waitingPay, setWaitingPay] = useState<(() => Promise<void>) | null>(null);
  const guarded = async (run: () => Promise<void>) => {
    if (mustConfirm()) setWaitingPay(() => run);
    else await run();
  };

  const handlePay = async (e: FormEvent) => {
    e.preventDefault();
    await guarded(pay);
  };

  const pay = async () => {
    setBusy(true);
    setError('');
    setTimedOut(false);
    setLinkOffered(false);
    try {
      if (method === 'card') {
        const { authorizationUrl } = await startCardPayment(order.id, `${window.location.origin}/account/orders/${order.id}`);
        window.location.assign(authorizationUrl);
        return;
      }
      if (detection.kind !== 'provider' || !canPayMobile) {
        setError('Enter a phone number that can get a prompt.');
        return;
      }
      promptCanLink.current = false;
      const sent = await startPayment(order.id, detection.msisdn, detection.provider, detection.ported);
      promptCanLink.current = sent.payLink === true;
      startedAt.current = Date.now();
      setWaiting(true);
    } catch (err) {
      if ((err as { code?: string }).code === 'CONFIRM_NEEDED') { setWaitingPay(() => pay); return; }
      if ((err as { code?: string }).code === 'PAYSTACK_REJECTED') setLinkOffered(true);
      setError(friendlyError(err, `Couldn't start the ${METHOD_NAMES[method]} payment. Try again.`));
    } finally {
      setBusy(false);
    }
  };

  /** "No prompt?": Paystack's own page, which also takes mobile money. */
  const handleLink = () => guarded(openLink);
  const openLink = async () => {
    setBusy(true);
    setError('');
    try {
      const { authorizationUrl } = await startCardPayment(order.id, `${window.location.origin}/account/orders/${order.id}`, true);
      window.location.assign(authorizationUrl);
    } catch (err) {
      if ((err as { code?: string }).code === 'CONFIRM_NEEDED') { setBusy(false); setWaitingPay(() => openLink); return; }
      setError(friendlyError(err, "Couldn't open the payment page. Try again."));
      setBusy(false);
      // The prompt may have been paid after all.
      await onChange().catch(() => undefined);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await cancelOrder(order.id);
      await onChange();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  if (confirmingCard) {
    return (
      <div role="status" className="rounded-xl bg-amber-50 p-6 text-center">
        <CreditCard size={36} className="mx-auto animate-pulse text-brand-deep" aria-hidden />
        <p className="mt-3 text-xl font-semibold">Confirming your payment</p>
        <p className="mt-1 text-muted">This takes seconds. Please don't pay again.</p>
      </div>
    );
  }

  if (waiting) {
    return (
      <div role="status" className="rounded-xl bg-amber-50 p-6 text-center">
        <Smartphone size={36} className="mx-auto animate-pulse text-brand-deep" aria-hidden />
        <p className="mt-3 text-xl font-semibold">Check your phone</p>
        <p className="mt-1 text-muted">
          Enter your {method === 'airtel' ? 'Airtel Money' : 'M-Pesa'} PIN on {phone} to pay.
        </p>
      </div>
    );
  }

  if (waysKnown && !anyMobile && !cardsOn) {
    return (
      <div className="space-y-4 rounded-xl bg-amber-50 p-5">
        <p role="status">This shop isn't taking online payments now.</p>
        <ErrorText>{error}</ErrorText>
        <button type="button" disabled={busy} onClick={handleCancel} className={secondaryButton}>Cancel order</button>
      </div>
    );
  }

  const choice = (value: 'mobile' | 'card', label: string, icon: React.ReactNode) => (
    <label className={`flex min-h-12 flex-1 cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2.5 font-medium ${kind === value ? 'border-brand-deep bg-white ring-2 ring-brand-deep/30' : 'border-line bg-white/60'}`}>
      <input type="radio" name="pay-method" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
      {icon}{label}
    </label>
  );

  // Numbers can be ported, so the customer can say their number moved network.
  const byPrefix = providerByPrefix(phone);
  const moveOptions = (detection.kind === 'provider' || detection.kind === 'no-provider')
    ? (['mpesa', 'airtel'] as const).filter((p) => p !== byPrefix && p !== movedTo && mobileOn[p])
    : [];
  const networkName = (detection.kind === 'provider' || detection.kind === 'no-provider') && detection.network ? NETWORK_NAMES[detection.network] : '';
  let networkNote: React.ReactNode = null;
  if (detection.kind === 'invalid') {
    networkNote = <span className="mt-1.5 block text-sm font-normal text-red-700">Not a Kenyan number. Use 07… or 254….</span>;
  } else if (detection.kind === 'no-provider' || (detection.kind === 'provider' && !mobileOn[detection.provider])) {
    const why = detection.kind === 'no-provider'
      ? `This is ${networkName ? `a ${networkName}` : 'an unknown'} number. This shop can't prompt it.`
      : `This shop isn't taking ${PROVIDER_NAMES[detection.provider]} online now. Try another number.`;
    networkNote = (
      <span role="alert" className="mt-1.5 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-normal text-red-800">
        {detection.kind === 'provider' && <ProviderLogo provider={detection.provider} muted />}
        <span>{why} Use another phone number{cardsOn ? ', pay by card' : ''}, or pay the shop directly.</span>
      </span>
    );
  } else if (detection.kind === 'provider') {
    networkNote = (
      <span className="mt-1.5 block text-sm font-normal text-muted">
        {PROVIDER_NAMES[detection.provider]}{' '}
        {detection.ported
          ? `number moved from ${networkName || 'another network'}`
          : `${networkName} number`}
      </span>
    );
  }

  return (
    <>
    {waitingPay && (
      <ConfirmSheet
        onClose={() => setWaitingPay(null)}
        onConfirmed={() => { const run = waitingPay; setWaitingPay(null); void run(); }}
      />
    )}
    <form onSubmit={handlePay} className="space-y-4 rounded-xl bg-amber-50 p-5">
      <CheckoutSteps step={3} />
      {timedOut && (
        <p role="status" className="rounded-lg bg-white px-3.5 py-2.5">
          Not confirmed. If paid, wait before paying again.
        </p>
      )}
      {linkOffered && (
        <div className="rounded-lg bg-white px-3.5 py-3">
          <p>No prompt? Pay on Paystack's secure page instead.</p>
          <button type="button" disabled={busy} onClick={() => void handleLink()} className={`${secondaryButton} mt-2 w-full sm:w-auto`}>Pay with a link</button>
        </div>
      )}
      {cardsOn && anyMobile && (
        <fieldset>
          <legend className="mb-2 font-medium">How would you like to pay?</legend>
          <div className="flex flex-col gap-2 sm:flex-row">
            {choice('mobile', mobileNames, <Smartphone size={18} aria-hidden />)}
            {choice('card', 'Card (Visa, Mastercard)', <CreditCard size={18} aria-hidden />)}
          </div>
        </fieldset>
      )}
      {kind === 'mobile' ? (
        <div>
          <label className="block font-medium">
            Phone number to pay from
            <span className="relative mt-1 block">
              <input required type="tel" autoComplete="tel" placeholder="0712 345 678" value={phone} onChange={(e) => changePhone(e.target.value)} className={`${fieldClass} ${mobileProvider ? 'pr-24' : ''}`} />
              {mobileProvider && (
                <span className="absolute inset-y-0 right-2 flex items-center">
                  <ProviderLogo provider={mobileProvider} muted={!mobileOn[mobileProvider]} />
                </span>
              )}
            </span>
          </label>
          <span aria-live="polite">{networkNote}</span>
          {movedTo ? (
            <button type="button" onClick={() => setMovedTo(null)} className="mt-1.5 text-sm font-medium underline">Use the network from the number</button>
          ) : moveOptions.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-x-3 text-sm">
              <span className="text-muted">Number moved network?</span>
              {moveOptions.map((p) => (
                <button key={p} type="button" onClick={() => setMovedTo(p)} className="font-medium underline">It's on {PROVIDER_NAMES[p]} now</button>
              ))}
            </span>
          )}
        </div>
      ) : (
        <p className="rounded-lg bg-white px-3.5 py-2.5 text-sm">
          Enter your card on Paystack's page, then return.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={busy || (kind === 'mobile' && !canPayMobile)} className={`${primaryButton} sm:flex-1`}>
          {busy ? 'Please wait…' : `Pay ${formatPrice(currency, order.total)} ${method === 'card' ? 'by card' : `with ${METHOD_NAMES[method]}`}`}
        </button>
        <button type="button" disabled={busy} onClick={handleCancel} className={secondaryButton}>Cancel order</button>
      </div>
      <p className="text-sm text-muted">
        {method === 'mpesa' ? 'A Safaricom prompt will appear on this phone. ' : method === 'airtel' ? 'An Airtel Money prompt will appear.' : ''}<a href="/payments" className="underline hover:text-ink">How payment works</a>
      </p>
    </form>
    </>
  );
}

/** Points, promo code and the rounding to whole shillings, each on its own line. */
export function OrderDiscounts({ order, currency }: { order: Order; currency: string }) {
  const points = Number(order.points_value ?? 0);
  const promo = Number(order.promo_value ?? 0);
  const rounding = Number(order.discount) - points - promo;
  return (
    <>
      {promo > 0 && <div className="flex justify-between"><dt className="text-muted">Promo {order.promo_code}</dt><dd>-{formatPrice(currency, promo)}</dd></div>}
      {points > 0 && <div className="flex justify-between"><dt className="text-muted">Points</dt><dd>-{formatPrice(currency, points)}</dd></div>}
      {rounding > 0.004 && <div className="flex justify-between"><dt className="text-muted">Rounded down</dt><dd>-{formatPrice(currency, rounding)}</dd></div>}
    </>
  );
}

function OrderDetail({ orderId }: { orderId: string }) {
  const guest = isGuest(useAuth((s) => s.session));
  // The status link, shown before payment too, so it isn't lost if the payment fails.
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => { void fetchOrderToken(orderId).then(setToken).catch(() => undefined); }, [orderId]);
  const { currency } = useStorefront().business;
  const add = useCart((s) => s.add);
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setOrder(await fetchOrder(orderId));
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (order === undefined) return <Loading />;
  if (order === null) return <p className="text-muted">We can't find that order.</p>;

  return (
    <div className="max-w-2xl">
      <a href="/account/orders" className="inline-flex min-h-11 items-center gap-2 font-medium text-brand-deep">
        <ArrowLeft size={18} aria-hidden /> All orders
      </a>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Order #{order.order_number}</h2>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-1 text-muted">{formatDateTime(order.created_at)}</p>

      {order.status === 'paid' && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3.5 py-3 font-medium text-emerald-900">
          <CheckCircle2 size={20} className="shrink-0" aria-hidden /> Thank you! We received your payment.
          <a href={`/order-confirmed/${order.id}`} className="underline">See confirmation</a>
        </p>
      )}
      {token && <StatusLinkCard token={token} orderNumber={order.order_number} guest={guest} />}
      {order.status === 'completed' && (
        <p className="mt-4 rounded-lg bg-sand px-3.5 py-3">
          Enjoyed your order? <a href="/reviews" className="font-medium underline">Leave a review</a>.
        </p>
      )}

      <ul className="mt-5 divide-y divide-line rounded-xl border border-line bg-white">
        {order.online_order_items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3 p-4">
            <span className="min-w-0">
              <span className="font-medium">{orderItemName(item)}</span>
              <span className="block text-sm text-muted">{formatQuantity(item.quantity, orderItemUnit(item))}</span>
            </span>
            <span className="shrink-0 font-medium">{formatPrice(currency, item.line_total)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-4 space-y-1.5">
        {order.delivery_fee > 0 && (
          <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{formatPrice(currency, order.delivery_fee)}</dd></div>
        )}
        <OrderDiscounts order={order} currency={currency} />
        <div className="flex justify-between text-xl font-semibold"><dt>Total</dt><dd>{formatPrice(currency, order.total)}</dd></div>
        {order.mpesa_receipt && (
          <div className="flex justify-between gap-3"><dt className="text-muted">M-Pesa receipt</dt><dd className="break-all">{order.mpesa_receipt}</dd></div>
        )}
        {order.payment_method === 'Card' && order.payment_reference && (
          <div className="flex justify-between gap-3"><dt className="text-muted">Paid by card</dt><dd className="break-all">{order.payment_reference}</dd></div>
        )}
      </dl>

      <p className="mt-4 text-muted">
        {order.fulfilment === 'delivery' ? `Delivery to ${order.delivery_address}` : 'Pickup from our shop'}
      </p>

      <div className="mt-5">
        {PAYABLE.includes(order.status) ? (
          <PaymentPanel order={order} onChange={load} />
        ) : (
          <button
            onClick={() => {
              order.online_order_items.forEach((item) => add(item.product_id, Number(item.quantity), Number(item.pack_size || 1) !== 1 ? item.pack_id : null));
              navigate('/cart');
            }}
            className={`${secondaryButton} w-full sm:w-auto`}
          >
            <RotateCcw size={18} aria-hidden /> Order again
          </button>
        )}
      </div>
    </div>
  );
}

export default function OrdersTab({ orderId }: { orderId?: string }) {
  const { currency } = useStorefront().business;
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (orderId) return;
    fetchOrders().then(setOrders).catch((err) => setError(friendlyError(err)));
  }, [orderId]);

  if (orderId) return <OrderDetail orderId={orderId} />;
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!orders) return <Loading />;
  if (orders.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line p-10 text-center">
        <p className="text-muted">You haven't placed an order yet.</p>
        <a href="/shop" className={`${primaryButton} mt-4`}>Go to the shop</a>
      </div>
    );
  }

  return (
    <ul className="space-y-5">
      {orders.map((order) => (
        <li key={order.id}>
          <a href={`/account/orders/${order.id}`} className={`${cardClass} block border-l-[6px] p-5 shadow-sm transition hover:shadow-md ${STATUS_CARD[order.status]}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-lg font-semibold">Order #{order.order_number}</span>
              <StatusBadge status={order.status} />
            </div>
            <p className="mt-2 line-clamp-2 text-muted">
              {order.online_order_items.map((i) => orderItemName(i)).join('; ')}
            </p>
            <div className="mt-3 flex flex-wrap items-center border-t border-black/5 pt-3 justify-between gap-2 text-sm text-muted">
              <span>{formatDateTime(order.created_at)}</span>
              <span className="text-base font-semibold text-ink">{formatPrice(currency, order.total)}</span>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}
