// src/stores/customerStore.ts
import { create } from "zustand";
import { customerName } from "../utils/stringUtils";
import { Customer, type MoneyMethod } from "../types";
import { onBranchChange, useBusinessStore } from "./businessStore";
import { CustomerRepository } from "../services/repositories";
import { normalizePhone } from "../utils/phoneUtils";
import { checkPermissionGate } from "../utils/permissions";
import { SupabaseService } from "../services/supabaseService";
import { getSupabase } from "../services/supabaseClient";
import { NotificationService } from "../services/notifications/notificationService";
import { formatCurrency } from '../utils/helpers';
import { moneyNumber } from '../utils/money';
import { useAuthStore } from "./authStore";

interface CustomerState {
  customers: Customer[];
  addCustomer: (
    customer: Omit<Customer, "id" | "purchasesCount" | "joinDate">
  ) => Promise<Customer>;
  refreshCustomer: (customerId: string) => Promise<void>;
  redeemPoints: (
    customerId: string,
    points: number,
    recordedBy: string
  ) => Promise<{ value: number; toDebt: number; toWallet: number; points: number }>;
  updateCustomer: (customer: Customer) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  setCustomers: (customers: Customer[]) => void;
  payCustomerDebt: (
    customerId: string,
    amount: number,
    method: MoneyMethod,
    cashierName: string,
    note?: string,
    id?: string,
    /** The M-Pesa, Airtel Money or bank code: required for those methods (20261231101). */
    paymentCode?: string
  ) => Promise<void>;
  depositCustomerWallet: (
    customerId: string,
    amount: number,
    method: MoneyMethod,
    cashierName: string,
    note?: string,
    id?: string,
    /** The M-Pesa, Airtel Money or bank code: required for those methods (20261231101). */
    paymentCode?: string
  ) => Promise<void>;
  spendCustomerWallet: (
    customerId: string,
    amount: number,
    method: MoneyMethod,
    cashierName: string,
    note?: string,
    id?: string
  ) => Promise<void>;
  adjustCustomerDebt: (
    customerId: string,
    amount: number,
    operation: 'add' | 'subtract',
    cashierName: string,
    note?: string,
    id?: string
  ) => Promise<void>;
}

export const useCustomerStore = create<CustomerState>((set, get) => {
  let unsub: (() => void) | null = null;

  const setupSubscription = (businessId: string) => {
    if (unsub) unsub();

    if (!businessId) {
      set({ customers: [] });
      return;
    }

    unsub = CustomerRepository.subscribe((custs) => {
      set({ customers: custs });
    });
  };

  // Listen to business transitions dynamically after all modules load to avoid circular init issues
  setTimeout(() => {
    // New branch: drop the old branch's customers at once, then load this one's.
    onBranchChange((id) => {
      set({ customers: [] });
      setupSubscription(id);
    });
    setupSubscription(useBusinessStore.getState().activeBusinessId);
  }, 0);

  return {
    customers: [],

    addCustomer: async (customerData) => {
      if (!checkPermissionGate("customers.create")) {
        throw new Error("Permission Denied: customers.create");
      }
      const activeBusinessId = useBusinessStore.getState().activeBusinessId;
      const normalizedPhone = normalizePhone(customerData.phone);
      const newCustomer = {
        ...customerData,
        name: customerName(customerData.name),
        phone: normalizedPhone,
        joinDate: new Date().toISOString().split("T")[0],
        loyaltyPoints: customerData.loyaltyPoints ?? 0,
        purchasesCount: 0,
        debtBalance: customerData.debtBalance || 0,
        walletBalance: customerData.walletBalance || 0,
        businessId: customerData.businessId || activeBusinessId,
      };

      const added = await CustomerRepository.add(newCustomer);
      return added;
    },

    refreshCustomer: async (customerId) => {
      const fresh = await CustomerRepository.getById(customerId);
      if (!fresh) return;
      set((state) => ({
        customers: state.customers.map((c) => (c.id === customerId ? fresh : c)),
      }));
    },

    redeemPoints: async (customerId, points, recordedBy) => {
      if (!checkPermissionGate("customers.loyalty")) throw new Error("Permission denied");
      const { data, error } = await getSupabase().rpc("redeem_customer_points", {
        p_customer_id: customerId,
        p_points: points,
        p_recorded_by: recordedBy,
      });
      if (error) throw error;
      await get().refreshCustomer(customerId);
      return data as { value: number; toDebt: number; toWallet: number; points: number };
    },

    updateCustomer: async (customer) => {
      if (!checkPermissionGate("customers.update")) return;
      const normalizedPhone = normalizePhone(customer.phone);
      // Details only. Balances, points and tier change through their own functions; the copy on
      // screen may be older than a sale made since, and saving it would undo that sale (20261231099).
      const { debtBalance: _debt, walletBalance: _wallet, loyaltyPoints: _points, tier: _tier,
              purchasesCount: _count, ...details } = customer;
      await CustomerRepository.update(customer.id, {
        ...details,
        name: customerName(customer.name),
        phone: normalizedPhone,
      });
    },

    deleteCustomer: async (id) => {
      if (!checkPermissionGate("customers.delete")) return;
      await CustomerRepository.delete(id);
    },

    setCustomers: (customers) => {
      CustomerRepository.setAll(customers);
    },

    payCustomerDebt: async (customerId, amount, method, cashierName, note, id, paymentCode) => {
      const cust = await CustomerRepository.getById(customerId);
      if (!cust) throw new Error("Customer profile not found.");
      if (amount <= 0) throw new Error("Amount must be greater than zero.");

      const currentDebt = Number(cust.debtBalance || 0);
      if (amount > currentDebt) throw new Error("That is more than the customer owes.");

      const newDebt = currentDebt - amount;
      const activeBusinessId = useBusinessStore.getState().activeBusinessId;
      const referenceId = id || `debt-pay-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

      // Use the atomic RPC for debt payment. This handles debt reduction,
      // credit_payments FIFO settlement, and ledger entry in ONE DB transaction.
      // Idempotent via reference_id — retrying the same operation does not
      // create a duplicate financial record.
      await SupabaseService.processDebtPayment({
        businessId: activeBusinessId,
        customerId,
        amount,
        method,
        recordedBy: cashierName,
        note: note || `Debt payment via ${method}`,
        referenceId,
        paymentCode,
      });

      // Trigger notification
      NotificationService.createNotification(
        "Payment Received",
        {
          amount: moneyNumber(amount),
          paymentMethod: method,
          fromCustomer: ` from ${cust.name} towards their debt. Still owed: ${formatCurrency(Math.max(0, newDebt))}`,
        },
        {
          title: `Debt payment from ${cust.name}`,
          // Only the person who recorded it sees this (2026-11-28), not the Owner or other staff.
          userId: useAuthStore.getState().currentEmployee?.id ?? useAuthStore.getState().currentUser?.id ?? null,
          priority: "medium",
          payloadExtra: { customerName: cust.name, remainingDebt: newDebt }
        }
      );
    },

    depositCustomerWallet: async (customerId, amount, method, cashierName, note, id, paymentCode) => {
      const cust = await CustomerRepository.getById(customerId);
      if (!cust) throw new Error("Customer profile not found.");
      if (amount <= 0) throw new Error("Amount must be greater than zero.");

      const activeBusinessId = useBusinessStore.getState().activeBusinessId;
      const referenceId = id || `wallet-topup-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

      // Use the atomic RPC for wallet top-up. This handles debt repayment
      // + wallet deposit + ledger entries in ONE DB transaction.
      // Idempotent via reference_id — retrying the same operation does not
      // create a duplicate financial record.
      await SupabaseService.processWalletTopup({
        businessId: activeBusinessId,
        customerId,
        amount,
        recordedBy: cashierName,
        note: note || `Wallet top-up via ${method}`,
        referenceId,
        method,
        paymentCode,
      });
    },

    spendCustomerWallet: async (customerId, amount, method, cashierName, note, id) => {
      const cust = await CustomerRepository.getById(customerId);
      if (!cust) throw new Error("Customer profile not found.");
      if (amount <= 0) throw new Error("Amount must be greater than zero.");
      const currentWallet = Number(cust.walletBalance || 0);
      if (amount > currentWallet) throw new Error("Not enough money in the wallet.");

      const activeBusinessId = useBusinessStore.getState().activeBusinessId;
      const referenceId = id || `wallet-spend-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

      // Wallet money handed back to the customer: wallet, money balance and books in one server
      // transaction (20261231099). Idempotent via reference_id.
      await SupabaseService.processWalletSpend({
        businessId: activeBusinessId,
        customerId,
        amount,
        recordedBy: cashierName,
        note: note || undefined,
        referenceId,
        method,
      });
    },

    adjustCustomerDebt: async (customerId, amount, operation, cashierName, note, id) => {
      if (amount <= 0) throw new Error("Amount must be greater than zero.");
      // One server transaction (20261231099): the balance, the ledger row and the books. It used to be
      // worked out on this device and saved in two writes, so a failed second write or two people
      // saving at once left a debt with no record.
      await SupabaseService.adjustCustomerDebt({
        businessId: useBusinessStore.getState().activeBusinessId,
        customerId,
        amount,
        operation,
        recordedBy: cashierName,
        note: note || undefined,
        referenceId: id || `debt-adj-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      });
    },
  };
});
