import { orderingPaused, pauseText, useShopPause } from '../shopPause';
import { phonePay } from '../infoPages';
import { usePaysOnline } from './usePaysOnline';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Gift, Lock, MapPin, Minus, Plus, ShoppingBag, Store, Tag, Trash2, Truck, X } from 'lucide-react';
import { acceptsAirtel, acceptsCards, acceptsMpesa, checkPromoCode, CartLine, fetchAvailability, fetchRewards, friendlyError, locationOf, LocationDraft, placeOrder, Product, PromoCheck, Rewards, updateProfile, fetchOrderToken, isGuest } from '../api';
import { CUSTOMER_FIELDS as F, displayPhone, formatLocation, isValidPhone, MESSAGES } from '../customerProfile';
import DeliveryLocationFields from './DeliveryLocationFields';
import { navigate } from '../router';
import { productPaths } from '../seo';
import { useAuth, useCart, usePanels, usePromo, useSite, useStorefront } from '../store';
import { lineMax, linePrice, lineSoldOut, packOf, packText } from '../cartRules';
import { hasStorePicker } from '../stores';
import { cardClass, ErrorText, fieldClass, formatPrice, Notice, pageClass, perUnit, primaryButton, ProductImage, promotionLabel, roundQty, StockNote, TrustStrip } from '../ui';
import { rememberToken } from '../trackedOrders';
import { CheckoutSignIn, FinishAccountForm, RETURN_KEY } from './AuthForms';

/** Where to send the shopper after a sign-in that leaves the page (Google returns to /account). */
export { RETURN_KEY };

type Row = { line: CartLine; product: Product };

function useCartRows(): Row[] {
  const { products } = useStorefront();
  const lines = useCart((s) => s.lines);
  return lines
    .map((line) => ({ line, product: products.find((p) => p.id === line.productId) }))
    // A line whose pack this branch no longer sells waits with the missing ones.
    .filter((row): row is Row => Boolean(row.product) && (!row.line.packId || !!packOf(row.product, row.line.packId)));
}

/** Cart lines this branch has no product for: kept, listed as not sold here, left out of checkout. */
function useMissingLines(): CartLine[] {
  const { products } = useStorefront();
  const lines = useCart((s) => s.lines);
  const byId = new Map(products.map((p) => [p.id, p]));
  return lines.filter((l) => !byId.has(l.productId) || (l.packId && !packOf(byId.get(l.productId), l.packId)));
}

const subtotalOf = (rows: Row[]) => rows.reduce((sum, { line, product }) => sum + linePrice(product, line) * line.quantity, 0);

/** Cart, then sign-in and details, then payment on the order page. */
export function CheckoutSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const steps = [
    { label: 'Cart', href: '/cart' },
    { label: 'Checkout', href: '/checkout' },
    { label: 'Pay' },
    { label: 'Confirmed' },
  ];
  return (
    <ol className="flex items-center gap-2 text-sm font-medium sm:gap-3" aria-label="Checkout steps">
      {steps.map(({ label, href }, index) => {
        const number = index + 1;
        const state = number < step ? 'done' : number === step ? 'current' : 'next';
        const content = (
          <>
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${state === 'next' ? 'border border-line text-muted' : 'bg-ink text-cream'}`}>
              {state === 'done' ? <CheckCircle2 size={15} aria-hidden /> : number}
            </span>
            <span className={`truncate ${state === 'next' ? 'text-muted' : ''} ${state === 'current' ? '' : 'hidden md:inline'}`}>{label}</span>
          </>
        );
        return (
          <li key={label} className="flex min-w-0 items-center gap-2 sm:gap-3" aria-current={state === 'current' ? 'step' : undefined}>
            {index > 0 && <span className={`h-px w-4 shrink-0 sm:w-8 ${state === 'next' ? 'bg-line' : 'bg-ink'}`} aria-hidden />}
            {state === 'done' && href && step < 3
              ? <a href={href} className="flex items-center gap-2 hover:underline">{content}</a>
              : <span className="flex items-center gap-2">{content}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Checks the cart's promo code against today's subtotal. The server checks again when the order is placed. */
function usePromoCheck(subtotal: number) {
  const code = usePromo((s) => s.code);
  const [result, setResult] = useState<PromoCheck | null>(null);
  const [error, setError] = useState('');
  const session = useAuth((s) => s.session);
  useEffect(() => {
    if (!code) {
      setResult(null);
      setError('');
      return;
    }
    let live = true;
    checkPromoCode(code, subtotal)
      .then((r) => { if (live) { setResult(r); setError(''); } })
      .catch((err) => { if (live) { setResult(null); setError(friendlyError(err, "We couldn't check that code.")); } });
    return () => { live = false; };
  }, [code, subtotal, session]);
  return { code, result, error };
}

function PromoField({ subtotal }: { subtotal: number }) {
  const { currency } = useStorefront().business;
  const setCode = usePromo((s) => s.setCode);
  const { code, result, error } = usePromoCheck(subtotal);
  const [input, setInput] = useState('');

  if (code) {
    return (
      <div className={`rounded-lg p-3 text-sm ${result ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-800'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold"><Tag size={15} aria-hidden /> {code}</span>
          <button type="button" onClick={() => setCode('')} aria-label="Remove promo code" className="-m-2 grid size-9 place-items-center"><X size={16} aria-hidden /></button>
        </div>
        <p className="mt-1">
          {result
            ? `${promotionLabel(result, currency)}: you save ${formatPrice(currency, result.saving)}.${result.description ? ` ${result.description}` : ''}`
            : error || 'Checking…'}
        </p>
      </div>
    );
  }
  // Not a <form>: on checkout this box sits inside the order form, and a form inside a form
  // made Apply reload the page (the code was never applied). Enter in the box applies it too.
  const apply = () => { if (input.trim()) setCode(input.trim().toUpperCase()); };
  return (
    <div role="group" aria-label="Promo code" className="flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Promo code</span>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }}
          placeholder="Promo code"
          autoCapitalize="characters"
          className="field mt-0 uppercase placeholder:normal-case"
        />
      </label>
      <button type="button" onClick={apply} className="btn btn-secondary shrink-0 rounded-lg px-4">Apply</button>
    </div>
  );
}

/** Said on the cart and checkout when the shop takes no payment online. */
const noPaymentText = (business: { name: string; contactPhone: string | null }) =>
  `${business.name} isn't taking online orders yet. ${business.contactPhone ? `Call ${business.contactPhone} or visit` : 'Visit'} the shop to order.`;

function DeliveryEstimate() {
  const { settings, deliveryZones, business, branches } = useStorefront();
  // Each branch is its own shop, so pickup is at this shop's own address first.
  const pickupAt = business.address ?? branches.find((b) => b.address)?.address;
  return (
    <div className="space-y-2 text-sm text-muted">
      {settings.deliveryEnabled && (
        <p className="flex gap-2">
          <Truck size={16} className="mt-0.5 shrink-0 text-ember" aria-hidden />
          {deliveryZones.length > 0
            ? `Delivery from ${formatPrice(business.currency, Math.min(...deliveryZones.map((z) => Number(z.fee))))} depending on your area (${deliveryZones.map((z) => z.name).slice(0, 4).join(', ')}${deliveryZones.length > 4 ? '…' : ''}).`
            : Number(settings.deliveryFee) > 0 ? `Delivery ${formatPrice(business.currency, settings.deliveryFee)}.` : 'Free delivery.'}
          {' '}<a href="/delivery" className="underline hover:text-ink">Details</a>
        </p>
      )}
      <p className="flex gap-2">
        <MapPin size={16} className="mt-0.5 shrink-0 text-ember" aria-hidden />
        Free pickup{pickupAt ? ` at ${pickupAt}` : ' from our shop'}.
      </p>
    </div>
  );
}

/** Every minute while the cart is open: how much is left, so the cart never asks for more. */
const AVAILABILITY_REFRESH_MS = 60_000;

function useFreshAvailability(ids: string[]) {
  const apply = useSite((s) => s.applyAvailability);
  const key = ids.join(',');
  useEffect(() => {
    if (!key) return;
    let live = true;
    const load = () => fetchAvailability(key.split(',')).then((f) => { if (live) apply(f); }).catch(() => undefined);
    load();
    const timer = window.setInterval(load, AVAILABILITY_REFRESH_MS);
    return () => { live = false; window.clearInterval(timer); };
  }, [key, apply]);
}

export default function CartPage() {
  const site = useStorefront();
  const { products, business, settings } = site;
  const paysOnline = usePaysOnline();
  const { setQuantity, remove, reduced, clearReduced, lines } = useCart();
  const rows = useCartRows();
  const missing = useMissingLines();
  const paths = productPaths(products);
  const subtotal = subtotalOf(rows);
  const { result: promo } = usePromoCheck(subtotal);

  useFreshAvailability(rows.map((r) => r.product.id));

  if (rows.length === 0 && missing.length === 0) {
    return (
      <Notice title="Your cart is empty" body="Add from our shop, or ask our assistant.">
        <a href="/shop" className={`${primaryButton} mt-6`}>Go to the shop</a>
      </Notice>
    );
  }

  const saving = promo?.saving ?? 0;
  const shortBy = Number(settings.minOrder) - subtotal;

  return (
    <div className={`${pageClass} w-standard`}>
      <CheckoutSteps step={1} />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="display-lg">Your Cart</h1>
        <a href="/shop" className="flex items-center gap-1.5 py-2 font-medium text-muted hover:text-ink"><ArrowLeft size={17} aria-hidden /> Continue shopping</a>
      </div>
      {reduced.length > 0 && (
        <div role="status" className="mt-6 flex items-start justify-between gap-3 rounded-lg bg-amber-50 p-3 text-sm">
          <p>We lowered {reduced.length === 1 ? 'one item' : `${reduced.length} items`} to what we have left.</p>
          <button type="button" onClick={clearReduced} className="shrink-0 font-medium underline">OK</button>
        </div>
      )}
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <ul className="space-y-4">
          {rows.map(({ line, product }) => {
            const pack = packOf(product, line.packId);
            const max = lineMax(product, line, lines);
            return (
            <li key={`${product.id}:${line.packId ?? ''}`} className={`${cardClass} flex gap-3 p-3 sm:gap-4 sm:p-4`}>
              <a href={paths.get(product.id)} className="size-20 shrink-0 overflow-hidden rounded-lg sm:size-24">
                <ProductImage product={product} width={240} />
              </a>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-medium"><a href={paths.get(product.id)} className="hover:underline">{product.name}</a></h2>
                    <p className="text-sm text-muted">{formatPrice(business.currency, linePrice(product, line))} / {pack ? packText(pack) : perUnit(product.unit)}</p>
                    {lineSoldOut(product, line.packId) && <p className="text-sm font-medium text-red-700">{product.inStock && pack ? `No ${pack.name} left. Remove it to order.` : 'Sold out. Remove it to order.'}</p>}
                    <StockNote product={product} />
                  </div>
                  <button onClick={() => remove(product.id, line.packId)} aria-label={`Remove ${product.name}`} className="grid size-11 shrink-0 place-items-center text-muted hover:text-red-700">
                    <Trash2 size={19} aria-hidden />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center rounded-full border border-line">
                    <button
                      aria-label={`Less ${product.name}`}
                      disabled={!!pack && line.quantity <= 1}
                      onClick={() => setQuantity(product.id, pack ? Math.max(1, line.quantity - 1) : Math.max(0.1, roundQty(line.quantity - (line.quantity > 1 ? 1 : 0.1))), line.packId)}
                      className="grid size-11 place-items-center"
                    >
                      <Minus size={17} aria-hidden />
                    </button>
                    <label>
                      <span className="sr-only">Amount of {product.name} in {pack ? pack.name : product.unit}</span>
                      <QtyBox value={line.quantity} max={max} onChange={(v) => setQuantity(product.id, v, line.packId)} />
                    </label>
                    <button aria-label={`More ${product.name}`} disabled={line.quantity + 1 > max} onClick={() => setQuantity(product.id, line.quantity + 1, line.packId)} className="grid size-11 place-items-center disabled:opacity-40">
                      <Plus size={17} aria-hidden />
                    </button>
                  </div>
                  <p className="font-semibold">{formatPrice(business.currency, linePrice(product, line) * line.quantity)}</p>
                </div>
              </div>
            </li>
            );
          })}
          {missing.length > 0 && (
            <li className={`${cardClass} p-4`}>
              <h2 className="text-lg font-medium">Not at {business.name}</h2>
              <p className="text-sm text-muted">These stay in your cart, not this order.</p>
              <ul className="mt-2 divide-y divide-line">
                {missing.map((line) => (
                  <li key={`${line.productId}:${line.packId ?? ''}`} className="flex items-center justify-between gap-2 py-1">
                    <span className="min-w-0 truncate">{line.name ?? 'An item'}{line.packName ? `, ${line.packName}` : ''} × {line.quantity}</span>
                    <button type="button" onClick={() => remove(line.productId, line.packId)} aria-label={`Remove ${line.name ?? 'item'}`} className="grid size-11 shrink-0 place-items-center text-muted hover:text-red-700">
                      <Trash2 size={19} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>

        <aside className={`${cardClass} space-y-5 p-5 lg:sticky lg:top-36`} aria-label="Order summary">
          <h2 className="text-xl font-medium">Order summary</h2>
          <PromoField subtotal={subtotal} />
          <dl className="space-y-1.5 border-t border-line pt-4">
            <div className="flex justify-between gap-3"><dt className="text-muted">Products ({rows.length})</dt><dd>{formatPrice(business.currency, subtotal)}</dd></div>
            {saving > 0 && <div className="flex justify-between gap-3 text-emerald-800"><dt>Promo {promo?.code}</dt><dd>-{formatPrice(business.currency, saving)}</dd></div>}
            <div className="flex justify-between gap-3"><dt className="text-muted">Delivery</dt><dd className="text-muted">At checkout</dd></div>
            <div className="flex justify-between gap-3 pt-1 text-xl font-semibold"><dt>Estimated total</dt><dd>{formatPrice(business.currency, Math.floor(subtotal - saving))}</dd></div>
          </dl>
          <DeliveryEstimate />
          {shortBy > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm">Add {formatPrice(business.currency, shortBy)} more for the {formatPrice(business.currency, settings.minOrder)} minimum order.</p>}
          {paysOnline === false && <p className="text-sm text-red-800">{noPaymentText(business)}</p>}
          <button onClick={() => navigate('/checkout')} disabled={paysOnline === false || rows.length === 0 || shortBy > 0 || rows.some((r) => lineSoldOut(r.product, r.line.packId))} className="btn btn-accent min-h-12 w-full">
            <Lock size={17} aria-hidden /> {rows.length === 0 ? `Remove items not at ${business.name}` : 'Checkout'}
          </button>
          {paysOnline && phonePay(site) && <p className="text-center text-sm text-muted">Secure payment with {phonePay(site)} on your phone</p>}
        </aside>
      </div>
      <div className="mt-10"><TrustStrip site={site} compact /></div>
    </div>
  );
}

export function CheckoutPage() {
  const site = useStorefront();
  const { business, settings, deliveryZones } = site;
  // False while the company's plan is read-only (20261204004): the shop shows, orders wait.
  const pause = useShopPause((s) => s.pause);
  const paused = orderingPaused(pause);
  const ordersClosed = site.site?.ordersOpen === false;
  // No way to pay online: the server refuses the order (20261231104), so say it before they start.
  const noPayment = usePaysOnline() === false;
  const rows = useCartRows();
  const clear = useCart((s) => s.clear);
  const ready = useAuth((s) => s.ready);
  const session = useAuth((s) => s.session);
  const account = useAuth((s) => s.account);
  const setPromo = usePromo((s) => s.setCode);
  const subtotal = subtotalOf(rows);
  const { code: promoCode, result: promo, error: promoError } = usePromoCheck(subtotal);

  const [fulfilment, setFulfilment] = useState<'delivery' | 'pickup'>(settings.deliveryEnabled ? 'delivery' : 'pickup');
  const [location, setLocation] = useState<LocationDraft>(locationOf(null));
  const [saveLocation, setSaveLocation] = useState(true);
  const [cards, setCards] = useState(false);
  const [mpesa, setMpesa] = useState(true);
  const [airtel, setAirtel] = useState(false);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  const [points, setPoints] = useState('');
  const [notes, setNotes] = useState('');
  // Accounts made without a phone number (Google, guest) give it here, or on the payment step.
  const [contactPhone, setContactPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A guest has no points (the guest form says so), so no points panel for them.
  const guest = useAuth((s) => isGuest(s.session));
  useEffect(() => {
    if (account && !guest) fetchRewards().then(setRewards).catch(() => setRewards(null));
    else setRewards(null);
  }, [account, guest]);

  // The saved delivery location fills the form; the rider instructions start the note.
  useEffect(() => {
    if (!account) return;
    setLocation((current) => (current.address || current.building ? current : locationOf(account)));
    if (account.delivery_notes) setNotes((current) => current || account.delivery_notes!);
  }, [account]);

  useEffect(() => {
    acceptsCards().then(setCards);
    acceptsMpesa().then(setMpesa);
    acceptsAirtel().then(setAirtel);
  }, []);

  // Google sign-in comes back to /account, which sends the shopper here again. Nobody is forced to
  // sign in: the page offers Google, a guest checkout, or an existing account.
  useEffect(() => {
    if (ready && !session) {
      try { sessionStorage.setItem(RETURN_KEY, '/checkout'); } catch { /* they can come back from the cart */ }
    }
  }, [ready, session]);

  if (rows.length === 0) {
    return (
      <Notice title="Nothing to check out" body="Your cart is empty. Add from our shop.">
        <a href="/shop" className={`${primaryButton} mt-6`}>Go to the shop</a>
      </Notice>
    );
  }
  if (!ready) return null;
  if (!session) {
    return (
      <>
        <div className="site-gutter w-standard pt-6"><CheckoutSteps step={2} /></div>
        <CheckoutSignIn />
      </>
    );
  }
  if (!account) return <FinishAccountForm />;

  // A saved area from another branch doesn't count here.
  const zone = deliveryZones.find((z) => z.id === location.zoneId);
  const zoneId = zone ? zone.id : '';
  const savedLocation = locationOf(account);
  const locationChanged = (['zoneId', 'address', 'building', 'landmark'] as const).some((k) => location[k].trim() !== savedLocation[k].trim());
  const payWays = [...(mpesa ? ['M-Pesa'] : []), ...(airtel ? ['Airtel Money'] : []), ...(cards ? ['card'] : [])];
  const fee = fulfilment !== 'delivery' ? 0 : Number(deliveryZones.length > 0 ? zone?.fee ?? 0 : settings.deliveryFee);
  const saving = promo?.saving ?? 0;
  // The same limits the server enforces (fn_build_online_order): from the minimum, up to the
  // balance, and always leaving at least 1 shilling to pay by M-Pesa.
  const beforePoints = subtotal + fee - saving;
  const maxPoints = rewards && rewards.pointValue > 0
    ? Math.max(0, Math.min(rewards.points, Math.floor((beforePoints - 1) / rewards.pointValue)))
    : 0;
  const canUsePoints = Boolean(rewards) && rewards?.enabled !== false && maxPoints >= (rewards?.minRedeem ?? Infinity);
  const typedPoints = Number(points) > 0 ? Math.floor(Number(points)) : 0;
  const pointsUsed = usePoints && canUsePoints ? Math.min(Math.max(typedPoints, rewards!.minRedeem), maxPoints) : 0;
  const pointsValue = rewards ? pointsUsed * rewards.pointValue : 0;
  // M-Pesa only takes whole shillings, so the server rounds the total down the same way.
  const total = Math.floor(subtotal + fee - pointsValue - saving);
  const belowMinimum = subtotal < settings.minOrder;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const needsPhone = !account.phone;
    if (needsPhone && contactPhone.trim() && !isValidPhone(contactPhone)) return setError(MESSAGES.phone);
    if (needsPhone && fulfilment === 'delivery' && !contactPhone.trim()) return setError('Add a phone number so the rider can reach you.');
    setBusy(true);
    try {
      if (needsPhone && contactPhone.trim()) {
        await updateProfile(account.firstName, account.lastName, contactPhone, locationOf(account));
        useAuth.getState().refreshAccount().catch(() => undefined);
      }
      const address = formatLocation({ ...location, zoneName: null });
      // Only the lines shown here: the saved cart can still hold products this shop doesn't sell.
      const orderId = await placeOrder(rows.map((r) => r.line), fulfilment, address, notes, zoneId || null, pointsUsed, promo ? promoCode : null);
      if (fulfilment === 'delivery' && saveLocation && locationChanged) {
        // The order is placed; a failed save only means typing it again next time.
        await updateProfile(account.firstName, account.lastName, account.phone, { ...location, notes: savedLocation.notes }).catch(() => undefined);
        useAuth.getState().refreshAccount().catch(() => undefined);
      }
      // A guest's order: keep its link on this device straight away, paid or not.
      if (isGuest(useAuth.getState().session)) await fetchOrderToken(orderId).then((t) => { if (t) rememberToken(t); }).catch(() => undefined);
      clear();
      setPromo('');
      navigate(`/account/orders/${orderId}`);
    } catch (err) {
      setError(friendlyError(err, "We couldn't place your order. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${pageClass} w-standard`}>
      <CheckoutSteps step={2} />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="display-lg">Checkout</h1>
        <a href="/cart" className="flex items-center gap-1.5 py-2 font-medium text-muted hover:text-ink"><ArrowLeft size={17} aria-hidden /> Back to cart</a>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <div className="space-y-6">
          <section className={`${cardClass} p-5`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-medium">1. Your details</h2>
              <a href="/account/profile" className="text-sm font-medium underline">Change</a>
            </div>
            <p className="mt-2 font-medium">{account.name}</p>
            <p className="text-muted">{displayPhone(account.phone)}{account.email ? `   ${account.email}` : ''}</p>
            {!account.phone && (
              <label className="mt-3 block font-medium">
                {F.phone.label} <span className="font-normal text-muted">{fulfilment === 'delivery' ? '(for your rider)' : '(optional, asked again when you pay)'}</span>
                <input type="tel" inputMode="tel" autoComplete="tel" placeholder={F.phone.placeholder} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className={fieldClass} />
              </label>
            )}
          </section>

          <section className={`${cardClass} space-y-4 p-5`}>
            <h2 className="text-lg font-medium">2. Delivery or pickup</h2>
            {hasStorePicker(site) && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-shell px-3 py-2.5 text-sm">
                <Store size={16} className="shrink-0 text-ember" aria-hidden />
                <span className="min-w-0 flex-1">Prepared by <strong className="font-semibold">{business.name}</strong>{business.address ? `, ${business.address}` : ''}</span>
                <button type="button" onClick={() => usePanels.getState().open('store')} className="font-medium text-ember underline">Change store</button>
              </p>
            )}
            <fieldset>
              <legend className="sr-only">How would you like to receive it?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(['delivery', 'pickup'] as const).map((option) => {
                  const disabled = option === 'delivery' && !settings.deliveryEnabled;
                  return (
                    <label
                      key={option}
                      className={`flex min-h-16 items-center gap-3 rounded-xl border px-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ember ${
                        fulfilment === option ? 'border-ink bg-amber-50' : 'border-line'
                      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                    >
                      <input type="radio" name="fulfilment" className="size-4 accent-[var(--color-ink)]" disabled={disabled} checked={fulfilment === option} onChange={() => setFulfilment(option)} />
                      <span>
                        <span className="block font-semibold">{option === 'delivery' ? 'Delivery' : 'Pickup'}</span>
                        <span className="text-sm text-muted">
                          {option === 'pickup' ? 'Free, we message you when ready' : disabled ? 'Not available right now' : 'Brought to your door'}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {fulfilment === 'delivery' && (
              <>
                <DeliveryLocationFields value={location} onChange={setLocation} required showNotes={false} />
                {locationChanged && (
                  <label className="flex min-h-11 items-center gap-3">
                    <input type="checkbox" checked={saveLocation} onChange={(e) => setSaveLocation(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
                    <span>Save as my delivery location</span>
                  </label>
                )}
              </>
            )}
            <label className="block font-medium">
              {fulfilment === 'delivery' ? 'Delivery instructions' : 'Note for us'} <span className="font-normal text-muted">(optional)</span>
              <input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Call when you arrive at the gate" className={fieldClass} />
            </label>
          </section>

          <section className={`${cardClass} space-y-4 p-5`}>
            <h2 className="text-lg font-medium">3. Payment</h2>
            <div className="rounded-xl border border-ink bg-amber-50 p-4 text-sm">
              <p className="font-medium">{payWays.join(', ').replace(/, ([^,]*)$/, ' or $1') || 'Ask the shop how to pay'}</p>
              <p className="mt-0.5 text-muted">{payWays.length ? 'You pay on the next step.' : 'This shop isn\'t taking payments online right now.'} <a href="/payments" className="underline">How it works</a></p>
            </div>
            {rewards && rewards.enabled !== false && (
              <PointsPanel
                rewards={rewards}
                currency={business.currency}
                enabled={usePoints}
                canUse={canUsePoints}
                maxPoints={maxPoints}
                value={points}
                used={pointsUsed}
                usedValue={pointsValue}
                onToggle={(on) => {
                  setUsePoints(on);
                  if (on && !points) setPoints(String(maxPoints));
                }}
                onChange={setPoints}
              />
            )}
          </section>
        </div>

        <aside className={`${cardClass} space-y-4 p-5 lg:sticky lg:top-36`} aria-label="Order summary">
          <h2 className="text-xl font-medium">Order summary</h2>
          <ul className="max-h-64 space-y-3 overflow-y-auto">
            {rows.map(({ line, product }) => (
              <li key={`${product.id}:${line.packId ?? ''}`} className="flex items-center gap-3">
                <span className="relative size-12 shrink-0 overflow-hidden rounded-lg"><ProductImage product={product} width={120} /></span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium">{product.name}{packOf(product, line.packId) ? `, ${packText(packOf(product, line.packId)!)}` : ''}</span>
                  <span className="text-muted">{line.quantity} × {formatPrice(business.currency, linePrice(product, line))}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold">{formatPrice(business.currency, linePrice(product, line) * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <PromoField subtotal={subtotal} />
          <dl className="space-y-1.5 border-t border-line pt-4">
            <div className="flex justify-between gap-3"><dt className="text-muted">Products</dt><dd>{formatPrice(business.currency, subtotal)}</dd></div>
            {fulfilment === 'delivery' && <div className="flex justify-between gap-3"><dt className="text-muted">Delivery</dt><dd>{deliveryZones.length > 0 && !zone ? 'Choose area' : formatPrice(business.currency, fee)}</dd></div>}
            {saving > 0 && <div className="flex justify-between gap-3 text-emerald-800"><dt>Promo {promo?.code}</dt><dd>-{formatPrice(business.currency, saving)}</dd></div>}
            {pointsValue > 0 && <div className="flex justify-between gap-3 text-leaf"><dt>Points ({pointsUsed.toLocaleString('en-KE')})</dt><dd>-{formatPrice(business.currency, pointsValue)}</dd></div>}
            <div className="flex justify-between gap-3 pt-1 text-xl font-semibold"><dt>Total</dt><dd>{formatPrice(business.currency, total)}</dd></div>
          </dl>
          {belowMinimum && <p className="text-muted">The minimum order is {formatPrice(business.currency, settings.minOrder)}.</p>}
          {promoCode && !promo && promoError && <p className="text-sm text-red-800">The promo code won't be used: {promoError}</p>}
          {ordersClosed && <p className="text-sm text-red-800">Not taking online orders now. Please call.</p>}
          {noPayment && !ordersClosed && <p className="text-sm text-red-800">{noPaymentText(business)}</p>}
          {paused && !ordersClosed && <p className="text-sm text-amber-900">{pauseText(pause)}</p>}
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={busy || belowMinimum || ordersClosed || noPayment || paused} className="btn btn-accent min-h-12 w-full">
            <ShoppingBag size={18} aria-hidden />
            {busy ? 'Placing your order…' : `Place order   ${formatPrice(business.currency, total)}`}
          </button>
          <p className="flex gap-2 text-sm leading-relaxed text-muted">
            <Lock size={15} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              By placing an order you agree to our <a href="/terms" className="underline hover:text-ink">terms</a> and{' '}
              <a href="/returns" className="underline hover:text-ink">refund policy</a>. Unpaid orders are cancelled after 48 hours.
            </span>
          </p>
        </aside>
      </form>
    </div>
  );
}

/**
 * Lets a signed-in customer take reward points off this order. Only a request: the server checks
 * the balance, the minimum and the tier value again, and takes the points in the same transaction
 * that creates the order (they come back automatically if the order is cancelled or never paid).
 */
function PointsPanel({ rewards, currency, enabled, canUse, maxPoints, value, used, usedValue, onToggle, onChange }: {
  rewards: Rewards;
  currency: string;
  enabled: boolean;
  canUse: boolean;
  maxPoints: number;
  value: string;
  used: number;
  usedValue: number;
  onToggle: (on: boolean) => void;
  onChange: (value: string) => void;
}) {
  const perShilling = rewards.pointValue > 0 ? Math.round(1 / rewards.pointValue) : 0;
  const balance = rewards.points.toLocaleString('en-KE');
  const worth = formatPrice(currency, Math.floor(rewards.points * rewards.pointValue));

  if (!canUse) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-line bg-shell p-3.5 text-sm">
        <Gift size={18} className="mt-0.5 shrink-0 text-ember" aria-hidden />
        <p className="text-muted">
          You have <strong className="font-medium text-ink">{balance} points</strong>.{' '}
          {rewards.points < rewards.minRedeem
            ? `You can use them once you have ${rewards.minRedeem.toLocaleString('en-KE')}.`
            : 'Order too small for points. Add a little.'}
        </p>
      </div>
    );
  }

  const typed = Number(value);
  const outOfRange = enabled && value !== '' && (typed < rewards.minRedeem || typed > maxPoints);
  return (
    <div className={`rounded-lg border p-3.5 transition ${enabled ? 'border-ember bg-amber-50' : 'border-line bg-white'}`}>
      <label className="flex cursor-pointer items-center gap-3">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-ember)]" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Use my points</span>
          <span className="block text-xs text-muted">{balance} points, worth {worth}   {perShilling} points = {formatPrice(currency, 1)}</span>
        </span>
        <Gift size={18} className="shrink-0 text-ember" aria-hidden />
      </label>
      {enabled && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Points to use</span>
              <input
                type="number"
                inputMode="numeric"
                min={rewards.minRedeem}
                max={maxPoints}
                step={1}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={`${fieldClass} mt-0`}
              />
            </label>
            <button type="button" onClick={() => onChange(String(maxPoints))} className="btn btn-secondary btn-sm shrink-0">
              Use most
            </button>
          </div>
          <p className={`text-xs ${outOfRange ? 'text-red-800' : 'text-muted'}`}>
            {outOfRange
              ? `Choose ${rewards.minRedeem.toLocaleString('en-KE')} to ${maxPoints.toLocaleString('en-KE')} points. We'll use ${used.toLocaleString('en-KE')}.`
              : `${used.toLocaleString('en-KE')} points take ${formatPrice(currency, usedValue)} off.`}
          </p>
        </div>
      )}
    </div>
  );
}

/** Cart amount box: keeps the typed text (e.g. "0." while typing 0.6) and saves any value above 0, 1 decimal. */
function QtyBox({ value, max, onChange }: { value: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (roundQty(Number(text)) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        if (!/^\d*\.?\d?$/.test(raw)) return;
        setText(raw);
        const v = roundQty(Number(raw));
        if (v > 0) onChange(Math.min(v, max));
      }}
      onBlur={() => setText(String(value))}
      className="h-11 w-14 bg-transparent text-center text-base font-semibold"
    />
  );
}
