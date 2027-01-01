import type { HeroSlide } from './heroSlides';
import type { AdCard } from './adCards';
import type { PublicBrand } from './engine/brand';
import { createClient } from '@supabase/supabase-js';
import { cleanName, joinName, nameParts } from './customerProfile';
import { fromSavedLines, type SavedCartLine } from './cartRules';

/**
 * What the website Worker says about the shop at this address (<meta name="shop">, worker/index.ts).
 * Missing on workers.dev, localhost and single-shop addresses: the build's own shop.
 */
export interface ShopInfo {
  slug: string;
  poweredBy: boolean;
  ordersOpen: boolean;
  platformName: string | null;
  platformUrl: string | null;
}

function readShopTag(): ShopInfo | null {
  try {
    const raw = document.querySelector('meta[name="shop"]')?.getAttribute('content');
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data.slug === 'string' && /^[a-z0-9-]{1,60}$/.test(data.slug) ? data : null;
  } catch {
    return null;
  }
}

export const SHOP_TAG: ShopInfo | null = typeof document === 'undefined' ? null : readShopTag();

/** The website's own shop: the one at this address. Other branches of the company can be picked in the store picker. */
export const WEBSITE_SLUG = SHOP_TAG?.slug || import.meta.env.VITE_WEBSITE_SLUG || '';

const STORE_KEY = 'kaykays-store';

/** The shop being browsed: the branch the customer picked on this device, or the website's own. */
export function storeSlug(): string {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved && /^[a-z0-9-]{1,60}$/.test(saved)) return saved;
  } catch { /* storage blocked: the website's own shop */ }
  return WEBSITE_SLUG;
}

export function rememberStore(slug: string) {
  try {
    if (slug === WEBSITE_SLUG) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, slug);
  } catch { /* it just won't be remembered */ }
}

/**
 * A branch link (<company address>/?store=<key>, what a branch's old address forwards to) picks
 * that branch on this device. The key is checked here and again when the shop loads
 * (loadStartingStore drops one that isn't a branch of this company). The param is then removed.
 */
export function takeStoreParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const key = url.searchParams.get('store');
    if (key === null) return;
    if (/^[a-z0-9-]{1,60}$/.test(key)) rememberStore(key);
    url.searchParams.delete('store');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch { /* the branch just isn't preselected */ }
}

const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'kaykays-customer-auth' },
});

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  description: string | null;
  image: string | null;
  inStock: boolean;
  /** How much customers can still buy: stock less other customers' 30-minute holds, shown up
   *  to 100 (20261218001). Missing on an older database: then there is no cap. */
  available?: number | null;
  /** The "was" price, only when higher than the price (20261114006). */
  wasPrice?: number | null;
  /** Website group ("Fresh Milk"): products with the same group show as one item with a button
   *  per option (20261231089). Missing or null: not grouped. */
  group?: string | null;
  /** The option's button label ("1 L"); the product name when empty. */
  option?: string | null;
  /** Packs it is also sold in (a tray of 30), each at its own price, with how many whole packs
   *  are left (20261231091). Missing on an older database: pieces only. */
  packs?: StorefrontPack[];
}

/** One pack of a product, as the storefront sends it. */
export interface StorefrontPack {
  id: string;
  name: string;
  /** Pieces in one pack. */
  size: number;
  price: number;
  /** Whole packs that can still be bought, shown up to 100. */
  available?: number | null;
  inStock?: boolean;
}

/** A branch customers can switch to (20261114006). */
export interface Store {
  slug: string;
  name: string;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
  openingHours: string | null;
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  coverImageUrl: string | null;
  publishedAt: string | null;
}

export interface ShopSeo {
  title?: string;
  description?: string;
  shareImage?: string;
  socialTitle?: string;
  socialDescription?: string;
  /** A note for whoever writes the text; never sent to search engines. */
  keywords?: string;
  /** Ask search engines not to list the shop at all. */
  hideFromSearch?: boolean;
  /** Yes to being listed in the platform's shop directory. */
  listInDirectory?: boolean;
  googleVerification?: string;
  bingVerification?: string;
  /** The shop's own title and description per public page, by path. */
  pages?: Record<string, { title?: string; description?: string }>;
}

export interface Storefront {
  business: {
    name: string;
    /** The website name of this shop (20261114006). */
    slug?: string;
    description: string | null;
    address: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    logoUrl: string | null;
    coverImageUrl: string | null;
    primaryColor: string | null;
    currency: string;
    paymentMethods: string[];
  };
  settings: {
    deliveryEnabled: boolean;
    deliveryFee: number;
    minOrder: number;
    assistantEnabled: boolean;
    /** Added in 20261110006, so older databases leave these out. */
    openingHours?: string | null;
    whatsapp?: string | null;
    /** The shop's own Google Maps link (20261231066). Without it, map links search by address. */
    mapUrl?: string | null;
  };
  /** Staff-written text for info pages, keyed by page id (about, terms…). Empty means use the default. */
  pages?: Partial<Record<string, string>>;
  /** The shop's brand profile (20261206001). Missing on older databases: the original look. */
  brand?: PublicBrand;
  /** The home page arrangement saved in the Homepage builder. Missing: the one for the brand (engine/layout.ts). */
  home?: unknown;
  /** The header menu chosen in the app (20261206002); missing = the menu for its industry. */
  navigation?: { header?: { label: string; href: string }[] };
  /** Search engine title, description and sharing picture for the home page (20261206002). */
  /** The shop's search engine settings (Website > Search engines; fn_valid_seo, 20261226001). */
  seo?: ShopSeo;
  /** Home banner slides from Online Store > Home banner (20261111002). Empty or missing: built-in slides. */
  heroSlides?: HeroSlide[];
  loyalty?: {
    /** False when the shop has switched points off (20261111004). Missing means on. */
    enabled?: boolean;
    pointsPerShilling: number;
    valueBronze: number;
    valueSilver: number;
    valueGold: number;
    minRedeem: number;
  };
  /** Approved reviews, newest first (20261110008). */
  reviews?: Review[];
  /** Promo codes staff chose to advertise on the website (20261110008). */
  promotions?: Promotion[];
  /** Advert cards from Online Store > Adverts (20261114006). Empty or missing: built-in cards. */
  adCards?: AdCard[];
  /** The shop's saved banner, card and footer look (20261231005); read it with siteLookFor. */
  look?: unknown;
  /** A number made from the business id: picks the starting look when none is saved. */
  lookSeed?: number;
  /** About the platform this shop runs on (20261204004). Missing on older databases. */
  site?: {
    ordersOpen: boolean;
    poweredBy: boolean;
    platformName: string | null;
    platformUrl: string | null;
    host: string | null;
    /** True on a preview link: the draft from the app, not yet live (20261206002). */
    preview?: boolean;
  };
  /** Branches with the website switched on, this one included (20261114006). */
  stores?: Store[];
  deliveryZones: DeliveryZone[];
  branches: { name: string; address: string | null }[];
  products: Product[];
  articles: Article[];
}

export interface Review {
  id: string;
  /** Null for a review of the shop as a whole. */
  productId: string | null;
  rating: number;
  title: string | null;
  body: string;
  name: string;
  verified: boolean;
  featured: boolean;
  reply: string | null;
  createdAt: string;
}

export interface Promotion {
  code: string;
  description: string | null;
  kind: 'percent' | 'amount';
  value: number;
  minOrder: number;
  endsAt: string | null;
}

export interface PromoCheck {
  code: string;
  description: string | null;
  kind: 'percent' | 'amount';
  value: number;
  saving: number;
}

export interface Account {
  id: string;
  /** "First Last", kept by the database from the two parts. */
  name: string;
  first_name?: string | null;
  last_name?: string | null;
  /** From first_name/last_name, or the name split (first word / rest) on an older database. */
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  delivery_address: string | null;
  delivery_building?: string | null;
  delivery_landmark?: string | null;
  delivery_notes: string | null;
  delivery_zone_id?: string | null;
}

/** The parts of a delivery location, as the profile and checkout forms edit them. */
export interface LocationDraft {
  zoneId: string;
  address: string;
  building: string;
  landmark: string;
  notes: string;
}

export const locationOf = (account: Account | null): LocationDraft => ({
  zoneId: account?.delivery_zone_id ?? '',
  address: account?.delivery_address ?? '',
  building: account?.delivery_building ?? '',
  landmark: account?.delivery_landmark ?? '',
  notes: account?.delivery_notes ?? '',
});

export interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  unit: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  /** Sold as a pack (20261231091): quantity counts packs. Size 1 = pieces. */
  pack_id?: string | null;
  pack_name?: string | null;
  pack_size?: number | null;
}

/** "Eggs, Tray (30)" for a pack line, else the product name; and the unit it is counted in. */
export const orderItemName = (i: OrderItem): string =>
  Number(i.pack_size || 1) !== 1 && i.pack_name ? `${i.product_name}, ${i.pack_name} (${Number(i.pack_size)})` : i.product_name;
export const orderItemUnit = (i: OrderItem): string => (Number(i.pack_size || 1) !== 1 && i.pack_name ? i.pack_name : i.unit);

export type OrderStatus =
  | 'pending_payment' | 'payment_failed' | 'paid' | 'preparing'
  | 'out_for_delivery' | 'ready_for_pickup' | 'completed' | 'cancelled';

export interface Order {
  id: string;
  order_number: string;
  status: OrderStatus;
  fulfilment: 'delivery' | 'pickup';
  delivery_address: string | null;
  subtotal: number;
  delivery_fee: number;
  discount: number;
  total: number;
  points_value?: number;
  promo_code?: string | null;
  promo_value?: number;
  mpesa_receipt: string | null;
  /** Added in 20261110009; older databases leave these out. */
  payment_method?: 'M-Pesa' | 'Card' | 'Airtel Money' | null;
  payment_reference?: string | null;
  created_at: string;
  online_order_items: OrderItem[];
}

export interface CartLine {
  productId: string;
  /** Pieces, or whole packs when packId is set. */
  quantity: number;
  /** The product's name when it was added: how the line finds its product at another branch. */
  name?: string;
  /** Sold as this pack (a tray of 30); none = single pieces (20261231093). */
  packId?: string | null;
  /** The pack's name, so the line finds the same pack at another branch. */
  packName?: string;
}

/** A regular order: one product with an amount for each day, Sunday first (20261130005). */
export interface RegularOrder {
  id: string;
  productId: string;
  productName: string;
  unit: string;
  price: number;
  dayQty: number[];
  status: 'requested' | 'active' | 'paused' | 'declined' | 'ended';
  fulfilment: 'delivery' | 'pickup';
  address: string | null;
  note: string | null;
  /** A change you asked for that the shop hasn't confirmed yet. */
  pendingDayQty: number[] | null;
  pendingFulfilment: 'delivery' | 'pickup' | null;
  pendingAddress: string | null;
  pendingNote: string | null;
  decisionNote: string | null;
}

export interface RegularDay {
  orderId: string;
  day: string;
  state: 'due' | 'changed' | 'skipped' | 'delivered' | 'paused';
  quantity: number;
  message: string | null;
}

export interface Message {
  id: string;
  sender: 'customer' | 'staff' | 'system';
  staff_name: string | null;
  body: string;
  order_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface FeedbackInput {
  name: string;
  contact: string;
  rating: number | null;
  comment: string;
  type: 'feedback' | 'suggestion' | 'complaint';
  productId: string | null;
}

export interface AssistantReply {
  reply: string;
  pendingProductId?: string | null;
  addToCart?: { productId: string; quantity: number; name: string; total: number } | null;
  link?: { label: string; href: string } | null;
  /** A product the assistant talked about, which the chat offers to open. */
  productId?: string | null;
}

/**
 * Server functions RAISE plain sentences meant for customers (code P0001).
 * Anything else, like a network or permissions error, stays generic.
 */
/**
 * Turns any error into one plain sentence a customer can act on. Database checks (P0001) already
 * speak to the customer; everything else is matched by code or message, and the fallback still
 * says what to try next instead of a bare "something went wrong".
 */
export function friendlyError(err: unknown, fallback = "That didn't work. Try again, or contact us."): string {
  const e = err as { code?: string; message?: string; status?: number; customerMessage?: string; name?: string };
  if (e?.customerMessage) return e.customerMessage;
  // Refused during a maintenance window (20261231026): "MAINTENANCE|<until>|<reason>".
  if ((e?.message ?? '').includes('MAINTENANCE|')) {
    return 'Online ordering is paused briefly. Your cart is kept.';
  }
  if (e?.code === 'P0001' && e.message) return e.message;
  const message = (e?.message ?? '').toLowerCase();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You seem offline. Check your connection.';
  }
  if (e?.name === 'TypeError' && message.includes('fetch')) {
    return "Couldn't reach our server. Check your connection.";
  }
  if (e?.code === '57014' || e?.status === 504 || message.includes('timed out') || message.includes('timeout')) {
    return 'Our server was slow. Wait a moment and retry.';
  }
  if (e?.code === '42501' || e?.status === 401 || message.includes('jwt')) {
    return 'Your sign-in expired. Sign in again and retry.';
  }
  if (e?.code === 'PGRST202' || e?.code === '42883') {
    return 'This part is being updated. Try again later.';
  }
  if (e?.status === 429 || message.includes('rate limit') || message.includes('too many')) {
    return 'Too many tries. Wait a few minutes.';
  }
  return fallback;
}

/** Clear messages for sign-in and sign-up problems, keyed by Supabase Auth error codes. */
export function authErrorMessage(err: unknown, action: 'signin' | 'signup' | 'reset' | 'password' | 'phone' | 'code'): string {
  const e = err as { code?: string; message?: string; status?: number };
  const code = e?.code ?? '';
  const message = (e?.message ?? '').toLowerCase();
  const has = (...words: string[]) => words.some((w) => code.includes(w) || message.includes(w));
  if (has('user_already_exists', 'email_exists', 'already registered', 'already been registered')) {
    return 'This email has an account. Sign in, or reset your password.';
  }
  if (has('email_not_confirmed', 'not confirmed')) {
    return 'Confirm your email first. Use the link we emailed.';
  }
  if (has('invalid_credentials', 'invalid login')) {
    return 'Wrong email or password. Check, or reset your password.';
  }
  if (has('email_address_invalid', 'invalid format', 'unable to validate email', 'email address') && !has('rate')) {
    return "That email doesn't look right, e.g. jane@gmail.com.";
  }
  if (has('weak_password', 'password should', 'password is')) {
    return 'Password too weak. Use 8+ characters, letters and numbers.';
  }
  if (has('same_password')) return 'Your new password must differ from the old one.';
  if (has('over_email_send_rate_limit', 'email rate limit')) {
    return 'Too many emails sent this hour. Please wait.';
  }
  if (has('over_sms_send_rate_limit', 'sms rate limit')) {
    return 'Too many codes sent to this number. Wait a few minutes.';
  }
  if (has('signup_disabled', 'signups not allowed')) {
    return 'New accounts are off. Please call or message us.';
  }
  if (has('otp_expired', 'token has expired', 'invalid otp')) {
    return action === 'code' ? 'Wrong or expired code. Request a new one.' : 'That link expired. Ask for a new one.';
  }
  if (has('email_provider_disabled')) return 'Email sign-in is off. Please contact us.';
  if (has('phone_provider_disabled', 'sms_send_failed')) return "Couldn't send a text. Use your email instead.";
  if (has('error sending', 'smtp')) {
    return "Couldn't send the email. Check the address, or retry.";
  }
  const general = friendlyError(err, '');
  if (general) return general;
  const fallback: Record<typeof action, string> = {
    signin: 'We couldn\'t sign you in. Please try again.',
    signup: 'We couldn\'t create your account. Please try again.',
    reset: "Couldn't send the reset link. Try again.",
    password: "Couldn't save your new password. Try again.",
    phone: "Couldn't send the code. Try again shortly.",
    code: 'That code didn\'t work. Please try again.',
  };
  return e?.message ? `${fallback[action]} (${e.message})` : fallback[action];
}

/** The signed-in person's id. "My" queries filter by it: staff logins can read every customer's rows. */
async function myUserId(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user.id ?? null;
}

async function rpc<T = void>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** A signed-in shopper's cart, kept on the server too, for the cart reminder email (20261231088). */
export async function saveMyCart(lines: CartLine[]): Promise<void> {
  await rpc('save_my_cart', { p_lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, ...(l.packId ? { packId: l.packId } : {}) })) });
}

/** The cart saved on the server (another device's) and when it last changed (ms), or null when none. */
export async function fetchMyCart(): Promise<{ lines: CartLine[]; updatedAt: number | null }> {
  const saved = await rpc<{ lines: SavedCartLine[] | null; updatedAt: string | null } | null>('my_cart');
  return {
    lines: fromSavedLines(saved?.lines ?? []),
    updatedAt: saved?.updatedAt ? Date.parse(saved.updatedAt) : null,
  };
}

/** Ask for one email when this sold-out product is back (20261231088). Signed-in shoppers only. */
export async function requestStockAlert(productId: string): Promise<void> {
  await rpc('request_stock_alert', { p_product_id: productId });
}

export async function cancelStockAlert(productId: string): Promise<void> {
  await rpc('cancel_stock_alert', { p_product_id: productId });
}

/** Saved items kept on the account (20261231089). Signed-in shoppers only; the server refuses
 *  products not on this shop's website and more than 100. */
export async function saveItem(productId: string): Promise<void> {
  await rpc('save_item', { p_product_id: productId });
}

export async function unsaveItem(productId: string): Promise<void> {
  await rpc('unsave_item', { p_product_id: productId });
}

/** Adds this device's list (newest first) to the account's, once; returns the account's whole list. */
export async function mergeSavedItems(productIds: string[]): Promise<string[]> {
  return (await rpc<string[] | null>('merge_saved_items', { p_product_ids: productIds })) ?? [];
}

export async function fetchSavedItems(): Promise<string[]> {
  return (await rpc<string[] | null>('my_saved_items')) ?? [];
}

/** Products this shopper is waiting on. */
export async function fetchMyStockAlerts(): Promise<string[]> {
  return (await rpc<string[] | null>('my_stock_alerts')) ?? [];
}

async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session?.access_token ?? SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error('Function failed'), { customerMessage: json.error, code: json.code });
  return json as T;
}

/**
 * Shopper logins belong to one company (Part C). Every call goes to the shop-auth function with the
 * shop's address; the answer is the same whether or not an email is registered. A session that comes
 * back is handed to Supabase so the rest of the site works as before.
 */
async function shopAuth(action: string, body: Record<string, unknown>): Promise<{ success: boolean; error?: string; session?: { access_token: string; refresh_token: string } }> {
  const res = await callFunction<{ success: boolean; error?: string; session?: { access_token: string; refresh_token: string } }>('shop-auth', { action, shop: storeSlug(), ...body });
  if (res.session) {
    const { error } = await supabase.auth.setSession(res.session);
    if (error) throw error;
  }
  return res;
}

/** Each returns a sentence to show when refused, or null when it worked. */
const problem = (r: { success: boolean; error?: string }): string | null => (r.success ? null : (r.error ?? 'Something went wrong. Please try again.'));

export const shopSignUp = async (f: { firstName: string; lastName: string; phone: string; email: string; password: string; offers: boolean }) =>
  problem(await shopAuth('signup', {
    first_name: cleanName(f.firstName), last_name: cleanName(f.lastName), name: joinName(f.firstName, f.lastName),
    phone: f.phone, email: f.email, password: f.password, offers: f.offers,
  }));
/**
 * Guest checkout: shop-auth makes a login that only this browser holds, plus an ordinary customer
 * record, so the order, payment and receipt work as for anyone. No account: nobody can sign in to it.
 */
export const startGuest = async (f: { firstName: string; lastName: string; phone: string; email: string; offers: boolean }): Promise<string | null> =>
  problem(await shopAuth('guest', {
    first_name: cleanName(f.firstName), last_name: cleanName(f.lastName), phone: f.phone.trim(), email: f.email.trim(), offers: f.offers,
  }));

/** Set by the server only (app_metadata), so it can be trusted to shape the pages. */
export const isGuest = (session: { user: { app_metadata?: Record<string, unknown> } } | null | undefined): boolean =>
  session?.user.app_metadata?.guest === true;

/** What anyone with an order's link, or its number and phone, may see (order_status_by_token). */
export interface PublicOrder {
  orderNumber: string;
  status: OrderStatus;
  fulfilment: 'delivery' | 'pickup';
  total: number;
  items: { name: string; quantity: number; unit: string | null; lineTotal: number }[];
  customerName: string;
  phoneMasked: string;
  guest: boolean;
  /** Only given back to someone who opened the order by its link. */
  token: string | null;
  createdAt: string;
}

export const fetchOrderByToken = (token: string) => rpc<PublicOrder | null>('order_status_by_token', { p_slug: storeSlug(), p_token: token });
export const findOrderByPhone = (number: string, phone: string) =>
  rpc<PublicOrder | null>('find_order_status', { p_slug: storeSlug(), p_number: number, p_phone: phone });
/** The status link of one of your own orders (null on a database without status links). */
export async function fetchOrderToken(orderId: string): Promise<string | null> {
  const { data } = await supabase.from('online_orders').select('tracking_token').eq('id', orderId).maybeSingle();
  return (data as { tracking_token?: string } | null)?.tracking_token ?? null;
}
export const claimGuestOrders = (tokens: string[]) => rpc<number>('claim_guest_orders', { p_slug: storeSlug(), p_tokens: tokens });

export const shopConfirm = async (email: string, code: string, password: string) => problem(await shopAuth('confirm', { email, code, password }));
export const shopSignIn = async (email: string, password: string) => problem(await shopAuth('signin', { email, password }));
export const shopSendReset = async (email: string) => problem(await shopAuth('reset_send', { email }));
export const shopReset = async (email: string, code: string, password: string) => problem(await shopAuth('reset', { email, code, password }));
/**
 * Confirming it's you (before a payment): signs in again, but only takes the new session when it is
 * the same person. Returns a sentence when refused.
 */
async function reauth(action: 'signin' | 'reauth_google', body: Record<string, unknown>, userId: string): Promise<string | null> {
  const res = await callFunction<{ success: boolean; error?: string; session?: { access_token: string; refresh_token: string } }>('shop-auth', { action, shop: storeSlug(), ...body });
  if (!res.success || !res.session) return res.error ?? 'Something went wrong. Please try again.';
  const sub = JSON.parse(atob(res.session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  if (sub !== userId) return "That's a different account. Use the one you're signed in with.";
  const { error } = await supabase.auth.setSession(res.session);
  if (error) throw error;
  return null;
}
export const confirmWithPassword = (email: string, password: string, userId: string) => reauth('signin', { email, password }, userId);
export const confirmWithGoogle = (credential: string, nonce: string, userId: string) => reauth('reauth_google', { credential, nonce, user_id: userId }, userId);

export const shopGoogle = async (credential: string, nonce: string) => problem(await shopAuth('google', { credential, nonce }));

/** Whether a sign-in provider is switched on in Supabase. Assumes yes if the check itself fails. */
export async function isProviderEnabled(provider: 'google' | 'apple'): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } });
    const settings = await res.json();
    return settings.external?.[provider] !== false;
  } catch {
    return true;
  }
}

// Preview links from the app (Website > Preview) carry ?preview=<secret>. The secret is kept
// for this tab only and taken out of the address bar, so it is not shared by copying the link.
// The database decides which shop the secret belongs to and refuses it on any other address.
const PREVIEW_KEY = 'website-preview';

function readPreviewSecret(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const fromLink = url.searchParams.get('preview');
    if (fromLink !== null) {
      url.searchParams.delete('preview');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      if (/^[0-9a-f]{48}$/.test(fromLink)) sessionStorage.setItem(PREVIEW_KEY, fromLink);
    }
    const saved = sessionStorage.getItem(PREVIEW_KEY);
    return saved && /^[0-9a-f]{48}$/.test(saved) ? saved : null;
  } catch {
    return null;
  }
}

let previewSecret = readPreviewSecret();

/** Back to the live website. */
export function leavePreview() {
  try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* nothing kept */ }
  previewSecret = null;
  window.location.reload();
}

/** True while showing a draft from a preview link (not counted as a visit). */
export const inPreview = () => previewSecret !== null;

/**
 * Counts one page opened (website_visit_daily, 20261208001): the kind of page and, on the first
 * page of a visit, the kind of place the visitor came from. Nothing about the visitor is sent.
 * Never throws: a lost count must not disturb the page.
 */
export function recordView(slug: string, page: string, source: string, landing: boolean): void {
  supabase.rpc('record_website_view', { p_slug: slug, p_page: page, p_source: source, p_landing: landing })
    .then(() => undefined, () => undefined);
}

/**
 * Same count, plus the page in the visitor's history: only for a visitor who accepted statistics
 * cookies (20261217002). Sends the two random cookie ids and the page address without its query.
 */
export function recordVisit(slug: string, page: string, source: string, landing: boolean,
  ids: { visitor: string; visit: string }, path: string): void {
  supabase.rpc('record_website_visit', {
    p_slug: slug, p_page: page, p_source: source, p_landing: landing,
    p_visitor: ids.visitor, p_session: ids.visit, p_path: path.split(/[?#]/)[0].slice(0, 200), p_consent: true,
  }).then(
    // A database without the history yet: still count the page in the totals.
    ({ error }) => { if (error) recordView(slug, page, source, landing); },
    () => undefined,
  );
}

/**
 * The shop's data the website Worker put in the page (render.ts renderRoute), so the first screen
 * draws without waiting for a request. Only for the shop at this address, never on a preview link
 * (that shows the draft) or for another branch picked on this device. Read once; the app still
 * fetches the live data straight after, so prices are never more than a moment old.
 */
export function takeEmbeddedStorefront(): Storefront | null {
  if (typeof document === 'undefined' || previewSecret || storeSlug() !== WEBSITE_SLUG) return null;
  const tag = document.getElementById('storefront-data');
  if (!tag) return null;
  tag.remove();
  try {
    const data = JSON.parse(tag.textContent || 'null') as Storefront | null;
    return data && typeof data === 'object' && data.business && Array.isArray(data.products) ? data : null;
  } catch {
    return null;
  }
}

/** Returns null when the slug isn't published. On a preview link, the draft of this shop. */
export async function fetchStorefront(slug = storeSlug()): Promise<Storefront | null> {
  // Dev server only: a made-up shop, for working on the website without a published one.
  if (import.meta.env.DEV && import.meta.env.VITE_DEMO_SHOP === '1') {
    return (await import('./dev/demoStorefront')).demoStorefront();
  }
  if (previewSecret && slug === WEBSITE_SLUG) {
    const draft = await rpc<Storefront | null>('get_preview_storefront', { p_slug: slug, p_secret: previewSecret });
    if (draft) return draft;
    // Expired or for another shop: the live website, without the preview bar.
    try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* nothing kept */ }
    previewSecret = null;
  }
  return rpc<Storefront | null>('get_public_storefront', { p_slug: slug });
}

/** What is left of these products right now (up to 50), for the cart. {} on an older database. */
export async function fetchAvailability(ids: string[]): Promise<Record<string, { available: number; inStock: boolean }>> {
  if (!ids.length) return {};
  try {
    return await rpc<Record<string, { available: number; inStock: boolean }>>('get_product_availability', {
      p_slug: storeSlug(), p_ids: ids.slice(0, 50),
    });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'PGRST202' || code === '42883') return {};
    throw err;
  }
}

/**
 * Moves the signed-in customer's account to this branch, so orders, points and messages go there.
 * Does nothing for a visitor, or on a database without branches on the website yet.
 */
export async function switchMyStore(slug: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  try {
    await rpc<string | null>('switch_my_store', { p_slug: slug });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'PGRST202' || code === '42883') return;
    throw err;
  }
}

/** Is the signed-in login a customer at this shop? (20261225001) */
export type ShopAccess =
  | { state: 'signed_out' | 'none' | 'here' | 'branch' | 'joined' }
  | { state: 'other'; homeShop: string | null };

/** Null on a database without the check: then the account is used as before. */
export async function fetchShopAccess(slug: string): Promise<ShopAccess | null> {
  try {
    return await rpc<ShopAccess>('my_shop_access', { p_slug: slug });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'PGRST202' || code === '42883') return null;
    throw err;
  }
}

/** The shops this login is a customer at, for "Your shops". Empty on an older database. */
export interface MyShop { name: string; logoUrl: string | null; type: string | null; slug: string; host: string | null; current: boolean }
export async function fetchMyShops(): Promise<MyShop[]> {
  try {
    return (await rpc<MyShop[]>('my_shops', {})) ?? [];
  } catch {
    return [];
  }
}

export const submitFeedback = (input: FeedbackInput) =>
  rpc('submit_website_feedback', {
    p_slug: storeSlug(),
    p_name: input.name,
    p_contact: input.contact,
    p_rating: input.rating,
    p_comment: input.comment,
    p_type: input.type,
    p_product_id: input.productId,
  });

/** `history` is the chat so far, so the assistant can follow the conversation. */
export const askAssistant = (message: string, pendingProductId: string | null, history: { from: string; text: string }[] = []) =>
  callFunction<AssistantReply>('customer-assistant', { slug: storeSlug(), message, pendingProductId, history: history.slice(-8) });

export interface DeliveryZone {
  id: string;
  name: string;
  fee: number;
}

export interface Rewards {
  points: number;
  tier: string;
  wallet: number;
  debt: number;
  pointValue: number;
  minRedeem: number;
  /** False when the shop has switched points off. Missing means on. */
  enabled?: boolean;
  /** Points at each branch of the company, and all together (20261231001; missing on an older database). */
  branches?: { name: string; slug: string | null; points: number; current: boolean }[];
  totalPoints?: number;
}

export const fetchRewards = () => rpc<Rewards | null>('get_my_rewards', {});

/** The signed-in customer's referral code and how it's doing. Friends appear by first name only. */
export interface MyReferral {
  linked: boolean;
  running: boolean;
  code?: string | null;
  codeStatus?: 'active' | 'suspended' | 'revoked' | null;
  campaign?: { name: string; endsAt: string | null; youGet: string; friendGets: string; minPurchase: number } | null;
  invited?: number;
  successful?: number;
  pending?: number;
  rewardsEarned?: number;
  rewardsAvailable?: { kind: string; what: string; code: string | null; expiresAt: string | null }[];
  rewardsUsed?: number;
  walletEarned?: number;
  pointsEarned?: number;
  friends?: { name: string; status: string; at: string }[];
}
/** Null on a database without the referral programme (20261126002). */
export async function fetchMyReferral(): Promise<MyReferral | null> {
  try {
    return await rpc<MyReferral>('my_referral', { p_slug: storeSlug() });
  } catch {
    return null;
  }
}
/** Points pay off what the customer owes (never cash or wallet money). */
export const redeemPoints = (points: number) =>
  rpc<{ value: number; pointsUsed: number; points: number }>('redeem_my_points', { p_points: points });

export async function fetchAccount(): Promise<Account | null> {
  const uid = await myUserId();
  if (!uid) return null;
  const run = (columns: string) => supabase.from('customer_accounts').select(columns).eq('id', uid).maybeSingle();
  const full = 'id, name, first_name, last_name, phone, email, delivery_address, delivery_building, delivery_landmark, delivery_notes, delivery_zone_id';
  let result = await run(full);
  // Before 20261231018 there are no first_name/last_name columns; before 20261128001 no building/landmark.
  if (result.error?.code === '42703') result = await run(full.replace('first_name, last_name, ', ''));
  if (result.error?.code === '42703') result = await run('id, name, phone, email, delivery_address, delivery_notes, delivery_zone_id');
  if (result.error) throw result.error;
  const row = result.data as unknown as Omit<Account, 'firstName' | 'lastName'> | null;
  return row ? { ...row, ...nameParts(row) } : null;
}

/** Calls an RPC with the name parts; an older database without those arguments gets the call without them. */
async function rpcWithNameParts<T>(fn: string, args: Record<string, unknown>, firstName: string, lastName: string): Promise<T> {
  try {
    return await rpc<T>(fn, { ...args, p_first_name: cleanName(firstName), p_last_name: cleanName(lastName) || null });
  } catch (err) {
    if ((err as { code?: string }).code !== 'PGRST202') throw err;
    return rpc<T>(fn, args);
  }
}

export const createAccount = (firstName: string, lastName: string, phone: string) =>
  rpcWithNameParts<string>('create_customer_account', { p_slug: storeSlug(), p_name: joinName(firstName, lastName), p_phone: phone }, firstName, lastName);

/** The customer agreed (or not) to offers; order updates stay on. Same switch as the app's. */
export async function saveOffersChoice(promotions: boolean) {
  const { error } = await supabase.rpc('update_my_contact_preferences', { p_service: true, p_promotions: promotions });
  if (error) throw error;
}

/** Saves the name, phone and whole delivery location, on the account and on the shop's customer record. */
export async function updateProfile(firstName: string, lastName: string, phone: string, loc: LocationDraft) {
  const name = joinName(firstName, lastName);
  try {
    await rpcWithNameParts('update_my_profile', {
      p_name: name, p_phone: phone, p_address: loc.address, p_building: loc.building,
      p_landmark: loc.landmark, p_notes: loc.notes, p_zone_id: loc.zoneId || null,
    }, firstName, lastName);
  } catch (err) {
    if ((err as { code?: string }).code !== 'PGRST202') throw err;
    // An older database: the address in one line.
    await rpcWithNameParts('update_my_account', {
      p_name: name, p_phone: phone,
      p_address: [loc.building, loc.address, loc.landmark].map((p) => p.trim()).filter(Boolean).join(', '),
      p_notes: loc.notes,
    }, firstName, lastName);
  }
}

export interface ShopPause {
  mode: 'open' | 'read_only' | 'closed';
  until?: string;
  upcoming?: { starts_at: string; ends_at: string } | null;
}

/** Is online ordering paused for maintenance? Null when it can't be told (ordering then decides by itself). */
export async function fetchShopPause(): Promise<ShopPause | null> {
  try {
    return await rpc<ShopPause>('shop_maintenance_state', { p_slug: storeSlug() });
  } catch {
    return null;
  }
}

/** The promo code is only sent when there is one, so ordering still works on a database without promo codes. */
export async function placeOrder(items: CartLine[], fulfilment: string, address: string, notes: string, zoneId: string | null, points: number, promoCode: string | null = null) {
  // The order goes to the account's branch, so it must be the branch being shopped (another tab
  // or device may have switched it). place_online_order_at switches and orders in one go.
  const args = {
    p_items: items, p_fulfilment: fulfilment, p_address: address, p_notes: notes, p_zone_id: zoneId, p_points: points,
    ...(promoCode ? { p_promo_code: promoCode } : {}),
  };
  try {
    return await rpc<string>('place_online_order_at', { p_slug: storeSlug(), ...args });
  } catch (err) {
    if ((err as { code?: string }).code !== 'PGRST202') throw err;
  }
  // An older database: switch, then order.
  await switchMyStore(storeSlug());
  return rpc<string>('place_online_order', args);
}

/** A wrong code comes back as { error } (not a database error), so wrong guesses can be counted. */
export async function checkPromoCode(code: string, subtotal: number): Promise<PromoCheck> {
  const result = await rpc<PromoCheck & { error?: string }>('check_promo_code', { p_slug: storeSlug(), p_code: code, p_subtotal: subtotal });
  if (result?.error) throw Object.assign(new Error(result.error), { customerMessage: result.error });
  return result;
}

// Reviews and regular orders name this branch's products, so the account moves to it first.
export async function submitReview(productId: string | null, rating: number, title: string, body: string) {
  await switchMyStore(storeSlug());
  return rpc<string>('submit_my_review', { p_product_id: productId, p_rating: rating, p_title: title, p_body: body });
}

export interface MyReview {
  id: string;
  product_id: string | null;
  rating: number;
  title: string | null;
  body: string;
  status: 'pending' | 'approved' | 'hidden';
}

/** The signed-in customer's own reviews. Empty on a database without reviews. */
export async function fetchMyReviews(): Promise<MyReview[]> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return [];
  const { data, error } = await supabase
    .from('website_reviews')
    .select('id, product_id, rating, title, body, status')
    .eq('account_id', session.user.id);
  if (error) return [];
  return (data ?? []) as MyReview[];
}

export const cancelOrder = (orderId: string) => rpc('cancel_my_order', { p_order_id: orderId });

const BASE_ORDER_COLUMNS =
  'id, order_number, status, fulfilment, delivery_address, subtotal, delivery_fee, discount, total, mpesa_receipt, created_at, online_order_items(*)';
const PROMO_ORDER_COLUMNS = `${BASE_ORDER_COLUMNS}, points_value, promo_code, promo_value`;
const ORDER_COLUMNS = `${PROMO_ORDER_COLUMNS}, payment_method, payment_reference`;

/** Asks for the newest columns, and falls back while the database doesn't have them yet (error 42703). */
async function selectOrders<T>(run: (columns: string) => PromiseLike<{ data: T; error: { code?: string } | null }>): Promise<T> {
  let result = await run(ORDER_COLUMNS);
  if (result.error?.code === '42703') result = await run(PROMO_ORDER_COLUMNS);
  if (result.error?.code === '42703') result = await run(BASE_ORDER_COLUMNS);
  if (result.error) throw result.error;
  return result.data;
}

export async function fetchOrders(): Promise<Order[]> {
  const uid = await myUserId();
  if (!uid) return [];
  const data = await selectOrders((columns) =>
    supabase.from('online_orders').select(columns).eq('account_id', uid).order('created_at', { ascending: false }).limit(50));
  return (data ?? []) as unknown as Order[];
}

export async function fetchOrder(id: string): Promise<Order | null> {
  const uid = await myUserId();
  if (!uid) return null;
  const data = await selectOrders((columns) => supabase.from('online_orders').select(columns).eq('id', id).eq('account_id', uid).maybeSingle());
  return data as unknown as Order | null;
}

export type PhoneMethod = 'mpesa' | 'airtel';

/** Sends a payment prompt to the phone: M-Pesa (STK push) or Airtel Money. `payLink`: it can be replaced by a payment page. */
/** `ported`: the customer said the number moved network; the server re-checks the prefix otherwise. */
export const startPayment = (orderId: string, phone: string, method: PhoneMethod = 'mpesa', ported = false) =>
  callFunction<{ success: boolean; payLink?: boolean }>('customer-checkout', { action: 'pay', orderId, phone, method, ported });

export const checkPayment = (orderId: string) =>
  callFunction<{ status: OrderStatus }>('customer-checkout', { action: 'check', orderId });

/**
 * Starts a Paystack checkout page. Send the customer to authorizationUrl; Paystack sends them back to
 * returnUrl. `allowPhone` (after a prompt that didn't arrive): the page also takes M-Pesa and Airtel.
 */
export const startCardPayment = (orderId: string, returnUrl: string, allowPhone = false) =>
  callFunction<{ authorizationUrl: string; reference: string }>('card-payments', { action: 'order_start', orderId, returnUrl, allowPhone });

export const checkCardPayment = (orderId: string, reference?: string) =>
  callFunction<{ status: OrderStatus }>('card-payments', { action: 'order_check', orderId, reference });

/** Whether the shop takes cards online. False on a database without card payments yet. */
export async function acceptsCards(): Promise<boolean> {
  try {
    return (await rpc<boolean>('website_accepts_cards', { p_slug: storeSlug() })) === true;
  } catch {
    return false;
  }
}

/** Whether the shop can send M-Pesa prompts. True when we can't tell: the server still refuses if it can't. */
export async function acceptsMpesa(): Promise<boolean> {
  try {
    return (await rpc<boolean>('website_accepts_mpesa', { p_slug: storeSlug() })) !== false;
  } catch {
    return true;
  }
}

/**
 * Whether the shop takes any payment online (M-Pesa, Airtel Money or card). Without one the server
 * refuses website orders (20261231104). Before that change is on the server, the three checks.
 */
export async function paysOnline(): Promise<boolean> {
  try {
    return (await rpc<boolean>('website_pays_online', { p_slug: storeSlug() })) === true;
  } catch {
    const ways = await Promise.all([acceptsMpesa(), acceptsAirtel(), acceptsCards()]);
    return ways.some(Boolean);
  }
}

/** Whether the shop takes Airtel Money online. False on a database without Airtel yet. */
export async function acceptsAirtel(): Promise<boolean> {
  try {
    return (await rpc<boolean>('website_accepts_airtel', { p_slug: storeSlug() })) === true;
  } catch {
    return false;
  }
}

export async function fetchRegularOrders(): Promise<{ today: string; orders: RegularOrder[]; days: RegularDay[] }> {
  await switchMyStore(storeSlug());
  const data = await rpc<any>('get_my_regular_orders', {});
  const week = (v: unknown) => (Array.isArray(v) ? v.map((n) => Number(n) || 0) : [0, 0, 0, 0, 0, 0, 0]);
  return {
    today: data?.today ?? '',
    orders: (data?.orders ?? []).map((o: any) => ({ ...o, price: Number(o.price) || 0, dayQty: week(o.dayQty), pendingDayQty: o.pendingDayQty ? week(o.pendingDayQty) : null })),
    days: (data?.days ?? []).map((d: any) => ({ ...d, quantity: Number(d.quantity) || 0 })),
  };
}

/** Asks for a new regular order or a change to one. The shop confirms it; all zeros asks to stop. */
export const requestRegularOrder = (r: {
  id: string | null; productId: string | null; dayQty: number[]; fulfilment: 'delivery' | 'pickup'; address: string; note: string;
}) =>
  switchMyStore(storeSlug()).then(() => rpc<string>('request_regular_order', {
    p_id: r.id,
    p_product_id: r.productId,
    p_day_qty: r.dayQty,
    p_fulfilment: r.fulfilment,
    p_address: r.address,
    p_note: r.note,
  }));

/** Takes back a change not yet confirmed, or a request not yet approved. */
export const withdrawRegularOrderRequest = (id: string) => rpc('withdraw_my_regular_order_request', { p_id: id });

export async function fetchMessages(): Promise<Message[]> {
  const uid = await myUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('customer_messages')
    .select('id, sender, staff_name, body, order_id, read_at, created_at')
    .eq('account_id', uid)
    .order('created_at')
    .limit(200);
  if (error) throw error;
  return (data ?? []) as Message[];
}

export const sendMessage = (body: string) => rpc('send_customer_message', { p_body: body });
export const markMessagesRead = () => rpc('mark_my_messages_read');

export interface ProductIdea {
  id: string;
  kind: 'upcoming' | 'suggestion';
  title: string;
  description: string | null;
  imageUrl: string | null;
  staffNote: string | null;
  status: 'pending' | 'open' | 'planned' | 'available';
  productId: string | null;
  suggestedBy: string | null;
  /** Every vote, for and against: the only count shoppers see. */
  votes: number;
  voted: boolean;
  /** This shopper's vote: 1 for, -1 against, 0 none (older servers leave it out). */
  myVote?: number;
  mine: boolean;
  createdAt: string;
}

/** Ideas for /ideas. Null when the database doesn't have product ideas yet. */
export async function fetchProductIdeas(): Promise<ProductIdea[] | null> {
  try {
    return (await rpc<ProductIdea[]>('get_product_ideas', { p_slug: storeSlug() })) ?? [];
  } catch (err) {
    if ((err as { code?: string }).code === 'PGRST202') return null;
    throw err;
  }
}

export const suggestProductIdea = (title: string, description: string) =>
  rpc<string>('suggest_product_idea', { p_title: title, p_description: description });

/** 1 for, -1 against, 0 takes the vote back. */
export const voteProductIdea = (ideaId: string, value: -1 | 0 | 1) =>
  rpc<{ votes: number; voted: boolean; myVote: number }>('vote_product_idea_value', { p_idea_id: ideaId, p_value: value });
