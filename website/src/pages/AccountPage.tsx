import { FormEvent, useEffect, useState } from 'react';
import { CalendarClock, Gift, LogOut, MessageSquare, Package, UserRound } from 'lucide-react';
import { fetchMessages, fetchMyShops, friendlyError, locationOf, MyShop, supabase, updateProfile } from '../api';
import { CUSTOMER_FIELDS as F, displayPhone, isValidPhone, MESSAGES, NAME_MAX } from '../customerProfile';
import DeliveryLocationFields from './DeliveryLocationFields';
import { useAuth, useCart } from '../store';
import { navigate } from '../router';
import { RETURN_KEY } from './CartPage';
import { ErrorText, fieldClass, Loading, pageClass, primaryButton, secondaryButton } from '../ui';
import { AuthForms, FinishAccountForm, JoinShopForm } from './AuthForms';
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
  const [name, setName] = useState(account.name);
  const [phone, setPhone] = useState(displayPhone(account.phone));
  const [location, setLocation] = useState(locationOf(account));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);
    if (!name.trim()) return setError(MESSAGES.name);
    if (!isValidPhone(phone)) return setError(MESSAGES.phone);
    setBusy(true);
    try {
      await updateProfile(name, phone, location);
      await useAuth.getState().refreshAccount();
      setSaved(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Your details</h2>
          <label className="block font-medium">
            {F.name.label}
            <input required maxLength={NAME_MAX} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
          </label>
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
        {saved && <p role="status" className="font-medium text-emerald-700">Saved.</p>}
        <button type="submit" disabled={busy} className={`${primaryButton} w-full sm:w-auto`}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </form>
      <ContactPreferences />
      <MyShops />
      <button onClick={() => supabase.auth.signOut()} className={`${secondaryButton} mt-8 w-full sm:w-auto`}>
        <LogOut size={18} aria-hidden /> Sign out
      </button>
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
      <p className="mt-1 text-sm text-muted">Same login. Each shop keeps its own orders, points and balance.</p>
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
  const otherShop = useAuth((s) => s.otherShop);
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
  if (!account) return otherShop ? <JoinShopForm /> : <FinishAccountForm />;

  return (
    <div className={`${pageClass} w-standard`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted">My account</p>
          <h1 className="display-lg">Hello, {account.name.split(' ')[0]}</h1>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="hidden min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted hover:bg-sand hover:text-ink lg:inline-flex">
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </div>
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
