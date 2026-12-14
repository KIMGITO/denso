// The till's payment lock (design 2026-12-13). From the moment a customer starts paying (a prompt
// sent, a code sent to a manager, money confirmed) the cart and how they pay are fixed: no Hold, no
// edits, no second prompt. Kept on this device per branch, so a reload, a crash or a branch switch
// can't lose a paid sale. Released when the sale is saved, or when the payment fails or expires.
import type { CartItem, Customer, PaymentMethod, PromptProvider } from "../types";
import type { CarriedMoney } from "../stores/cartStore";
import type { CardChargeResult } from "../components/payments/CardChargeSheet";
import { newUuid } from "./idUtils";

export interface PayLock {
  /** waiting: asked for money, no answer yet. paid: the money is confirmed, only Save is left. */
  stage: "waiting" | "paid";
  via: "prompt" | "approval" | "received" | "card";
  method: PaymentMethod;
  /** The payment's code once known (prompt receipt, picked payment, approved code). */
  code: string;
  amount: number;
  started: number;
  /** Every Save retry sends the same reference and sale id, so it can never record twice. */
  referenceId: string;
  saleId: string;
  promptProvider?: PromptProvider;
  promptId?: string;
  promptViaPaystack?: boolean;
  approvalId?: string;
  /** Held when the lock began, so the paid total can't move; given back if the lock is released unpaid. */
  promoHold?: { redemptionId: string; code?: string; discount: number };
  points?: { redemptionId: string; points: number; value: number };
  card?: CardChargeResult;
  /** Points and promotion code were reserved when the lock began (none is also an answer). */
  discountsHeld?: boolean;
}

export interface StoredPayLock {
  lock: PayLock;
  cart: CartItem[];
  customer: Customer | null;
  quote: { id: string; number: string } | null;
  /** Money of the sale being fixed: after a reload the till still asks only for the rest. */
  carry?: CarriedMoney | null;
  /** Screen-only fields (note, cart discount, delivery) the till puts back after a reload. */
  extras?: Record<string, unknown>;
}

export const payLockKey = (branchId: string): string => `isms:paylock:${branchId || "none"}`;

export function newPayLock(fields: Omit<PayLock, "started" | "referenceId" | "saleId">): PayLock {
  return {
    ...fields,
    started: Date.now(),
    referenceId: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
    saleId: newUuid(),
  };
}

export function readPayLock(branchId: string): StoredPayLock | null {
  try {
    const raw = localStorage.getItem(payLockKey(branchId));
    const s = raw ? (JSON.parse(raw) as StoredPayLock) : null;
    return s && s.lock && Array.isArray(s.cart) ? s : null;
  } catch {
    return null;
  }
}

export function writePayLock(branchId: string, stored: StoredPayLock | null): void {
  try {
    if (stored) localStorage.setItem(payLockKey(branchId), JSON.stringify(stored));
    else localStorage.removeItem(payLockKey(branchId));
  } catch {
    /* storage blocked: the lock still holds in memory for this session */
  }
}

/**
 * Whether the cashier may take the lock off. Nothing paid yet: always (the money, if it comes
 * later, waits on Unclaimed). A picked received payment: always (it is still unclaimed). Paid
 * otherwise: only a manager, and only after the server refused the save for a reason that won't
 * change; the money then stays an unclaimed till payment or unattached card payment, never lost.
 */
export function canReleaseLock(lock: PayLock, o: { saveRefused: boolean; canApprove: boolean }): boolean {
  if (lock.stage === "waiting" || lock.via === "received") return true;
  return o.saveRefused && o.canApprove;
}

/** "Stop waiting" on a prompt: once it went unanswered, or while offline (no answer can come). */
export function canStopWaiting(o: { late: boolean; isOnline: boolean; locks: boolean }): boolean {
  return o.late || !o.isOnline || !o.locks;
}
