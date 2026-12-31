// src/stores/inventoryStore.ts
// Products, categories and stock changes for the active branch, read live from the database.
// Nothing is cached on the device.

import { create } from "zustand";
import { Product, InventoryAdjustment, AdjustmentType } from "../types";
import { useAuthStore } from "./authStore";
import { useNotificationStore } from "./notificationStore";
import { onBranchChange, useBusinessStore } from "./businessStore";
import { ProductRepository, InventoryAdjustmentRepository, ProductCategoryRepository } from "../services/repositories";
import { toUserMessage } from "../utils/userError";
import { normalizeForStorage } from "../utils/stringUtils";
import { getSupabase } from "../services/supabaseClient";
import { echoChange } from "../services/realtimeHub";
import { toUuid } from "../utils/idUtils";
import { checkPermissionGate } from "../utils/permissions";
import { NotificationService, stockAlertText, type StockAlertItem } from "../services/notifications/notificationService";

interface InventoryState {
  products: Product[];
  adjustments: InventoryAdjustment[];
  categories: string[];
  adjustStock: (
    productId: string,
    quantityAdjusted: number,
    type: AdjustmentType,
    reason: string
  ) => Promise<void>;
    adjustStockBulk: (
    adjustments: {
      productId: string;
      quantityAdjusted: number;
      type: AdjustmentType;
      reason: string;
    }[]
  ) => Promise<void>;

  addProduct: (product: Product) => Promise<void>;
  updateProduct: (product: Product) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  deductStock: (items: { product: Product; quantity: number; pack?: { size: number } | null }[]) => Promise<void>;
  addCategory: (category: string) => Promise<boolean>;
  updateCategory: (oldCategory: string, newCategory: string) => Promise<void>;
  /** Deletes a category no product uses; the database refuses one still in use (20261231086). */
  deleteCategory: (category: string) => Promise<boolean>;
  setProducts: (products: Product[]) => void;
}

export const useInventoryStore = create<InventoryState>((set, get) => {
  let unsubProducts: (() => void) | null = null;
  let unsubAdjustments: (() => void) | null = null;
  let unsubCategories: (() => void) | null = null;
  // Saved categories, plus any a product uses, so neither list can hide the other.
  let savedCategories: string[] = [];
  const mergeCategories = (prods: Product[]) =>
    Array.from(new Set([...savedCategories, ...prods.map((p) => p.category)].filter(Boolean)))
      .sort((a, b) => a.localeCompare(b));

  // A stock movement saves the product's name at the time; lists show the name it has now, so a
  // rename shows everywhere at once. A removed product keeps its saved name.
  let savedAdjustments: InventoryAdjustment[] = [];
  const withCurrentNames = (adjs: InventoryAdjustment[], prods: Product[]) => {
    const names = new Map(prods.map((p) => [p.id, p.name]));
    return adjs.map((a) => {
      const now = names.get(a.productId);
      return now && now !== a.productName ? { ...a, productName: now } : a;
    });
  };

  const setupSubscriptions = (businessId: string) => {
    if (unsubProducts) unsubProducts();
    if (unsubAdjustments) unsubAdjustments();
    if (unsubCategories) unsubCategories();
    savedCategories = [];

    savedAdjustments = [];
    if (!businessId) {
      set({ products: [], adjustments: [], categories: [] });
      return;
    }

    unsubProducts = ProductRepository.subscribe((prods) => {
      set({ products: prods, categories: mergeCategories(prods), adjustments: withCurrentNames(savedAdjustments, prods) });
    });

    unsubCategories = ProductCategoryRepository.subscribe((names) => {
      savedCategories = names;
      set({ categories: mergeCategories(get().products) });
    });

    unsubAdjustments = InventoryAdjustmentRepository.subscribe((adjs) => {
      savedAdjustments = adjs;
      set({ adjustments: withCurrentNames(adjs, get().products) });
    });
  };

  // Listen to business transitions dynamically after all modules load to avoid circular init issues
  setTimeout(() => {
    // New branch: drop the old branch's stock at once, then load this one's.
    onBranchChange((id) => {
      set({ products: [], adjustments: [], categories: [] });
      setupSubscriptions(id);
    });
    setupSubscriptions(useBusinessStore.getState().activeBusinessId);
  }, 0);

  return {
    // Start with blank arrays; subscriptions will instantly hydrate state on boot
    products: [],
    adjustments: [],
    categories: [],

    adjustStock: async (productId, quantityAdjusted, type, reason) => {
      if (!checkPermissionGate("inventory.adjust_stock")) return;

      const prod = get().products.find(p => p.id === productId);
      if (!prod) return;

      const previousStock = prod.stock;
      const newStock = Math.max(0, previousStock + quantityAdjusted);

      if (newStock === 0 && previousStock > 0) {
        useNotificationStore.getState().showToast(
          "Stock alert",
          `${prod.name} is out of stock.`,
          prod.image || "",
          "error"
        );
        NotificationService.createStockAlerts([{ name: prod.name, stock: newStock, minStock: prod.minStock, unit: prod.unit || "units", out: true }]);
      } else if (newStock <= prod.minStock && previousStock > prod.minStock && newStock > 0) {
        useNotificationStore.getState().showToast(
          "Stock alert",
          `${prod.name} is low: ${newStock} left.`,
          prod.image || "",
          "info"
        );
        NotificationService.createStockAlerts([{ name: prod.name, stock: newStock, minStock: prod.minStock, unit: prod.unit || "units", out: false }]);
      }

      const supabase = getSupabase();
      const staffName = useAuthStore.getState().currentEmployee?.name || "System";
      const staffId = useAuthStore.getState().currentEmployee?.id;

      const { error } = await supabase.rpc("adjust_stock_manually", {
        p_product_id: toUuid(productId),
        p_employee_id: staffId ? toUuid(staffId) : null,
        p_staff_name: staffName,
        p_adj_type: type,
        p_quantity: Math.abs(quantityAdjusted),
        p_reason: reason
      });

      if (error) { 
        if (typeof window !== "undefined") window.dispatchEvent(new Event("network-action-failed")); 
        throw error; 
      }
      // Show the new count and the history line now, not when the live change arrives.
      await ProductRepository.refreshRows([productId]);
      echoChange("inventory_adjustments");
    },

    adjustStockBulk: async (adjustments) => {
      if (!checkPermissionGate("inventory.adjust_stock")) return;

      const supabase = getSupabase();
      const staffName = useAuthStore.getState().currentEmployee?.name || "System";
      const staffId = useAuthStore.getState().currentEmployee?.id;

      const { error } = await supabase.rpc("adjust_stock_bulk", {
        p_adjustments: adjustments.map(adj => ({
          product_id: toUuid(adj.productId),
          type: adj.type,
          quantity: Math.abs(adj.quantityAdjusted),
          reason: adj.reason
        })),
        p_employee_id: staffId ? toUuid(staffId) : null,
        p_staff_name: staffName,
      });

      if (error) {
        if (typeof window !== "undefined") window.dispatchEvent(new Event("network-action-failed"));
        throw error;
      }
      await ProductRepository.refreshRows([...new Set(adjustments.map((a) => a.productId))]);
      echoChange("inventory_adjustments");
    },


    addProduct: async (product) => {
      if (!checkPermissionGate("products.create")) return;
      // The saved row shows on the list at once (ProductRepository echoes it).
      await ProductRepository.add(product);
    },

    updateProduct: async (product) => {
      if (!checkPermissionGate("products.update")) return;
      await ProductRepository.update(product.id, product);
    },

    deleteProduct: async (id) => {
      if (!checkPermissionGate("products.delete")) return;
      await ProductRepository.delete(id);
    },

    deductStock: async (items) => {
      // One sale makes one alert for what ran out and one for what ran low, not one per product.
      const alerts: StockAlertItem[] = [];
      for (const item of items) {
        const p = get().products.find(prod => prod.id === item.product.id);
        // A made-to-order dish has no stock to take; the database takes its ingredients.
        if (p && !p.madeToOrder) {
          const previousStock = p.stock;
          // A pack line takes quantity x size pieces (20261231090).
          const newStock = Math.max(0, p.stock - item.quantity * (item.pack?.size || 1));

          if (newStock === 0 && previousStock > 0) {
            alerts.push({ name: p.name, stock: newStock, minStock: p.minStock, unit: p.unit || "units", out: true });
          } else if (newStock <= p.minStock && previousStock > p.minStock && newStock > 0) {
            alerts.push({ name: p.name, stock: newStock, minStock: p.minStock, unit: p.unit || "units", out: false });
          }

          // Local optimistic memory state feedback
          set({
            products: get().products.map(prod => prod.id === p.id ? { ...prod, stock: newStock } : prod)
          });
        }
      }
      for (const out of [true, false]) {
        const text = stockAlertText(alerts, out);
        if (text) useNotificationStore.getState().showToast(text.title, text.message, "", out ? "error" : "info");
      }
      if (alerts.length) NotificationService.createStockAlerts(alerts);
    },

    addCategory: async (category) => {
      if (!checkPermissionGate("products.manage_categories")) return false;
      const name = category.trim();
      if (!name) return false;
      if (get().categories.some((c) => c.toLowerCase() === name.toLowerCase())) return true;
      try {
        await ProductCategoryRepository.add(name, useAuthStore.getState().currentEmployee?.name || "Staff");
        savedCategories = [...savedCategories, name.toLowerCase()];
        set({ categories: mergeCategories(get().products) });
        return true;
      } catch (err) {
        useNotificationStore.getState().showToast("Could not add category", toUserMessage(err, "Please try again."), undefined, "error");
        return false;
      }
    },

    updateCategory: async (oldCategory, newCategory) => {
      if (!checkPermissionGate("products.manage_categories")) return;
      
      const businessId = useBusinessStore.getState().activeBusinessId;
      const supabase = getSupabase();
      
      const { error } = await supabase.rpc("update_product_category_bulk", {
        p_business_id: toUuid(businessId),
        p_old_category: oldCategory,
        // Products store categories in lowercase; the screen shows them in title case.
        p_new_category: normalizeForStorage(newCategory)
      });

      if (error) {
        if (typeof window !== "undefined") window.dispatchEvent(new Event("network-action-failed"));
        throw error;
      }
      // Products were renamed by the call above; the saved category follows.
      await ProductCategoryRepository.rename(oldCategory, normalizeForStorage(newCategory));
      const next = normalizeForStorage(newCategory);
      savedCategories = [...savedCategories.filter((c) => c !== oldCategory && c !== next), next];
      set({ categories: mergeCategories(get().products.map((p) => (p.category === oldCategory ? { ...p, category: next } : p))) });
      // Every product in it changed: reload the list now rather than wait for each live change.
      echoChange("products");
    },

    deleteCategory: async (category) => {
      if (!checkPermissionGate("products.manage_categories")) return false;
      if (get().products.some((p) => p.category === category)) {
        const n = get().products.filter((p) => p.category === category).length;
        useNotificationStore.getState().showToast(
          "Still in use",
          `${n} product${n === 1 ? " is" : "s are"} still in this category. Move them to another category first.`,
          undefined,
          "info",
        );
        return false;
      }
      try {
        const removed = await ProductCategoryRepository.remove(category);
        if (!removed) {
          useNotificationStore.getState().showToast("Not deleted", "You can't delete categories.", undefined, "error");
          return false;
        }
        savedCategories = savedCategories.filter((c) => c !== category);
        set({ categories: mergeCategories(get().products) });
        return true;
      } catch (err) {
        useNotificationStore.getState().showToast("Not deleted", toUserMessage(err, "Could not delete the category."), undefined, "error");
        return false;
      }
    },

    setProducts: () => {
      // Intentional No-Op: Stream updates handle sync automatically.
    },
  };
});