import { createAccountFromGuest } from './OrderStatus';
import { FormEvent, useEffect, useState } from 'react';
import { CalendarClock, Gift, LogOut, MessageSquare, Package, Pencil, UserRound } from 'lucide-react';
import { fetchMessages, fetchMyShops, friendlyError, locationOf, MyShop, supabase, updateProfile, isGuest } from '../api';
import { CUSTOMER_FIELDS as F, displayPhone, isValidPhone, MESSAGES } from '../customerProfile';
import DeliveryLocationFields from './DeliveryLocationFields';
import { useAuth, useCart, useStorefront } from '../store';
import { navigate } from '../router';
import { RETURN_KEY } from './CartPage';
import { dangerButton, ErrorText, fieldClass, Loading, pageClass, primaryButton, secondaryButton } from '../ui';
import { AuthForms, FinishAccountForm, NameFields } from './AuthForms';
import OrdersTab from './OrdersTab';
import SchedulesTab from './SchedulesTab';
import MessagesTab from './MessagesTab';
import RewardsTab from './RewardsTab';
import ContactPreferences from './ContactPreferences';

const TABS = [
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'schedules', label: 'Regular orders', icon: CalendarClock },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'rewards', label: 'Rewards', icon: Gift },
  { id: 'profile', label: 'Profile', icon: UserRound },
];

function ProfileTab() {
  const account = useAuth((s) => s.account)!;
  const { deliveryZones } = useStorefront();
  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState(account.firstName);
  const [lastName, setLastName] = useState(account.lastName);
  const [phone, setPhone] = useState(displayPhone(account.phone));
  const [location, setLocation] = useState(locationOf(account));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const startEdit = () => {
    setFirstName(account.firstName);
    setLastName(account.lastName);
    setPhone(displayPhone(account.phone));
    setLocation(locationOf(account));
    setError('');
    setSaved(false);
    setEditing(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);
    if (!firstName.trim()) return setError(MESSAGES.firstName);
    if (!isValidPhone(phone)) return setError(MESSAGES.phone);
    setBusy(true);
    try {
      await updateProfile(firstName, lastName, phone, location);
      await useAuth.getState().refreshAccount();
      setSaved(true);
      setEditing(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const current = locationOf(account);
  const zoneName = deliveryZones.find((z) => z.id === current.zoneId)?.name;
  const row = (label: string, text: string) => (
    <div className="py-2">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium">{text || <span className="font-normal text-muted">Not set</span>}</dd>
    </div>
  );

  return (
    <div className="max-w-xl">
      {editing ? (
        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Your details</h2>
            <NameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
            <label className="block font-medium">
              {F.phone.label}
              <input required type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
            </label>
            {account.email && <p className="text-muted">{F.email.label}: {account.email}</p>}
          </section>
          <section className="space-y-4 border-t border-line pt-6">
            <h2 className="text-xl font-semibold">Delivery location</h2>
            <DeliveryLocationFields value={location} onChange={setLocation} />
          </section>
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="submit" disabled={busy} className={`${primaryButton} w-full sm:w-auto`}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={`${secondaryButton} w-full sm:w-auto`}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <section>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Your details</h2>
              <button type="button" onClick={startEdit} className={secondaryButton}>
                <Pencil size={16} aria-hidden /> Edit
              </button>
            </div>
            <dl className="mt-2">
              {row(F.firstName.label, account.firstName)}
              {row('Last name', account.lastName)}
              {row(F.phone.label, displayPhone(account.phone))}
              {account.email && row(F.email.label, account.email)}
            </dl>
          </section>
          <section className="border-t border-line pt-6">
            <h2 className="text-xl font-semibold">Delivery location</h2>
            <dl className="mt-2">
              {deliveryZones.length > 0 && row(F.zone.label, zoneName ?? '')}
              {row(F.address.label, current.address)}
              {row(F.building.label, current.building)}
              {row(F.landmark.label, current.landmark)}
              {row(F.notes.label, current.notes)}
            </dl>
          </section>
          {saved && <p role="status" className="font-medium text-emerald-700">Saved.</p>}
        </div>
      )}
      <ContactPreferences />
      <MyShops />
      <div className="mt-8 flex justify-end border-t border-line pt-6">
        <button onClick={() => supabase.auth.signOut()} className={`${dangerButton} w-full sm:w-auto`}>
          <LogOut size={18} aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );
}

/**
 * Other shops this login is a customer at, each with its own orders and points. Links go to that
 * shop's own address, where the account opens on that shop's record. Hidden with only one shop.
 */
function MyShops() {
  const [shops, setShops] = useState<MyShop[]>([]);
  useEffect(() => { void fetchMyShops().then(setShops); }, []);
  const others = shops.filter((s) => !s.current && s.host);
  if (others.length === 0) return null;
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-xl font-semibold">Your other shops</h2>
      <p className="mt-1 text-sm text-muted">Same login. Each shop keeps its own points.</p>
      <ul className="mt-3 divide-y divide-line">
        {others.map((s) => (
          <li key={s.slug}>
            <a href={`https://${s.host}/account`} className="flex min-h-12 items-center gap-3 py-2">
              {s.logoUrl
                ? <img src={s.logoUrl} alt="" className="size-9 rounded-lg object-cover" />
                : <span className="grid size-9 place-items-center rounded-lg bg-sand font-semibold">{s.name.slice(0, 1)}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                {s.type && <span className="block text-sm text-muted">{s.type}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AccountPage({ route }: { route: string[] }) {
  const ready = useAuth((s) => s.ready);
  const session = useAuth((s) => s.session);
  const account = useAuth((s) => s.account);
  const [unread, setUnread] = useState(0);
  const tab = TABS.some((t) => t.id === route[0]) ? route[0] : 'orders';

  // A shopper who signed in from checkout (Google returns here) goes back to it.
  useEffect(() => {
    if (!account) return;
    try {
      const back = sessionStorage.getItem(RETURN_KEY);
      sessionStorage.removeItem(RETURN_KEY);
      if (back && (back !== '/checkout' || useCart.getState().lines.length > 0)) navigate(back, { replace: true });
    } catch { /* stay on the account page */ }
  }, [account]);

  useEffect(() => {
    if (!account) return;
    fetchMessages()
      .then((messages) => setUnread(messages.filter((m) => m.sender !== 'customer' && !m.read_at).length))
      .catch(() => setUnread(0));
  }, [account, tab]);

  if (!ready) return <Loading />;
  if (!session) return <AuthForms />;
  if (!account) return <FinishAccountForm />;
  const guest = isGuest(session);
  const guestCard = (
    <div className="card mt-6 space-y-3 p-5">
      <p className="font-medium">You're checked out as a guest, so you have no account.</p>
      <p className="text-muted">No order history, points or saved details. Keep each order's link to follow it.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void createAccountFromGuest()} className={secondaryButton}>Create an account</button>
        <button type="button" onClick={() => void supabase.auth.signOut({ scope: 'local' })} className={secondaryButton}>Sign in</button>
      </div>
    </div>
  );
  // A guest sees the orders from this browser and nothing that needs an account.
  if (guest && tab !== 'orders') return <div className={`${pageClass} w-standard`}>{guestCard}</div>;

  return (
    <div className={`${pageClass} w-standard`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted">My account</p>
          <h1 className="display-lg">Hello, {account.firstName}</h1>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hidden min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 lg:inline-flex">
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </div>
      {guest && guestCard}
      {/* Phones: a row of tabs. Wide screens: a menu on the left and the tab beside it. */}
      <div className="mt-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
      <nav aria-label="Account" className="pill-row -mx-[var(--gutter)] gap-2 border-b border-line px-[var(--gutter)] pb-3 lg:sticky lg:top-36 lg:mx-0 lg:block lg:space-y-1 lg:rounded-xl lg:border lg:bg-white lg:p-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`/account/${id}`}
            aria-current={tab === id ? 'page' : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg px-3.5 text-sm font-medium lg:w-full ${
              tab === id ? 'bg-sand text-ink' : 'text-muted hover:bg-shell hover:text-ink'
            }`}
          >
            <Icon size={18} aria-hidden className={tab === id ? 'text-ember' : ''} /> <span className="lg:flex-1">{label}</span>
            {id === 'messages' && unread > 0 && (
              <span className="grid size-5 place-items-center rounded-full bg-brand-deep text-xs font-semibold text-white">{unread}</span>
            )}
          </a>
        ))}
      </nav>
      <div className="mt-6 min-w-0 lg:mt-0">
        {tab === 'orders' && <OrdersTab orderId={route[1]} />}
        {tab === 'schedules' && <SchedulesTab />}
        {tab === 'messages' && <MessagesTab onRead={() => setUnread(0)} />}
        {tab === 'rewards' && <RewardsTab />}
        {tab === 'profile' && <ProfileTab />}
      </div>
      </div>
    </div>
  );
}
