import { toUserMessage } from "../utils/userError";
import { linePieces, type Pack } from "../../supabase/functions/shared/packs";
import { saleLinePayload } from "../services/salePayload";
import { newUuid } from "../utils/idUtils";
import { create } from "zustand";
import { CartItem, Customer, Product, Transaction, PaymentMethod, DeliveryMode } from "../types";
import type { MoneyMethod } from "../services/salesDocs";
import { useAuthStore } from "./authStore";
import { useInventoryStore } from "./inventoryStore";
import { useTransactionStore } from "./transactionStore";
import { useCustomerStore } from "./customerStore";
import { useNotificationStore } from "./notificationStore";
import { onBranchChange, useBusinessStore } from "./businessStore";
import { checkPermissionGate } from "../utils/permissions";
import { SupabaseService } from "../services/supabaseService";
import { getSupabase } from "../services/supabaseClient";
import { NotificationService } from "../services/notifications/notificationService";
import { kraService } from "../services/kra/kraService";

/** How a payment method reads in a message: "M-Pesa", "bank transfer", "Cash". */
function paymentMethodName(method: string): string {
  const names: Record<string, string> = { Credit_Debt: "credit", Bank: "bank transfer" };
  return names[method] || method.replace(/_/g, " ");
}
import { salesOutbox, isNetworkError } from "../services/offline/salesOutbox";
import { formatCurrency } from '../utils/helpers';
import { moneyNumber, roundQty, roundMoney } from '../utils/money';
import { needsPaymentCode, paymentCodeProblem, tidyPaymentCode } from '../utils/paymentProof';
import { readPayLock, writePayLock, type PayLock } from '../utils/payLock';
import { cartForSale, cartVat, vatLines } from '../services/kra/vat';
import { sellLimit, isSoldAtTill } from '../utils/sellable';

/**
 * A cart put aside so the till can serve the next customer. It is not a sale: no money,
 * stock or books move until it is resumed and paid like any other cart. Kept on this
 * device per branch, so a reload or crash doesn't lose it.
 */

/** The loose pieces line's quantity for a product (0 when there is none); pack lines don't count. */
export const piecesLineQty = (cart: CartItem[], productId: string): number =>
  cart.find((i) => i.product.id === productId && !i.pack)?.quantity ?? 0;

/** One cart line is one product in one pack (no pack = pieces). */
function sameLine(item: CartItem, productId: string, packId?: string | null): boolean {
  return item.product.id === productId && (item.pack?.id ?? null) === (packId ?? null);
}

/** How many more of this line fit: what the shelf holds, less every other line of the product, in
 *  whole packs for a pack line (20261231090). */
function lineLimit(cart: CartItem[], product: Product, pack: Pack | null, line?: CartItem): number {
  const others = cart.filter((i) => i.product.id === product.id && i !== line).reduce((n, i) => n + linePieces(i.quantity, i.pack?.size), 0);
  const own = line ? linePieces(line.quantity, line.pack?.size) : 0;
  const left = sellLimit(product) - others - own;
  return pack ? Math.floor(left / pack.size) : left;
}

export interface CarriedMoney {
  creditNoteId: string;
  amount: number;
  /** Receipt of the sale that was taken back. */
  receipt: string;
  method: MoneyMethod;
}

/** What is left to pay (or to give back) on a cart when money is carried in. */
export function dueOnCart(total: number, carry: CarriedMoney | null): { due: number; back: number } {
  const left = roundMoney(total - (carry?.amount ?? 0));
  return { due: Math.max(0, left), back: Math.max(0, -left) };
}

export interface HeldSale {
  id: string;
  heldAt: string;
  /** Short name the cashier sees: the customer, or "Sale 2". */
  label: string;
  cart: CartItem[];
  customer: Customer | null;
  quote: { id: string; number: string } | null;
  carry?: CarriedMoney | null;
  /** Screen-only extras (note, cart discount, delivery) the till restores on resume. */
  extras?: Record<string, unknown>;
}

/**
 * The sale being charged right now. A retry of the SAME cart (after a dropped connection or a lost
 * reply) reuses its reference, and the database returns the sale it already saved instead of
 * recording a second one (record_till_sale / process_customer_transaction are idempotent by
 * reference). A changed cart is a new sale with a new reference. Cleared once the sale is kept.
 */
let attempt: { key: string; referenceId: string; id: string } | null = null;
const forgetAttempt = () => { attempt = null; };

const heldKey = (branchId: string) => `isms:held-sales:${branchId || "none"}`;
function readHeld(branchId: string): HeldSale[] {
  try {
    const raw = localStorage.getItem(heldKey(branchId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function writeHeld(branchId: string, list: HeldSale[]) {
  try {
    localStorage.setItem(heldKey(branchId), JSON.stringify(list));
  } catch {
    /* storage full or blocked: the held list still lives in memory for this session */
  }
}

interface CartState {
  cart: CartItem[];
  /** Set while a customer is paying: the cart, customer and payment can't change (utils/payLock.ts). */
  payLock: PayLock | null;
  /** The till's screen fields saved with the lock, to put back after a reload. */
  payLockExtras: Record<string, unknown> | null;
  /** Starts, updates (null = releases) the lock, kept on this device for the branch. */
  setPayLock: (lock: PayLock | null, extras?: Record<string, unknown>, branchId?: string) => void;
  /** Shows a branch's own till: its locked sale if it has one, else an empty cart. */
  restoreForBranch: (branchId: string) => void;
  /** Carts on hold at this branch, oldest first. */
  held: HeldSale[];
  /** Puts the current cart on hold and empties the till. Returns the held entry, or null if the cart is empty. */
  holdSale: (extras?: Record<string, unknown>) => HeldSale | null;
  /**
   * Brings a held cart back. Whatever is in the till now is held first, so nothing is lost.
   * Prices and stock are refreshed from the shelf; items no longer sold are dropped.
   * Returns the held entry's extras and how many lines changed, or null if not found.
   */
  resumeHeld: (id: string, extrasNow?: Record<string, unknown>) => { extras?: Record<string, unknown>; changed: number } | null;
  /** Throws a held cart away (nothing was sold, so nothing to undo). */
  dropHeld: (id: string) => void;
  selectedCustomer: Customer | null;
  /** Adds one piece, or one pack when `pack` is given (each pack of a product is its own line). */
  addToCart: (product: Product, pack?: Pack | null) => void;
  removeFromCart: (productId: string, packId?: string | null) => void;
  updateCartQty: (productId: string, quantity: number, packId?: string | null) => void;
  updateCartDiscount: (productId: string, discount: number, packId?: string | null) => void;
  clearCart: () => void;
  selectCustomer: (customer: Customer | null) => void;
  /** The quote this cart was loaded from (Sales Log → Quotes → Sell in POS). Cleared with the cart. */
  quote: { id: string; number: string } | null;
  /** Money of the sale being fixed. It pays first; the customer pays the rest. */
  carry: CarriedMoney | null;
  /** Puts a quote's items in the cart at the quoted prices, for that customer. */
  loadQuote: (quote: { id: string; number: string }, items: CartItem[], customer: Customer | null) => void;
  checkout: (
    paymentMethod: PaymentMethod,
    note?: string,
    taxRate?: number,
    cartDiscountType?: 'percent' | 'amount',
    cartDiscountValue?: number,
    isDelivery?: boolean,
    deliveryFee?: number,
    riderName?: string,
    /** How the delivery is paid (on our bill, to the rider, or free). The fee is what the rider earns. */
    deliveryMode?: DeliveryMode,
    /** A promotion or referral code held with promo_reserve; its discount is already in cartDiscountValue. */
    promotion?: { redemptionId: string; code?: string; discount: number } | null,
    /** The code of the money that paid (M-Pesa / Airtel code, bank reference). Required for those methods. */
    paymentRef?: string,
    /** The screen took the carried money off what it asked for (POS). Others are refused. */
    usesCarry?: boolean
  ) => Promise<{ success: boolean; transaction?: Transaction; error?: string; /** saved on this device, syncs later */ offline?: boolean }>;
}

const branchNow = (): string => useBusinessStore.getState().activeBusinessId;

export const useCartStore = create<CartState>((set, get) => ({
  cart: [],
  payLock: null,
  payLockExtras: null,

  setPayLock: (lock, extras, branchId = branchNow()) => {
    if (!lock) {
      writePayLock(branchId, null);
      set({ payLock: null, payLockExtras: null });
      return;
    }
    const keep = extras ?? get().payLockExtras ?? undefined;
    const { cart, selectedCustomer, quote, carry } = get();
    writePayLock(branchId, { lock, cart, customer: selectedCustomer, quote, carry, extras: keep });
    set({ payLock: lock, payLockExtras: keep ?? null });
  },

  restoreForBranch: (branchId) => {
    forgetAttempt();
    const stored = readPayLock(branchId);
    set(stored
      ? { cart: stored.cart, selectedCustomer: stored.customer, quote: stored.quote, carry: stored.carry ?? null, payLock: stored.lock, payLockExtras: stored.extras ?? null }
      : { cart: [], selectedCustomer: null, quote: null, carry: null, payLock: null, payLockExtras: null });
    set({ held: readHeld(branchId) });
  },
  // Filled just after start (below): the branch store may not exist yet while modules load.
  held: [],
  selectedCustomer: null,
  quote: null,
  carry: null,

  holdSale: (extras) => {
    const { cart, selectedCustomer, quote, held, carry, payLock } = get();
    if (cart.length === 0 || payLock) return null;
    const entry: HeldSale = {
      id: newUuid(),
      heldAt: new Date().toISOString(),
      label: selectedCustomer?.name?.trim() || `Sale ${held.length + 1}`,
      cart,
      customer: selectedCustomer,
      quote,
      carry,
      extras,
    };
    const next = [...held, entry];
    writeHeld(useBusinessStore.getState().activeBusinessId, next);
    set({ held: next, cart: [], selectedCustomer: null, quote: null, carry: null });
    return entry;
  },

  resumeHeld: (id, extrasNow) => {
    const entry = get().held.find((h) => h.id === id);
    if (!entry || get().payLock) return null;
    const products = useInventoryStore.getState().products;
    let changed = 0;
    const cart: CartItem[] = [];
    // Pieces already given to earlier lines of the same product (a tray, then loose eggs).
    const used = new Map<string, number>();
    for (const item of entry.cart) {
      const live = products.find((p) => p.id === item.product.id);
      // A pack line takes the pack as it is today; a pack removed since drops the line.
      const livePack = item.pack ? live?.packs?.find((p) => p.id === item.pack!.id) : null;
      if (!live || !isSoldAtTill(live) || sellLimit(live) <= 0 || (item.pack && !livePack)) { changed++; continue; }
      const left = sellLimit(live) - (used.get(live.id) ?? 0);
      const room = livePack ? Math.floor(left / livePack.size) : left;
      if (room < 1) { changed++; continue; }
      const quantity = item.pack ? Math.min(item.quantity, room) : roundQty(Math.min(item.quantity, room));
      // A quote keeps its quoted price; a plain cart takes today's shelf (or pack) price.
      const today = livePack ? { ...live, price: livePack.price } : live;
      const product = entry.quote || entry.carry ? { ...live, price: item.product.price, priceIncludesVat: item.product.priceIncludesVat === true } : today;
      if (quantity !== item.quantity || product.price !== item.product.price) changed++;
      used.set(live.id, (used.get(live.id) ?? 0) + linePieces(quantity, livePack?.size));
      cart.push({ ...item, product, quantity, pack: livePack ?? null });
    }
    // Nothing left on the shelf: keep it held rather than lose it.
    if (cart.length === 0) return { extras: entry.extras, changed: -1 };
    // Park what is on the till now, then take the held one off the list.
    if (get().cart.length > 0) get().holdSale(extrasNow);
    const rest = get().held.filter((h) => h.id !== id);
    writeHeld(useBusinessStore.getState().activeBusinessId, rest);
    set({ held: rest, cart, selectedCustomer: entry.customer, quote: entry.quote, carry: entry.carry ?? null });
    return { extras: entry.extras, changed };
  },

  dropHeld: (id) => {
    const rest = get().held.filter((h) => h.id !== id);
    writeHeld(useBusinessStore.getState().activeBusinessId, rest);
    set({ held: rest });
  },
  loadQuote: (quote, items, customer) => { if (!get().payLock) set({ quote, cart: items, selectedCustomer: customer, carry: null }); },

  addToCart: (product, pack = null) => {
    if (get().payLock) return;
    const currentCart = get().cart;
    const existing = currentCart.find((item) => sameLine(item, product.id, pack?.id));
    if (!isSoldAtTill(product) || lineLimit(currentCart, product, pack, existing) < 1) return;

    if (existing) {
      set({ cart: currentCart.map((item) => (item === existing ? { ...item, quantity: item.quantity + 1 } : item)) });
    } else {
      // A pack line sells at the pack's price: product.price is the line's price, as for a quote.
      const lineProduct = pack ? { ...product, price: pack.price } : product;
      set({ cart: [...currentCart, { product: lineProduct, quantity: 1, discountPercentage: 0, pack }] });
    }
  },

  removeFromCart: (productId, packId = null) => {
    if (get().payLock) return;
    set({ cart: get().cart.filter((item) => !sameLine(item, productId, packId)) });
  },

  updateCartQty: (productId, quantity, packId = null) => {
    if (get().payLock) return;
    const currentCart = get().cart;
    const item = currentCart.find((i) => sameLine(i, productId, packId));
    if (!item) return;

    // Packs sell whole; loose pieces keep 1 decimal. Never more than the shelf holds, all lines together.
    const room = lineLimit(currentCart, item.product, item.pack ?? null, item) + item.quantity;
    const wanted = Math.max(0, Math.min(quantity, room));
    const safeQty = item.pack ? Math.floor(wanted) : roundQty(wanted);
    set({ cart: currentCart.map((i) => (i === item ? { ...i, quantity: safeQty } : i)) });
  },

  updateCartDiscount: (productId, discount, packId = null) => {
    if (get().payLock) return;
    const safeDiscount = Math.max(0, Math.min(discount, 100));
    set({
      cart: get().cart.map((i) => (sameLine(i, productId, packId) ? { ...i, discountPercentage: safeDiscount } : i)),
    });
  },

  clearCart: () => {
    if (get().payLock) return;
    forgetAttempt();
    set({ cart: [], selectedCustomer: null, quote: null, carry: null });
  },

  selectCustomer: (customer) => {
    set({ selectedCustomer: customer });
    // While locked only the customer may change (linking the prompted number); keep it stored.
    const { payLock } = get();
    if (payLock) get().setPayLock(payLock);
  },

  checkout: async (paymentMethod, note, taxRate = 0, cartDiscountType = 'percent', cartDiscountValue = 0, isDelivery = false, deliveryFeeIn = 0, riderName = "", deliveryMode = "charged", promotion = null, paymentRef = "", usesCarry = false) => {
    if (!checkPermissionGate("pos.create_sale")) {
      return { success: false, error: "Permission Denied: pos.create_sale" };
    }
    
    const { cart: shelfCart, selectedCustomer, carry } = get();
    if (shelfCart.length === 0) return { success: false, error: "Cart is empty." };
    // A price that includes VAT is sold at its price before VAT while VAT is on, so the sale's
    // items, subtotal and VAT add back up to the shelf price (services/kra/vat.ts, cartForSale).
    const cart = cartForSale(shelfCart, taxRate > 0);
    if (carry && !usesCarry) {
      return { success: false, error: `${formatCurrency(carry.amount)} is already paid on this sale. Finish it in POS.` };
    }

    // Offline: paid sales are saved on this device and sync later. Credit sales need the
    // server, which holds customer balances, wallets and debt limits.
    const transactionStore = useTransactionStore.getState();
    const isCredit = paymentMethod === 'Credit_Debt' || paymentMethod === 'Credit';
    const isOffline = !transactionStore.isOnline;
    if (isOffline && isCredit) {
      return {
        success: false,
        error: 'Credit needs internet. Take cash, card or M-Pesa.',
      };
    }

    if (carry && isCredit) return { success: false, error: 'Part of this sale is already paid. Choose how the rest is paid, not credit.' };
    if (carry && isOffline) return { success: false, error: 'Fixing a paid sale needs internet.' };

    // The database checks a code when the sale is saved, so a sale with one can't wait offline.
    if (isOffline && promotion) {
      return {
        success: false,
        error: 'Codes need internet. Remove it, or go online.',
      };
    }

    // Money first: no M-Pesa, Airtel or bank sale without the payment's code (the database checks too).
    // With money carried in, the screen passes a code only when something is left to pay.
    const paymentCodeIssue = carry && !paymentRef ? null : paymentCodeProblem(paymentMethod, paymentRef);
    if (paymentCodeIssue) return { success: false, error: paymentCodeIssue };

    if (paymentMethod === 'Credit_Debt' && !selectedCustomer) {
      return {
        success: false,
        error: 'Choose a customer to pay a debt.'
      };
    }

    // Resolving dynamic, live staff session identifiers rather than using historical local storage values
    const authStore = useAuthStore.getState();
    const currentEmployee = authStore.currentEmployee || authStore.employees[0];
    if (!currentEmployee) return { success: false, error: "No employee logged in." };

    // Double check stock levels in the inventory store
    const inventoryStore = useInventoryStore.getState();
    const products = inventoryStore.products;
    for (const item of cart) {
      const liveProduct = products.find((p) => p.id === item.product.id);
      // Every line of this product together, in pieces (a tray and loose pieces).
      const pieces = cart.filter((i) => i.product.id === item.product.id).reduce((n, i) => n + linePieces(i.quantity, i.pack?.size), 0);
      if (!liveProduct || sellLimit(liveProduct) < pieces) {
        return {
          success: false,
          error: `Insufficient stock for ${item.product.name}.`,
        };
      }
    }

    // The fee typed at the till is what the rider earns. Only 'charged' puts it on our bill;
    // with 'rider_collects' the customer hands it to the rider, with 'free' nobody charges it.
    const deliveryFee = isDelivery && deliveryMode === "charged" ? deliveryFeeIn : 0;
    const riderPay = isDelivery ? Math.max(0, deliveryFeeIn) : 0;

    let restoreStock: (() => void) | null = null;
    try {
      // Deduct stock in real time in inventoryStore
      // Kept so a sale the server refuses (a wrong or used payment code, say) gives the stock back.
      const stockBefore = new Map(products.filter((p) => cart.some((i) => i.product.id === p.id)).map((p) => [p.id, p.stock]));
      restoreStock = () => useInventoryStore.setState((st) => ({
        products: st.products.map((p) => (stockBefore.has(p.id) ? { ...p, stock: stockBefore.get(p.id)! } : p)),
      }));
      await useInventoryStore.getState().deductStock(cart);

      // Calculate totals
      let total = 0;
      let itemDiscountSum = 0;
      cart.forEach((item) => {
        const lineTotal = item.product.price * item.quantity;
        const lineDisc = lineTotal * (item.discountPercentage / 100);
        total += lineTotal;
        itemDiscountSum += lineDisc;
      });

      const subtotalBeforeCartDiscount = total - itemDiscountSum;
      let cartDiscount = 0;
      if (cartDiscountValue > 0) {
        if (cartDiscountType === 'percent') {
          cartDiscount = subtotalBeforeCartDiscount * (cartDiscountValue / 100);
        } else {
          cartDiscount = cartDiscountValue;
        }
      }
      cartDiscount = roundMoney(Math.min(cartDiscount, subtotalBeforeCartDiscount));

      // Money is stored to the cent, so the sale is worked out to the cent too.
      const subtotal = roundMoney(subtotalBeforeCartDiscount - cartDiscount);
      // VAT line by line at each product's rate; taxRate only says whether VAT is on for this sale.
      const tax = taxRate > 0
        ? cartVat(vatLines(cart), subtotal)
        : 0;
      const finalTotal = roundMoney(subtotal + tax + (isDelivery ? deliveryFee : 0));
      const totalDiscount = roundMoney(itemDiscountSum + cartDiscount);
      total = roundMoney(total);

      const activeBusinessId = useBusinessStore.getState().activeBusinessId;
      // Same cart, same money, same reference: a retry can never record the sale twice.
      const attemptKey = JSON.stringify([
        activeBusinessId, paymentMethod, selectedCustomer?.id ?? null, tidyPaymentCode(paymentRef), promotion?.redemptionId ?? null, carry?.creditNoteId ?? null,
        cart.map((i) => [i.product.id, i.quantity, i.discountPercentage, i.product.price]),
        cartDiscountType, cartDiscountValue, taxRate, isDelivery, deliveryFeeIn, riderName, deliveryMode, note ?? "",
      ]);
      const lock = get().payLock;
      if (lock) {
        // A paying sale keeps one reference however often Save is pressed.
        attempt = { key: attemptKey, referenceId: lock.referenceId, id: lock.saleId };
      } else if (!attempt || attempt.key !== attemptKey) {
        attempt = { key: attemptKey, referenceId: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`, id: newUuid() };
      }
      const referenceId = attempt.referenceId;

      const newTransaction: Transaction = {
        id: attempt.id,
        items: [...cart],
        total,
        discount: totalDiscount,
        tax,
        finalTotal,
        paymentMethod,
        customerId: selectedCustomer?.id,
        customerName: selectedCustomer?.name,
        staffId: currentEmployee.id,
        staffName: currentEmployee.name,
        status: "Synced",
        timestamp: new Date().toISOString(),
        note,
        isDelivery,
        deliveryFee: isDelivery ? deliveryFee : 0,
        deliveryMode: isDelivery ? deliveryMode : undefined,
        riderPay,
        riderName: isDelivery ? riderName : undefined,
        businessId: activeBusinessId,
        referenceId,
        promotionCode: promotion?.code,
        promotionDiscount: promotion ? promotion.discount : 0,
        paymentRef: needsPaymentCode(paymentMethod) ? tidyPaymentCode(paymentRef) || undefined : undefined,
        fixesCreditNoteId: carry?.creditNoteId,
      };

      // Keeps the sale on this device until it reaches the server
      const saveOffline = () => {
        salesOutbox.add(newTransaction);
        forgetAttempt();
        get().setPayLock(null);
        set({ cart: [], selectedCustomer: null, quote: null, carry: null });
        useNotificationStore.getState().showToast(
          "Sale saved offline",
          `${formatCurrency(finalTotal)} by ${paymentMethod.replace("_", " ")}. Syncs when you're online.`,
          undefined,
          "offline",
        );
        return { success: true, offline: true, transaction: { ...newTransaction, status: "Offline_Pending" as const } };
      };

      // Making a sale proves the person is working, so a forgotten clock-in fixes itself.
      // Clocking in needs the server, so offline it waits for the next online sale.
      // Not waited for: the sale doesn't depend on it. The shift counter follows the clock-in.
      // Counted once the sale is kept (saved, or queued offline), never for a refused one.
      const countShiftSale = () => {
        if (!isOffline && !useAuthStore.getState().activeShift) {
          void useAuthStore.getState().punchIn()
            .then(() => useAuthStore.getState().addShiftSale(finalTotal))
            .catch(() => {});
        } else {
          useAuthStore.getState().addShiftSale(finalTotal);
        }
      };

      if (isOffline) {
        countShiftSale();
        return saveOffline();
      }

      let savedTx: any;

      // For credit sales with a registered customer, use the atomic RPC
      // which handles wallet deduction, debt creation, transaction + items,
      // credit_payments, customer_ledger, and wallet_transactions in ONE
      // database transaction. This prevents the chk_not_both_debt_and_wallet
      // error and duplicate ledger entries.
      if (selectedCustomer && (paymentMethod === 'Credit_Debt' || paymentMethod === 'Credit')) {
        const txId = await SupabaseService.processCustomerTransaction({
          businessId: activeBusinessId,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          staffId: currentEmployee?.id,
          staffName: currentEmployee?.name,
          total,
          discount: totalDiscount,
          tax,
          finalTotal,
          amountPaid: 0,
          paymentMethod,
          timestamp: new Date().toISOString(),
          note,
          isDelivery,
          deliveryFee: isDelivery ? deliveryFee : 0,
          deliveryMode: isDelivery ? deliveryMode : undefined,
          riderPay,
          riderName: isDelivery ? riderName : undefined,
          referenceId,
          promotionRedemptionId: promotion?.redemptionId ?? null,
          items: cart.map(saleLinePayload),
        });

        // The server takes wallet money first; the receipt needs to know how much.
        let walletApplied = 0;
        const { data: saved } = await getSupabase().from("transactions").select("wallet_applied").eq("id", txId).maybeSingle();
        if (saved) walletApplied = Number(saved.wallet_applied) || 0;
        else walletApplied = Math.min(Number(selectedCustomer.walletBalance) || 0, finalTotal);
        savedTx = { ...newTransaction, id: txId, walletApplied };
      } else if (promotion) {
        // A code on a paid sale: header, items and the code are saved together. Not kept
        // offline on a dropped line: the database must see the code before the sale counts.
        const txId = await SupabaseService.recordTillSale(newTransaction, promotion.redemptionId);
        savedTx = { ...newTransaction, id: txId };
        if (selectedCustomer) {
          void useCustomerStore.getState().refreshCustomer(selectedCustomer.id).catch(() => {});
        }
      } else {
        // Non-credit or walk-in customer: use the standard transaction flow.
        // If the connection drops mid-sale, keep it offline instead of losing it.
        try {
          savedTx = await useTransactionStore.getState().addTransaction(newTransaction);
        } catch (saveErr) {
          // A fixed sale is tied to a refund on the server, so it is tried again, never queued.
          if (!isCredit && !carry && isNetworkError(saveErr)) return saveOffline();
          throw saveErr;
        }

        // The database trigger awards points and counts the purchase; this picks up the new
        // balance in the background (the till doesn't wait for it).
        if (selectedCustomer) {
          void useCustomerStore.getState().refreshCustomer(selectedCustomer.id).catch(() => {});
        }
      }

      // A credit sale adds to what the customer owes; only other sales are money received.
      // Wallet money paid for part (or all) of a credit sale; only the rest is a debt.
      // The message is sent after the till is free again (not waited for).
      const fromWallet = isCredit ? Number(savedTx?.walletApplied) || 0 : 0;
      const onCredit = Math.max(0, Math.round((finalTotal - fromWallet) * 100) / 100);
      // Sale money messages go only to the person who made the sale (the clocked-in user),
      // never to the Owner or other staff (2026-11-28).
      const saleMaker = currentEmployee.id;
      void (async () => {
      if (isCredit && selectedCustomer) {
        await useCustomerStore.getState().refreshCustomer(selectedCustomer.id).catch(() => {});
      }
      if (isCredit && selectedCustomer && onCredit > 0) {
        const owes = useCustomerStore.getState().customers.find((c) => c.id === selectedCustomer.id)?.debtBalance;
        NotificationService.createNotification(
          "Credit Sale",
          {
            customerName: selectedCustomer.name,
            amount: moneyNumber(onCredit),
            debtBalance: moneyNumber(owes ?? (selectedCustomer.debtBalance || 0) + onCredit),
          },
          { userId: saleMaker, priority: "medium", payloadExtra: { customerId: selectedCustomer.id } }
        );
      } else if (isCredit && selectedCustomer) {
        NotificationService.createNotification(
          "Payment Received",
          { amount: moneyNumber(fromWallet), paymentMethod: "wallet", fromCustomer: ` from ${selectedCustomer.name}` },
          { userId: saleMaker, priority: "medium" }
        );
      } else if (paymentMethod === 'M-Pesa' && savedTx?.id && activeBusinessId) {
        // Counted with the sale, proven by Safaricom's record. Say plainly when that record isn't in yet.
        const status = await SupabaseService.salePaymentStatus(activeBusinessId, [savedTx.id]).catch(() => null);
        const s = status?.[savedTx.id];
        if (s && (s.status === "awaiting_confirmation" || s.status === "partly_confirmed")) {
          useNotificationStore.getState().showToast(
            "Sale saved, M-Pesa not confirmed yet",
            `${newTransaction.paymentRef ?? "The code"} hasn't arrived from Safaricom. It links later.`,
            undefined,
            "info",
          );
        }
      } else if (paymentMethod !== 'M-Pesa') {
        // M-Pesa money is not received until it is confirmed: the server sends
        // "M-Pesa payment received" when a prompt completes, the till payment carries the
        // receipt number, or staff match the till payment to this sale.
        NotificationService.createNotification(
          "Payment Received",
          {
            amount: moneyNumber(finalTotal),
            paymentMethod: paymentMethodName(paymentMethod),
            fromCustomer: selectedCustomer ? ` from ${selectedCustomer.name}` : "",
          },
          { userId: saleMaker, priority: "medium" }
        );
      }
      })().catch((e) => console.error("Could not send the sale notification:", e?.code ?? e));

      if (isDelivery && riderName) {
        NotificationService.createDeliveryNotification(riderName, selectedCustomer?.name || "a walk-in customer", "assigned", {
          finalTotal,
        });

        useNotificationStore.getState().showToast(
          "Rider assigned",
          `${riderName} will deliver ${selectedCustomer ? `to ${selectedCustomer.name}` : "this order"} (${formatCurrency(finalTotal)}).`,
          undefined,
          "info"
        );
      }

      forgetAttempt();
      get().setPayLock(null);
      set({ cart: [], selectedCustomer: null, quote: null, carry: null });
      countShiftSale();
      if (activeBusinessId) void kraService.reportSaleIfConnected(activeBusinessId, savedTx.id);
      return { success: true, transaction: savedTx };
    } catch (err: any) {
      restoreStock?.();
      // The request may have reached the server before the line dropped. The cart keeps its
      // reference, so charging the same cart again returns that sale instead of a second one.
      if (isNetworkError(err)) {
        return {
          success: false,
          error: 'Connection dropped; sale may be saved. Charge again: no double record.',
        };
      }
      return { success: false, error: toUserMessage(err, "Couldn't save the sale. Check your connection.") };
    }
  },
}));

// The cart and chosen customer belong to the branch they were picked in.
setTimeout(() => {
  // A sale paid before a reload or crash comes back locked, ready to save.
  useCartStore.getState().restoreForBranch(useBusinessStore.getState().activeBusinessId);
  onBranchChange((branchId) => useCartStore.getState().restoreForBranch(branchId));
}, 0);
