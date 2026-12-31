// src/features/InventoryView.tsx
// Inventory screen: products, stock levels and stock changes. Online first: every figure comes
// from the database, not a copy kept on the device.

import { toUserMessage } from '../utils/userError';
import { confirmDelete } from '../components/DeleteImpact';
import { appDialog } from '../components/AppDialog';
import { SheetLayer } from '../components/shared/SheetLayer';
import { FormSheet, primaryBtn, secondaryBtn } from '../components/shared/FormSheet';
import React, { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  Plus,
  Minus,
  History,
  CheckCircle2,
  Trash2,
  Tag,
  Pencil,
  Save,
  X,
  RefreshCw,
  ChevronRight,
  SlidersHorizontal,
  QrCode,
} from 'lucide-react';
import { SwipeRow } from '../components/shared/SwipeRow';
import { motion, AnimatePresence } from 'motion/react';
import { Product, AdjustmentType, ProductCategory } from '../types';
import { useForm } from '../hooks/useForm';
import { makeSku, needsCode, showCode, skuAfterEdit } from '../utils/productCode';
import { useCompanyName } from '../hooks/useCompanyName';
import ProductCodesSheet from '../components/products/ProductCodesSheet';
import { hasRolePermission } from '../utils/permissions';
import SearchableDropdown from '../components/SearchableDropdown';
import { titleCase, searchMatch } from '../utils/stringUtils';
import { useUiStore } from '../stores/uiStore';
import UnifiedUploader from '../components/shared/UnifiedUploader';
import { Switch } from '../components/shared/Switch';
import { ProductSaleSwitches } from '../components/products/ProductSaleSwitches';
import PacksEditor from '../components/products/PacksEditor';
import { NumberInput, TextInput } from '../components/shared/Input';
import { Segmented } from '../components/shared/Choice';
import { ProductVatFields } from '../components/inventory/ProductVatFields';
import { DEFAULT_VAT_TYPE, vatRateOf, type VatType } from '../services/kra/vat';
import { linePieces, packLabel, stockInPacks } from '../../supabase/functions/shared/packs';
import { QTY_DECIMALS, formatMoney, formatQty, roundMoney, roundQty } from '../utils/money';
import { unitLabel } from '../utils/units';
import { getSupabase } from '../services/supabaseClient';
import { listSuppliers, type Supplier } from '../services/operations';
import { restockFromSupplier } from '../services/restock';
import { useModule } from '../stores/planStore';
import { usePaymentMethods } from '../hooks/usePaymentMethods';
import { useBusinessStore } from '../stores/businessStore';
import type { MoneyMethod } from '../types';
import { Loader } from '@/src/components/shared/Loader';
import UnitInput from '../components/shared/UnitInput';
import IngredientSheet from '../components/ingredients/IngredientSheet';
import MoveStockSheet from '../components/ingredients/MoveStockSheet';
import { isIngredient, kitchenStockOf, listFor } from '../utils/sellable';
import { ProductRepository, rememberPacks } from '../services/repositories';
import { SearchInput } from '../components/shared/Input';
import { ArrowLeftRight } from 'lucide-react';

// Restock: who supplied it ('__new' = someone without a supplier record) and how it was paid.
const NEW_SUPPLIER = '__new';
/** What the stock sheet's quantity box starts at. */
const DEFAULT_ADJUST_QTY = 10;
type PaidHow = 'owed' | MoneyMethod;

/** Two products can't share a code (Postgres 23505): a deleted product still holds its own. */
const isCodeTaken = (err: unknown) => (err as { code?: string } | null)?.code === '23505';
const NEW_CODE_TRIES = 3;

/** Search row buttons: on a phone they share one row by the length of their words, never wrapping. */
const headerBtn =
  'flex-auto sm:flex-none h-11 sm:h-10 px-2 sm:px-4 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shadow-xs transition cursor-pointer';

/** The product's code. Made by the app, so it is shown, not typed. */
function CodeBox({ sku }: { sku: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-bold text-app-text-muted">Code (automatic)</span>
      <TextInput size="sm" readOnly tabIndex={-1} aria-label="Product code" value={sku.toUpperCase()} placeholder="Choose a category first" inputClassName="font-mono font-bold" />
    </div>
  );
}

export default function InventoryView({ kind = "products" }: { kind?: "products" | "ingredients" } = {}) {
  const {
    products,
    adjustments,
    adjustStock,
    currentEmployee,
    addProduct,
    updateProduct,
    deleteProduct,
    categories,
    addCategory,
    updateCategory,
    deleteCategory,
    showToast,
  } = useAppStore();

  const companyName = useCompanyName();
  const [showingCodes, setShowingCodes] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [adjustmentType, setAdjustmentType] =
    useState<AdjustmentType>('Restock');
  const [adjustQty, setAdjustQty] = useState<number>(10);
  /** Counting in a pack (3 trays = 90 eggs); '' = single pieces (20261231090). */
  const [adjustPackId, setAdjustPackId] = useState('');
  const [reason, setReason] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [isAdjustingStock, setIsAdjustingStock] = useState(false);
  // Restock from supplier
  const activeBusinessId = useBusinessStore((s) => s.activeBusinessId);
  const payMethods = usePaymentMethods();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState<string>(NEW_SUPPLIER);
  const [supplierName, setSupplierName] = useState('');
  const [unitCost, setUnitCost] = useState<number>(0);
  const [paidHow, setPaidHow] = useState<PaidHow>('owed');
  const [payRef, setPayRef] = useState('');
  const [saveAsCost, setSaveAsCost] = useState(true);

  // Product editing form state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  const [editProductImage, setEditProductImage] = useState('');
  const [editValues, setEditValues] = useState({
    name: '',
    sku: '',
    category: '',
    price: 0,
    cost: 0,
    unit: '',
    stock: 0,
    minStock: 0,
    description: '',
    perishable: false,
    expiryDays: 7,
    vatType: DEFAULT_VAT_TYPE as VatType,
    priceIncludesVat: false,
    soldToCustomers: true,
    madeToOrder: false,
  });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  // Dynamic category management state
  const [isManagingCategories, setIsManagingCategories] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [, setEditingCategoryName] = useState<string | null>(
    null,
  );

  // New product form handling using the custom useForm hook
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [productImage, setProductImage] = useState(
    'https://images.unsplash.com/photo-1561715276-a2d087060f1d?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8c2hvcHBpbmclMjBiYWd8ZW58MHx8MHx8fDA%3D',
  );

  // Centralized permission validations
  // The Ingredients screen (kind 'ingredients') checks ingredients.*; stock actions stay inventory.*.
  const ingredientsMode = kind === 'ingredients';
  const can = (code: Parameters<typeof hasRolePermission>[1]) =>
    currentEmployee ? hasRolePermission(currentEmployee.role, code) : false;
  const canCreateProduct = can(ingredientsMode ? 'ingredients.create' : 'products.create');
  const canDeleteProduct = can(ingredientsMode ? 'ingredients.delete' : 'products.delete');
  const canMoveKitchen = can('ingredients.edit');
  const [ingredientSheet, setIngredientSheet] = useState<{ ingredient: Product | null } | null>(null);
  const [moveSheet, setMoveSheet] = useState<{ direction: 'in' | 'out'; product?: Product; ingredient?: Product } | null>(null);
  const canAdjustStock = currentEmployee
    ? hasRolePermission(currentEmployee.role, 'inventory.adjust_stock')
    : false;
  // Restock records a purchase, so the role needs buying rights too, on every plan (the database
  // checks the same).
  const canRestockBought = currentEmployee
    ? hasRolePermission(currentEmployee.role, 'purchases.create', true) || hasRolePermission(currentEmployee.role, 'purchases.manage', true)
    : false;
  // Owing a supplier needs the Buying add-on: its screens are where the bill gets paid.
  const hasBuying = useModule('buying');
  const canViewHistory = currentEmployee
    ? hasRolePermission(currentEmployee.role, 'inventory.stock_history')
    : false;
  const canManageCategories = currentEmployee
    ? hasRolePermission(currentEmployee.role, 'products.manage_categories')
    : false;
  const canEditProduct = can(ingredientsMode ? 'ingredients.edit' : 'products.update');

  // Safe Store Array Guards
  const safeProducts = useMemo(
    () => (Array.isArray(products) ? products : []),
    [products],
  );
  const safeAdjustments = useMemo(
    () => (Array.isArray(adjustments) ? adjustments : []),
    [adjustments],
  );
  const safeCategories = useMemo(
    () => (Array.isArray(categories) ? categories : []),
    [categories],
  );

  // Products lists what is for sale; Ingredients lists what is kept for recipes (20261231082).
  const filteredProducts = useMemo(() => {
    return listFor(kind, safeProducts).filter(
      (p) =>
        searchMatch(p.name, searchQuery) || searchMatch(p.sku, searchQuery),
    );
  }, [safeProducts, searchQuery, kind]);


  const {
    values,
    errors,
    handleChange,
    handleCustomChange,
    handleSubmit,
    isSubmitting,
    resetForm,
    setValues,
  } = useForm({
    initialValues: {
      name: '',
      sku: '',
      category: 'General' as ProductCategory,
      // Empty boxes: the owner types every figure (a made-up price or cost would be sold as real).
      price: 0,
      cost: 0,
      unit: 'piece',
      // No stock until the owner types it: a made-up starting count would be sold as real.
      stock: 0,
      minStock: 0,
      description: '',
      perishable: false,
      expiryDays: 7,
      vatType: DEFAULT_VAT_TYPE as VatType,
      priceIncludesVat: false,
      soldToCustomers: true,
      madeToOrder: false,
    },
    validate: (vals) => {
      const errs: Record<string, string> = {};
      if (!vals.name.trim()) errs.name = 'Product name is required.';
      if (!vals.category) errs.category = 'Choose a category.';
      if (!(Number(vals.price) > 0) && vals.soldToCustomers) errs.price = 'Type the selling price.';
      if (vals.cost < 0) errs.cost = 'Cost must be >= 0.';
      if (!(Number(vals.minStock) >= 1) && !vals.madeToOrder) errs.minStock = 'Type when to warn you (1 or more).';
      if (vals.perishable && (!vals.expiryDays || vals.expiryDays < 1)) {
        errs.expiryDays = 'Shelf life must be at least 1 day.';
      }
      return errs;
    },
    onSubmit: async (vals) => {
      try {
        const newProduct = (sku: string) => ({
          id: `prod-${Date.now()}`,
          name: vals.name,
          sku,
          category: vals.category,
          // Saved as typed; the till works VAT back out while VAT is on (services/kra/vat.ts).
          price: Number(vals.price) || 0,
          vatType: vals.vatType,
          priceIncludesVat: vals.priceIncludesVat && vatRateOf(vals.vatType) > 0,
          cost: Number(vals.cost) || 0,
          unit: vals.unit,
          // A made-to-order dish is never counted (the database refuses stock on it).
          // Always 0: stock comes in by Restock, which records what it cost (owner 2026-12-31).
          stock: 0,
          minStock: vals.madeToOrder ? 0 : Number(vals.minStock) || 0,
          soldToCustomers: vals.soldToCustomers,
          madeToOrder: vals.soldToCustomers && vals.madeToOrder,
          image: productImage,
          description: vals.description || undefined,
          perishable: vals.perishable || undefined,
          expiryDays: vals.perishable ? vals.expiryDays : undefined,
        });
        // Another till may have just used this number: take the next free one.
        const save = async (sku: string, taken: string[]): Promise<void> => {
          try {
            await addProduct(newProduct(sku));
          } catch (err) {
            const refused = [...taken, sku];
            if (!isCodeTaken(err) || refused.length >= NEW_CODE_TRIES) throw err;
            await save(makeSku({ companyName, category: vals.category, products: safeProducts, taken: refused }), refused);
          }
        };
        await save(vals.sku || makeSku({ companyName, category: vals.category, products: safeProducts }), []);
        setIsAddingProduct(false);
        setSuccessMsg(true);
        setTimeout(() => setSuccessMsg(false), 2000);
        showToast(
          'Product added',
          `"${vals.name}" added.`,
          undefined,
          'success',
        );
      } catch (err: any) {
        showToast(
          'Not saved',
          toUserMessage(err, "Could not add the product."),
          undefined,
          'error',
        );
      }
    },
  });

  const validateEditForm = (): boolean => {
    const errs: Record<string, string> = {};
    if (!editValues.name.trim()) errs.name = 'Product name is required.';
    if (editValues.price <= 0) errs.price = 'Type the selling price.';
    if (editValues.cost < 0) errs.cost = 'Cost must be >= 0.';
    if (editValues.minStock < 1 && !editValues.madeToOrder) errs.minStock = 'Type when to warn you (1 or more).';
    if (
      editValues.perishable &&
      (!editValues.expiryDays || editValues.expiryDays < 1)
    ) {
      errs.expiryDays = 'Shelf life must be at least 1 day.';
    }
    setEditErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || isSavingEdit) return;
    if (!validateEditForm()) {
      showToast(
        'Check the form',
        'Fix the boxes marked in red.',
        undefined,
        'error',
      );
      return;
    }
    setIsSavingEdit(true);
    try {
      await updateProduct({
        ...editingProduct,
        name: editValues.name,
        sku: editValues.sku,
        category: editValues.category as any,
        price: editValues.price,
        vatType: editValues.vatType,
        priceIncludesVat: editValues.priceIncludesVat && vatRateOf(editValues.vatType) > 0,
        cost: editValues.cost,
        // A new unit is saved below by change_product_unit, which also turns the stock, cost and
        // prices into it (kg to g); this save keeps the old unit so nothing is converted twice.
        unit: editingProduct.unit,
        // Stock is never saved from this form: a change here wasn't logged, and saving the
        // number from when the form opened would undo sales made since. Use Adjust stock.
        stock: undefined as unknown as number,
        minStock: editValues.minStock,
        soldToCustomers: editValues.soldToCustomers,
        madeToOrder: editValues.soldToCustomers && editValues.madeToOrder,
        image: editProductImage,
        description: editValues.description || undefined,
        perishable: editValues.perishable,
        expiryDays: editValues.perishable ? editValues.expiryDays : undefined,
      });
      const unitChanged = unitLabel(editValues.unit) !== unitLabel(editingProduct.unit);
      if (unitChanged) {
        const { data, error } = await getSupabase().rpc('change_product_unit', { p_product_id: editingProduct.id, p_unit: editValues.unit });
        if (error) throw error;
        const r = data as { unit: string; converted: boolean; stock: number };
        if (r.converted) {
          showToast('Unit changed', `${formatQty(editingProduct.stock)} ${unitLabel(editingProduct.unit)} is now ${formatQty(r.stock)} ${r.unit}. Cost and price changed with it.`, undefined, 'info');
        }
      }
      setIsEditingProduct(false);
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 2000);
      showToast(
        'Product updated',
        `"${editValues.name}" saved.`,
        undefined,
        'success',
      );
    } catch (err: any) {
      showToast(
        'Not saved',
        toUserMessage(err, "Could not save the product."),
        undefined,
        'error',
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Each time the stock sheet opens: today's cost, not paid yet, and the supplier list.
  const adjustingId = isAdjusting ? selectedProduct?.id : undefined;
  useEffect(() => {
    if (!adjustingId || !selectedProduct) return;
    setAdjustmentType(canRestockBought ? 'Restock' : 'Damage');
    setUnitCost(selectedProduct.cost || 0);
    setPaidHow(hasBuying ? 'owed' : payMethods[0] ?? 'Cash');
    setPayRef('');
    setSaveAsCost(true);
    setSupplierId(NEW_SUPPLIER);
    setSupplierName('');
    if (!activeBusinessId || !canRestockBought) return;
    let live = true;
    const load = async () => {
      let list: Supplier[] = [];
      try {
        list = await listSuppliers(activeBusinessId);
      } catch {
        list = [];
      }
      if (live) setSuppliers(list);
    };
    void load();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjustingId]);

  const adjustPack = selectedProduct?.packs?.find((k) => k.id === adjustPackId) ?? null;
  /** The change in pieces: stock is always kept in pieces. */
  const adjustPieces = linePieces(adjustQty, adjustPack?.size);
  const restockTotal = roundMoney(adjustPieces * unitCost);

  const handleRestock = async () => {
    if (!selectedProduct || isAdjustingStock) return;
    const chosen = suppliers.find((x) => x.id === supplierId);
    const name = chosen ? chosen.name : supplierName.trim();
    if (adjustQty <= 0) {
      showToast('Check the quantity', 'Enter how much arrived.', undefined, 'info');
      return;
    }
    if (!name) {
      showToast('Who supplied it?', 'Choose the supplier or type their name.', undefined, 'info');
      return;
    }
    if (unitCost <= 0) {
      showToast('Check the cost', `Enter what one ${selectedProduct.unit || 'unit'} cost.`, undefined, 'info');
      return;
    }
    setIsAdjustingStock(true);
    try {
      const r = await restockFromSupplier({
        productId: selectedProduct.id,
        quantity: adjustPieces,
        unitCost,
        supplierId: chosen ? chosen.id : null,
        supplierName: name,
        paidMethod: paidHow === 'owed' ? null : paidHow,
        reference: payRef,
        note: reason,
        updateCost: saveAsCost,
      });
      setIsAdjusting(false);
      setReason('');
      setAdjustQty(DEFAULT_ADJUST_QTY);
      showToast(
        'Stock added',
        r.owed
          ? `${formatMoney(r.total)} owed to ${name} (bill ${r.bill}).`
          : `${formatMoney(r.total)} paid to ${name} by ${paidHow}.`,
        undefined,
        'success',
      );
    } catch (err: unknown) {
      showToast('Not saved', toUserMessage(err, 'Could not add the stock.'), undefined, 'error');
    } finally {
      setIsAdjustingStock(false);
    }
  };

  const handleAdjustStock = async () => {
    if (!selectedProduct || isAdjustingStock) return;
    if (adjustmentType === 'Restock') return handleRestock();

    if (adjustQty <= 0) {
      showToast('Check the quantity', 'The adjustment must be more than zero.', undefined, 'info');
      return;
    }

    const sign = adjustmentType === 'Damage' ? -1 : 1;
    const finalStockValue = selectedProduct.stock + adjustPieces * sign;

    if (
      adjustmentType === 'Damage' &&
      finalStockValue > selectedProduct.stock
    ) {
      showToast('Check the quantity', 'Damage must lower the stock.', undefined, 'info');
      return;
    }

    setIsAdjustingStock(true);
    try {
      await adjustStock(
        selectedProduct.id,
        adjustPieces * sign,
        adjustmentType,
        reason || `${adjustmentType} logged by staff`,
      );
      setSuccessMsg(true);
      setIsAdjusting(false);
      setReason('');
      setAdjustQty(10);
      setTimeout(() => setSuccessMsg(false), 2000);
      showToast(
        'Stock adjusted',
        `Stock for "${selectedProduct.name}" updated.`,
        undefined,
        'success',
      );
    } catch (err: any) {
      showToast(
        'Not saved',
        toUserMessage(err, "Could not change the stock."),
        undefined,
        'error',
      );
    } finally {
      setIsAdjustingStock(false);
    }
  };



  /** Makes a short code for every product with none, or with one of the older, longer codes. */
  const giveCodes = async () => {
    const codeless = safeProducts.filter((p) => needsCode(p.sku));
    const made: string[] = [];
    try {
      await codeless.reduce<Promise<void>>(async (before, p) => {
        await before;
        const sku = makeSku({ companyName, category: p.category, products: safeProducts, taken: made });
        // Only the code is sent: sending the stock on screen could undo a sale made meanwhile.
        await updateProduct({ id: p.id, sku } as Product);
        made.push(sku);
      }, Promise.resolve());
      showToast('Codes made', `${made.length} ${made.length === 1 ? 'product has' : 'products have'} a new code.`, undefined, 'success');
    } catch (err) {
      showToast('Not finished', `${made.length} of ${codeless.length} done. ${toUserMessage(err, 'Try again.')}`, undefined, 'error');
    }
  };

  const handleCategoryChange = (newCategory: ProductCategory) => {
    if (newCategory === values.category) return;
    handleCustomChange('category', newCategory);
    handleCustomChange('sku', makeSku({ companyName, category: newCategory, products: safeProducts }));
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-app-bg text-app-text relative overflow-hidden font-sans">
      {/* SEARCH & ACTIONS RESPONSIVE WRAPPING HEADER */}
      <div className="bg-app-card border-b border-app-border p-3 shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shadow-xs">
        <SearchInput
          size="sm"
          placeholder={ingredientsMode ? 'Search ingredients' : 'Search products or codes'}
          value={searchQuery}
          onChange={setSearchQuery}
          className="flex-1"
        />

        <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          {!ingredientsMode && (<button
            onClick={() => setShowingCodes(true)}
            className={`${headerBtn} bg-app-card hover:bg-app-bg text-app-text border border-app-border`}
            title="Product names and codes to look up or download"
          >
            <QrCode size={14} className="shrink-0" aria-hidden />
            <span>Codes</span>
          </button>)}
          {ingredientsMode && canMoveKitchen && (
            <button
              onClick={() => setMoveSheet({ direction: 'in' })}
              className={`${headerBtn} bg-app-card hover:bg-app-bg text-app-text border border-app-border`}
              title="Move stock of a product for sale into the kitchen"
            >
              <ArrowLeftRight size={14} className="shrink-0" aria-hidden />
              <span>Move from a product</span>
            </button>
          )}
          {!ingredientsMode && canManageCategories && (
            <button
              onClick={() => {
                setNewCategoryName('');
                setEditingCategoryName(null);
                setIsManagingCategories(true);
              }}
              className={`${headerBtn} bg-app-card hover:bg-app-bg text-amber-500 border border-app-border`}
              title="Manage Product Categories"
            >
              <Tag size={14} className="shrink-0" aria-hidden />
              <span>Categories</span>
            </button>
          )}
          {canCreateProduct && (
            <button
              onClick={() => {
                if (ingredientsMode) { setIngredientSheet({ ingredient: null }); return; }
                resetForm();
                setProductImage(
                  'https://images.unsplash.com/photo-1561715276-a2d087060f1d?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8c2hvcHBpbmclMjBiYWd8ZW58MHx8MHx8fDA%3D',
                );
                // The code comes from the category, so it waits until one is chosen.
                const first = safeCategories.length ? safeCategories.find((c) => c.toLowerCase() === 'general') ?? '' : 'General';
                handleCustomChange('category', first);
                handleCustomChange('sku', first ? makeSku({ companyName, category: first, products: safeProducts }) : '');
                setIsAddingProduct(true);
              }}
              data-shortcut="new"
              className={`${headerBtn} bg-amber-500 hover:bg-amber-600 text-slate-950`}
            >
              <Plus size={14} className="shrink-0" aria-hidden />
              <span>{ingredientsMode ? 'Add ingredient' : 'Add Product'}</span>
            </button>
          )}
        </div>
      </div>

      {/* SCROLLABLE MAIN DATA CONTAINER */}
      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-5 pb-nav">
        {/* CURRENT STOCK LIST SECTION */}
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[10px] font-semibold text-app-text-muted px-1">
            {ingredientsMode ? 'Ingredients' : 'Current Stock Levels'}
          </h2>
          {filteredProducts.length === 0 && (
            <p className="px-1 py-6 text-center text-sm text-app-text-muted">
              {searchQuery ? 'Nothing matches that search.' : ingredientsMode ? 'No ingredients yet. Add rice, flour or oil, or move stock from a product you sell.' : 'No products yet.'}
            </p>
          )}
          {filteredProducts.map((p) => {
            const isLow = !p.madeToOrder && p.stock <= p.minStock;
            const percentage = Math.min(100, (p.stock / 100) * 100);

            const startEditProduct = (p: (typeof filteredProducts)[number]) => {
              if (ingredientsMode) { setIngredientSheet({ ingredient: p }); return; }
              setEditingProduct(p);
              setEditValues({
                name: p.name,
                sku: skuAfterEdit({ companyName, product: p, category: p.category, products: safeProducts }),
                category: p.category,
                price: p.price,
                cost: p.cost,
                unit: p.unit,
                stock: p.stock,
                minStock: p.minStock,
                description: p.description || '',
                perishable: !!p.perishable,
                expiryDays: p.expiryDays || 7,
                vatType: p.vatType ?? DEFAULT_VAT_TYPE,
                priceIncludesVat: p.priceIncludesVat === true,
                soldToCustomers: p.soldToCustomers !== false,
                madeToOrder: p.madeToOrder === true,
              });
              setEditProductImage(
                p.image ||
                  'https://images.unsplash.com/photo-1561715276-a2d087060f1d?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8c2hvcHBpbmclMjBiYWd8ZW58MHx8MHx8fDA%3D',
              );
              setEditErrors({});
              setIsEditingProduct(true);
            };
            const removeProduct = async (
              p: (typeof filteredProducts)[number],
            ) => {
              if (
                await confirmDelete({ kind: 'product', id: p.id, name: p.name })
              ) {
                setIsDeletingProduct(true);
                try {
                  if (isIngredient(p)) await ProductRepository.delete(p.id);
                  else await deleteProduct(p.id);
                  showToast(
                    isIngredient(p) ? 'Ingredient removed' : 'Product deleted',
                    `"${p.name}" deleted.`,
                    undefined,
                    'success',
                  );
                } catch (err: any) {
                  showToast(
                    'Not deleted',
                    toUserMessage(err, 'Could not delete the product.'),
                    undefined,
                    'error',
                  );
                } finally {
                  setIsDeletingProduct(false);
                }
              }
            };
            const startAdjust = (p: (typeof filteredProducts)[number]) => {
              setSelectedProduct(p);
              setIsAdjusting(true);
              setAdjustPackId('');
            };
            const kitchen = ingredientsMode ? undefined : kitchenStockOf(p.id, safeProducts);
            const source = p.ingredientOf ? safeProducts.find((x) => x.id === p.ingredientOf) : undefined;
            const canMoveThis = canMoveKitchen && (ingredientsMode ? !!p.ingredientOf : !p.madeToOrder);

            return (
              <SwipeRow
                key={p.id}
                searchId={`inv-${p.id}`}
                title={titleCase(p.name)}
                subtitle={`${stockInPacks(p.stock, p.packs ?? [], titleCase(p.unit))} in stock${ingredientsMode ? '' : `   ${showCode(p.sku)}`}`}
                actions={[
                  {
                    label: 'Delete',
                    icon: <Trash2 size={18} />,
                    tone: 'red',
                    hidden: !canDeleteProduct,
                    disabled: isDeletingProduct,
                    onClick: () => removeProduct(p),
                  },
                ]}
                more={[
                  {
                    label: 'Adjust stock',
                    icon: <SlidersHorizontal size={16} />,
                    hidden: !canAdjustStock,
                    onClick: () => startAdjust(p),
                  },
                  {
                    label: ingredientsMode ? 'Move back to the product' : 'Move to ingredients',
                    icon: <ArrowLeftRight size={16} />,
                    hidden: !canMoveThis,
                    onClick: () => setMoveSheet(ingredientsMode ? { direction: 'out', ingredient: p } : { direction: 'in', product: p }),
                  },
                  {
                    label: ingredientsMode ? 'Edit ingredient' : 'Edit product',
                    icon: <Pencil size={16} />,
                    hidden: !canEditProduct,
                    onClick: () => startEditProduct(p),
                  },
                  {
                    label: ingredientsMode ? 'Remove ingredient' : 'Delete product',
                    icon: <Trash2 size={16} />,
                    tone: 'red',
                    hidden: !canDeleteProduct,
                    disabled: isDeletingProduct,
                    onClick: () => removeProduct(p),
                  },
                ]}
                className="rounded-2xl border border-app-border shadow-xs"
                contentClassName="p-3.5 flex items-center justify-between gap-4"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!ingredientsMode && (<>
                    <span className="text-[11px] font-mono font-bold text-app-text-muted">
                      {showCode(p.sku)}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 bg-app-bg rounded-md font-bold text-app-text border border-app-border truncate max-w-[120px]">
                      {titleCase(p.category)}
                    </span>
                    </>)}
                    {source && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded-md font-semibold bg-orange-500/10 text-orange-700 dark:text-orange-400 truncate max-w-[160px]">
                        From {titleCase(source.name)}
                      </span>
                    )}
                    {kitchen && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded-md font-semibold bg-orange-500/10 text-orange-700 dark:text-orange-400">
                        Kitchen: {kitchen.stock} {titleCase(kitchen.unit)}
                      </span>
                    )}
                    {/* Only a product change still waiting to send is marked; sent ones need no badge. */}
                    {(p as any).sync_status &&
                      (p as any).sync_status !== 'synced' && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1 shrink-0 bg-rose-500/15 text-rose-600 dark:text-rose-300">
                          <span className="w-1 h-1 rounded-full bg-current" />
                          <span>Not sent yet</span>
                        </span>
                      )}
                  </div>
                  <h3 className="text-xs font-bold font-display text-app-text mt-1 truncate">
                    {titleCase(p.name)}
                  </h3>
                  <span className="text-[10px] text-app-text-muted mt-0.5 block">
                    {ingredientsMode ? `Cost ${formatMoney(p.cost)} per ${p.unit}` : `Sells at ${formatMoney(p.price)} per ${p.unit}`}
                  </span>

                  <div className="w-full h-1.5 bg-app-bg border border-app-border rounded-full mt-2.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        p.stock === 0
                          ? 'bg-red-500'
                          : isLow
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col items-end shrink-0 gap-1.5">
                  {p.madeToOrder ? (
                    <div className="text-right text-sm font-semibold text-app-text">Made to order</div>
                  ) : (
                  <div className="text-right">
                    <span className="block text-[10px] text-app-text-muted font-medium">In stock</span>
                    <span
                      className={`text-sm font-semibold ${
                        isLow ? 'text-amber-500' : 'text-app-text'
                      }`}
                    >
                      {stockInPacks(p.stock, p.packs ?? [], titleCase(p.unit))}
                    </span>
                    <span className="text-[10px] text-app-text-muted font-medium">
                      {' '}
                      / warn at {p.minStock}
                    </span>
                  </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    {canEditProduct && (
                      <button
                        onClick={() => startEditProduct(p)}
                        className="p-1.5 hover:bg-amber-500/10 text-slate-400 hover:text-amber-500 border border-transparent hover:border-amber-500/20 rounded-lg transition shrink-0 cursor-pointer"
                        title="Edit Product Details"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {canDeleteProduct && (
                      <button
                        disabled={isDeletingProduct}
                        onClick={() => removeProduct(p)}
                        className="p-1.5 hover:bg-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed text-slate-400 hover:text-red-500 border border-transparent hover:border-red-500/20 rounded-lg transition shrink-0 cursor-pointer"
                        title="Delete Product"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {canMoveThis && (
                      <button
                        onClick={() => setMoveSheet(ingredientsMode ? { direction: 'out', ingredient: p } : { direction: 'in', product: p })}
                        className="p-1.5 hover:bg-orange-500/10 text-slate-400 hover:text-orange-600 border border-transparent hover:border-orange-500/20 rounded-lg transition shrink-0 cursor-pointer"
                        title={ingredientsMode ? 'Move back to the product' : 'Move to ingredients'}
                      >
                        <ArrowLeftRight size={13} />
                      </button>
                    )}
                    {canAdjustStock && (
                      <button
                        onClick={() => startAdjust(p)}
                        className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 border border-amber-500/25 rounded-lg text-[10px] font-semibold transition flex items-center gap-1 cursor-pointer"
                      >
                        <span>Adjust</span>
                      </button>
                    )}
                  </div>
                </div>
              </SwipeRow>
            );
          })}
        </div>

        {/* Stock changes now have their own screen */}
        {canViewHistory && (
          <button
            onClick={() => useUiStore.getState().setActiveTab('stock-history')}
            className="mt-2 w-full flex items-center gap-3 p-3.5 bg-app-card rounded-2xl text-left cursor-pointer"
          >
            <span className="grid place-items-center size-9 rounded-full bg-amber-500/10 text-amber-500 shrink-0">
              <History size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-app-text">
                Stock history
              </span>
              <span className="block text-xs text-app-text-muted truncate">
                See {safeAdjustments.length}{' '}
                {safeAdjustments.length === 1 ? 'change' : 'changes'} to stock.
              </span>
            </span>
            <ChevronRight size={18} className="text-app-text-muted shrink-0" />
          </button>
        )}
      </div>

      {ingredientSheet && (
        <IngredientSheet
          ingredient={ingredientSheet.ingredient}
          from={ingredientSheet.ingredient?.ingredientOf ? safeProducts.find((x) => x.id === ingredientSheet.ingredient!.ingredientOf) : null}
          businessId={activeBusinessId}
          onClose={() => setIngredientSheet(null)}
          onSaved={(msg) => { setIngredientSheet(null); showToast('Saved', msg, undefined, 'success'); }}
        />
      )}
      {moveSheet && (
        <MoveStockSheet
          direction={moveSheet.direction}
          product={moveSheet.product}
          ingredient={moveSheet.ingredient}
          products={safeProducts}
          onClose={() => setMoveSheet(null)}
          onDone={(msg) => { setMoveSheet(null); showToast('Stock moved', msg, undefined, 'success'); }}
        />
      )}

      {/* ADJUST STOCK: bottom sheet on phones, centred card on computers */}
      {isAdjusting && selectedProduct && (
        <FormSheet
          title="Adjust stock"
          subtitle={`${selectedProduct.name}   ${showCode(selectedProduct.sku)}`}
          onClose={() => setIsAdjusting(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsAdjusting(false)}
                className={secondaryBtn}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAdjustStock}
                disabled={isAdjustingStock}
                className={`${primaryBtn} flex-1 sm:flex-none`}
              >
                {isAdjustingStock ? (
                  <>
                    <Loader size="inline" px={14} />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <SlidersHorizontal size={14} /> Save change
                  </span>
                )}
              </button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-app-text-muted">
                What happened
              </label>
              <div className="grid grid-cols-2 gap-2 bg-app-bg p-1 rounded-xl border border-app-border">
                <button
                  onClick={() => setAdjustmentType('Restock')}
                  disabled={!canRestockBought}
                  title={canRestockBought ? 'Stock that arrived from a supplier' : "Your role can't restock. Ask the owner."}
                  className={`disabled:opacity-40 disabled:cursor-not-allowed py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                    adjustmentType === 'Restock'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-app-text-muted'
                  }`}
                >
                  <Plus size={12} />
                  <span>Restock from supplier (+)</span>
                </button>
                <button
                  onClick={() => setAdjustmentType('Damage')}
                  className={`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                    adjustmentType === 'Damage'
                      ? 'bg-red-500 text-white shadow'
                      : 'text-app-text-muted'
                  }`}
                >
                  <Minus size={12} />
                  <span>Damage (−)</span>
                </button>
              </div>
            </div>
            {!!selectedProduct.packs?.length && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-app-text-muted">Count in</label>
                <Segmented
                  size="sm"
                  ariaLabel="Count in pieces or packs"
                  value={adjustPackId}
                  onChange={(v) => { setAdjustPackId(v); if (v) setAdjustQty(Math.max(1, Math.round(adjustQty))); }}
                  options={[{ id: '', label: titleCase(selectedProduct.unit || 'Piece') }, ...selectedProduct.packs.slice(0, 4).map((k) => ({ id: k.id, label: packLabel(k) }))]}
                />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-app-text-muted">
                {adjustPack ? `How many ${adjustPack.name}` : 'How many'}
              </label>
              <div className="flex items-center justify-between bg-app-bg rounded-2xl p-2 border border-app-border">
                <button
                  type="button"
                  onClick={() =>
                    setAdjustQty(
                      Math.max(0.5, Math.round((adjustQty - 0.5) * 10) / 10),
                    )
                  }
                  className="w-10 h-10 bg-app-card border border-app-border rounded-xl flex items-center justify-center font-bold text-app-text shadow-xs cursor-pointer"
                >
                  -
                </button>
                <NumberInput
                  decimals={QTY_DECIMALS}
                  value={adjustQty === 0 ? '' : adjustQty}
                  placeholder="0.0"
                  onChange={(v) => {
                    const val = v == null ? '' : String(v);
                    setAdjustQty(val === '' ? 0 : parseFloat(val) || 0);
                  }}
                  onBlur={() => {
                    if (adjustQty <= 0) setAdjustQty(0.5);
                  }}
                  className="font-bold text-lg text-app-text w-24 bg-transparent outline-none border-none focus:outline-none"
                  inputClassName="text-center"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAdjustQty(Math.round((adjustQty + 0.5) * 10) / 10)
                  }
                  className="w-10 h-10 bg-app-card border border-app-border rounded-xl flex items-center justify-center font-bold text-app-text shadow-xs cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
            <div className="bg-app-bg p-3 border border-app-border rounded-xl flex flex-col gap-1.5 text-xs">
              <div className="flex justify-between">
                <span>Now</span>
                <span className="font-bold">
                  {stockInPacks(selectedProduct.stock, selectedProduct.packs ?? [], selectedProduct.unit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Change</span>
                <span
                  className={`font-bold ${
                    adjustmentType === 'Damage'
                      ? 'text-red-500'
                      : 'text-emerald-500'
                  }`}
                >
                  {adjustmentType === 'Damage' ? '-' : '+'}
                  {formatQty(adjustPieces)} {selectedProduct.unit}
                </span>
              </div>
              <div className="h-[1px] bg-app-border/40 my-0.5" />
              <div className="flex justify-between font-bold">
                <span>After</span>
                <span className="text-emerald-500">
                  {adjustmentType === 'Damage'
                    ? Math.max(0, roundQty(selectedProduct.stock - adjustPieces))
                    : roundQty(selectedProduct.stock + adjustPieces)}{' '}
                  {selectedProduct.unit}
                </span>
              </div>
            </div>
            {adjustmentType === 'Restock' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-app-text-muted">Supplier</label>
                  <SearchableDropdown
                    items={[
                      { id: NEW_SUPPLIER, label: 'Someone else (type the name)' },
                      ...suppliers.map((x) => ({ id: x.id, label: x.name, sublabel: x.phone || undefined })),
                    ]}
                    selectedValue={supplierId}
                    onChange={setSupplierId}
                    placeholder="Choose the supplier"
                    searchPlaceholder="Search suppliers"
                  />
                  {supplierId === NEW_SUPPLIER && (
                    <TextInput
                      placeholder="Supplier's name, e.g. Milk supplier"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-app-text-muted">
                    Cost of one {selectedProduct.unit || 'unit'}
                  </label>
                  <NumberInput
                    prefix="KSh"
                    decimals={2}
                    value={unitCost === 0 ? '' : unitCost}
                    placeholder="0.00"
                    onChange={(v) => setUnitCost(v ?? 0)}
                  />
                  {roundMoney(unitCost) !== roundMoney(selectedProduct.cost) && unitCost > 0 && (
                    <Switch
                      checked={saveAsCost}
                      onChange={setSaveAsCost}
                      label={`Make ${formatMoney(unitCost)} the cost price`}
                      description={`Now ${formatMoney(selectedProduct.cost)}`}
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold text-app-text-muted">Paid how</label>
                  <Segmented<PaidHow>
                    size="sm"
                    ariaLabel="Paid how"
                    value={paidHow}
                    onChange={setPaidHow}
                    options={[
                      ...(hasBuying ? [{ id: 'owed' as PaidHow, label: 'Not paid yet' }] : []),
                      ...payMethods.map((m) => ({ id: m as PaidHow, label: m })),
                    ]}
                  />
                  {paidHow !== 'owed' && (
                    <TextInput
                      placeholder={paidHow === 'Cash' ? 'Receipt number (optional)' : 'Payment code (optional)'}
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                    />
                  )}
                </div>
                <div className="bg-app-bg p-3 border border-app-border rounded-xl flex justify-between text-xs font-bold">
                  <span>{paidHow === 'owed' ? 'Owed to the supplier' : `Paid by ${paidHow}`}</span>
                  <span className="tabular-nums">{formatMoney(restockTotal)}</span>
                </div>
              </>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-app-text-muted">
                {adjustmentType === 'Restock' ? 'Note' : 'Reason'}
              </label>
              <TextInput
                placeholder={adjustmentType === 'Restock' ? 'e.g. Morning delivery' : 'e.g. 2 spilt'}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
        </FormSheet>
      )}

      {showingCodes && (
        <ProductCodesSheet
          products={safeProducts}
          companyName={companyName}
          onGiveCodes={canEditProduct ? giveCodes : undefined}
          onClose={() => setShowingCodes(false)}
        />
      )}

      {/* ADD PRODUCT DRAWER OVERLAY */}
      <SheetLayer>
        <AnimatePresence>
          {isAddingProduct && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsAddingProduct(false)}
                className="absolute inset-0 bg-black/50 z-40"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="absolute bottom-0 left-0 right-0 h-[92%] bg-app-card rounded-t-[32px] border-t border-app-border shadow-2xl p-5 flex flex-col z-50 overflow-hidden"
              >
                <div className="w-12 h-1 bg-app-border rounded-full mx-auto mb-4 shrink-0" />
                <div className="flex items-center justify-between shrink-0 mb-2">
                  <div>
                    <h3 className="text-sm font-semibold font-display text-app-text">
                      Add product
                    </h3>
                    <p className="text-[10px] text-app-text-muted font-bold">
                      Name, prices and stock
                    </p>
                  </div>
                  <button
                    onClick={() => setIsAddingProduct(false)}
                    className="px-3 py-1 bg-app-bg border border-app-border text-app-text font-bold rounded-lg text-xs cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="h-[1px] bg-app-border mb-3 shrink-0" />

                <form
                  onSubmit={handleSubmit}
                  className="flex-1 overflow-y-auto pr-1 flex flex-col gap-3.5 pb-nav text-xs font-medium"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-[10px] font-bold text-app-text-muted">
                      Product name *
                      <TextInput size="sm" name="name" placeholder="e.g. Sugar 1 kg" value={values.name} onChange={handleChange} invalid={!!errors.name} />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-app-text-muted">Category *</span>
                      <SearchableDropdown
                        items={safeCategories.map((c) => ({ id: c, label: c }))}
                        selectedValue={values.category}
                        onChange={(val) => handleCategoryChange(val as ProductCategory)}
                        placeholder="Select category..."
                      />
                      {errors.category && <span role="alert" className="text-[11px] font-semibold text-red-600">{errors.category}</span>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <CodeBox sku={values.sku} />
                    <label className="flex flex-col gap-1 text-[10px] font-bold text-app-text-muted">
                      Sold by *
                      <UnitInput value={values.unit} onChange={(unit) => handleCustomChange('unit', unit)} placeholder="kg, L, piece..." />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Selling price (KSh) *
                      </label>
                      <NumberInput
                        name="price"
                        value={values.price === 0 ? '' : values.price}
                        onChange={(v) => handleCustomChange('price', v ?? '')}
                        size="sm"
                        invalid={!!errors.price}
                      />
                      <span className="text-[10px] text-app-text-muted">What the customer pays</span>
                      {errors.price && <span role="alert" className="text-[11px] font-semibold text-red-600">{errors.price}</span>}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Buying cost (KSh)
                      </label>
                      <NumberInput
                        name="cost"
                        value={values.cost === 0 ? '' : values.cost}
                        onChange={(v) => handleCustomChange('cost', v ?? '')}
                        size="sm"
                        invalid={!!errors.cost}
                      />
                      <span className="text-[10px] text-app-text-muted">What you paid for one</span>
                      {errors.cost && <span role="alert" className="text-[11px] font-semibold text-red-600">{errors.cost}</span>}
                    </div>
                  </div>
                  <ProductVatFields
                    vatType={values.vatType}
                    onVatType={(t) => handleCustomChange('vatType', t)}
                    includesVat={values.priceIncludesVat}
                    onIncludesVat={(on) => handleCustomChange('priceIncludesVat', on)}
                    price={Number(values.price) || 0}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Low-stock warning at *
                      </label>
                      <NumberInput
                        decimals={QTY_DECIMALS}
                        name="minStock"
                        value={values.minStock === 0 ? '' : values.minStock}
                        onChange={(v) =>
                          handleCustomChange('minStock', v ?? '')
                        }
                        size="sm"
                        invalid={!!errors.minStock}
                      />
                      <span className="text-[10px] text-app-text-muted">Warns you when stock falls this low</span>
                      {errors.minStock && <span role="alert" className="text-[11px] font-semibold text-red-600">{errors.minStock}</span>}
                    </div>
                    <div className="flex flex-col gap-1 rounded-lg border border-app-border bg-app-bg px-3 py-2">
                      <span className="text-[10px] font-bold text-app-text-muted">Stock</span>
                      <span className="text-xs text-app-text">Starts at 0. After saving, Adjust stock, then Restock.</span>
                    </div>
                  </div>

                  <ProductSaleSwitches
                    soldToCustomers={values.soldToCustomers}
                    madeToOrder={values.madeToOrder}
                    stock={0}
                    onChange={(n) => setValues({ ...values, ...n })}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex items-center gap-3 mt-2">
                      {/* The Custom Switch Container */}
                      <Switch
                        checked={values.perishable}
                        onChange={() =>
                          setValues({
                            ...values,
                            perishable: !values.perishable,
                          })
                        }
                        ariaLabel="Perishable"
                      />

                      {/* Interactive Label */}
                      <label
                        className="text-[10px] font-bold text-app-text-muted cursor-pointer select-none"
                        onClick={() =>
                          setValues({
                            ...values,
                            perishable: !values.perishable,
                          })
                        }
                      >
                        Perishable Product
                      </label>
                    </div>
                    {values.perishable && (
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-app-text-muted">
                          Shelf Life (Days) *
                        </label>
                        <NumberInput
                          name="expiryDays"
                          value={
                            values.expiryDays === 0 ? '' : values.expiryDays
                          }
                          onChange={(v) =>
                            handleCustomChange('expiryDays', v ?? '')
                          }
                          size="sm"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold text-app-text-muted">
                      Description / Notes
                    </label>
                    <textarea
                      name="description"
                      rows={2}
                      placeholder="Describe catalog specifications..."
                      value={values.description}
                      onChange={handleChange}
                      className="bg-app-bg border border-app-border rounded-xl px-3 py-2 text-xs text-app-text focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-app-text-muted">
                      Product Image
                    </label>
                    <div className="flex items-center gap-3 bg-app-bg border border-app-border rounded-xl p-2">
                      <img
                        src={productImage}
                        alt="Product Preview"
                        className="w-12 h-12 rounded-lg object-cover border border-app-border"
                      />
                      <UnifiedUploader
                        allowedTypes={['image']}
                        buttonText="Upload Image"
                        onUploadSuccess={(url) => setProductImage(url)}
                        bucketName="product-images"
                      />
                    </div>
                  </div>
                </form>

                <div className="absolute bottom-0 left-0 right-0 p-4 pb-[calc(1rem+var(--inset-bottom))] border-t border-app-border bg-app-card flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsAddingProduct(false)}
                    className="px-4 py-2.5 border border-app-border rounded-xl text-xs font-bold text-app-text hover:bg-app-bg transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmit}
                    className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold rounded-xl text-xs flex items-center justify-center gap-1 shadow cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader size="inline" px={13} />
                        <span className="whitespace-nowrap">Adding…</span>
                      </>
                    ) : (
                      <>
                        <Plus size={13} />
                        <span className="whitespace-nowrap">Add product</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </SheetLayer>

      {/* CATEGORY DRAWER COMPONENT MAP */}
      <SheetLayer>
        <AnimatePresence>
          {isManagingCategories && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsManagingCategories(false)}
                className="absolute inset-0 bg-black/50 z-40"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="absolute bottom-0 left-0 right-0 h-[85%] bg-app-card rounded-t-[32px] border-t border-app-border shadow-2xl p-5 pb-[calc(1.25rem+var(--inset-bottom))] flex flex-col z-50 overflow-hidden"
              >
                <div className="w-12 h-1 bg-app-border rounded-full mx-auto mb-4 shrink-0" />
                <div className="flex items-center justify-between shrink-0 mb-2">
                  <div>
                    <h3 className="text-sm font-semibold font-display text-app-text">
                      Manage Categories
                    </h3>
                  </div>
                  <button
                    onClick={() => setIsManagingCategories(false)}
                    className="px-3 py-1 bg-app-bg border border-app-border text-app-text font-bold rounded-lg text-xs"
                  >
                    Close
                  </button>
                </div>
                <div className="h-[1px] bg-app-border mb-4 shrink-0" />
                <form
                  className="flex gap-2 mb-4 shrink-0"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCategoryName.trim()) return;
                    if (await addCategory(newCategoryName.trim()))
                      setNewCategoryName('');
                  }}
                >
                  <TextInput
                    size="sm"
                    className="flex-1 min-w-0"
                    placeholder="New category name"
                    aria-label="New category name"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-500 text-slate-950 font-semibold rounded-xl text-xs hover:bg-amber-600 transition"
                  >
                    Create
                  </button>
                </form>
                <div className="flex-1 overflow-y-auto flex flex-col gap-2 pb-16">
                  {safeCategories.map((cat) => {
                    const inUse = safeProducts.filter((p) => p.category === cat).length;
                    return (
                    <div
                      key={cat}
                      className="bg-app-bg border border-app-border rounded-xl p-2.5 flex items-center justify-between text-xs font-bold text-app-text"
                    >
                      {renamingCategory === cat ? (
                        <form
                          className="flex flex-1 gap-2"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const next = renameValue.trim();
                            if (!next || next === cat) {
                              setRenamingCategory(null);
                              return;
                            }
                            try {
                              await updateCategory(cat, next);
                              setRenamingCategory(null);
                            } catch (err) {
                              showToast(
                                'Could not rename',
                                toUserMessage(err, 'Please try again.'),
                                undefined,
                                'error',
                              );
                            }
                          }}
                        >
                          <TextInput
                            autoFocus
                            size="sm"
                            className="flex-1 min-w-0"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingCategory(null);
                            }}
                            aria-label={`New name for ${cat}`}
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 bg-amber-500 text-slate-950 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingCategory(null)}
                            aria-label="Cancel"
                            className="p-1 text-slate-400 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </form>
                      ) : (
                        <>
                          <span className="flex-1 min-w-0 truncate">{titleCase(cat)}</span>
                          <span className="text-[11px] font-normal text-app-text-muted mr-1 shrink-0">
                            {inUse === 0 ? 'No products' : `${inUse} product${inUse === 1 ? '' : 's'}`}
                          </span>
                          <button
                            type="button"
                            aria-label={`Rename ${cat}`}
                            onClick={() => {
                              setRenamingCategory(cat);
                              setRenameValue(titleCase(cat));
                            }}
                            className="p-1.5 text-slate-400 hover:text-amber-500 cursor-pointer"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${cat}`}
                            title={inUse ? 'Move its products to another category first' : 'Delete'}
                            onClick={async () => {
                              if (inUse) {
                                showToast(
                                  'Still in use',
                                  `${inUse} product${inUse === 1 ? ' is' : 's are'} in ${titleCase(cat)}. Move them to another category first.`,
                                  undefined,
                                  'info',
                                );
                                return;
                              }
                              const ok = await appDialog.confirm({
                                title: `Delete ${titleCase(cat)}?`,
                                confirmLabel: 'Delete',
                                destructive: true,
                              });
                              if (!ok) return;
                              if (await deleteCategory(cat)) {
                                if (renamingCategory === cat) setRenamingCategory(null);
                                showToast('Deleted', `${titleCase(cat)} is gone.`, undefined, 'success');
                              }
                            }}
                            className={`p-1.5 cursor-pointer ${inUse ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400 hover:text-rose-500'}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                    );
                  })}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </SheetLayer>

      {/* EDIT DETAILED PRODUCT DRAWER OVERLAY */}
      <SheetLayer>
        <AnimatePresence>
          {isEditingProduct && editingProduct && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsEditingProduct(false)}
                className="absolute inset-0 bg-black/50 z-40"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="absolute bottom-0 left-0 right-0 h-[92%] bg-app-card rounded-t-[32px] border-t border-app-border shadow-2xl p-5 flex flex-col z-50 overflow-hidden"
              >
                <div className="w-12 h-1 bg-app-border rounded-full mx-auto mb-4 shrink-0" />
                <div className="flex items-center justify-between shrink-0 mb-2">
                  <div>
                    <h3 className="text-sm font-semibold font-display text-app-text">
                      Edit Product Details
                    </h3>
                  </div>
                  <button
                    onClick={() => setIsEditingProduct(false)}
                    className="px-3 py-1 bg-app-bg border border-app-border text-app-text font-bold rounded-lg text-xs"
                  >
                    Close
                  </button>
                </div>
                <div className="h-[1px] bg-app-border mb-3 shrink-0" />

                <form
                  onSubmit={handleSaveProductEdit}
                  className="flex-1 overflow-y-auto pr-1 flex flex-col gap-3.5 pb-nav text-xs font-medium"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-[10px] font-bold text-app-text-muted">
                      Product name *
                      <TextInput size="sm" value={editValues.name} onChange={(e) => setEditValues({ ...editValues, name: e.target.value })} />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-app-text-muted">Category *</span>
                      <SearchableDropdown
                        items={safeCategories.map((c) => ({ id: c, label: c }))}
                        selectedValue={editValues.category}
                        onChange={(category) => setEditValues({
                          ...editValues,
                          category,
                          sku: editingProduct ? skuAfterEdit({ companyName, product: editingProduct, category, products: safeProducts }) : editValues.sku,
                        })}
                        placeholder="Select category..."
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <CodeBox sku={editValues.sku} />
                    <label className="flex flex-col gap-1 text-[10px] font-bold text-app-text-muted">
                      Sold by *
                      <UnitInput value={editValues.unit} onChange={(unit) => setEditValues({ ...editValues, unit })} />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Selling price (KSh) *
                      </label>
                      <NumberInput
                        invalid={!!editErrors.price}
                        value={editValues.price === 0 ? '' : editValues.price}
                        onChange={(v) =>
                          setEditValues({
                            ...editValues,
                            price: v ?? 0,
                          })
                        }
                        size="sm"
                      />
                      <span className="text-[10px] text-app-text-muted">What the customer pays</span>
                      {editErrors.price && <span role="alert" className="text-[11px] font-semibold text-red-600">{editErrors.price}</span>}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Buying cost (KSh) *
                      </label>
                      <NumberInput
                        invalid={!!editErrors.cost}
                        value={editValues.cost === 0 ? '' : editValues.cost}
                        onChange={(v) =>
                          setEditValues({
                            ...editValues,
                            cost: v ?? 0,
                          })
                        }
                        size="sm"
                      />
                      <span className="text-[10px] text-app-text-muted">What you paid for one</span>
                      {editErrors.cost && <span role="alert" className="text-[11px] font-semibold text-red-600">{editErrors.cost}</span>}
                    </div>
                  </div>
                  <ProductVatFields
                    vatType={editValues.vatType}
                    onVatType={(t) => setEditValues({ ...editValues, vatType: t })}
                    includesVat={editValues.priceIncludesVat}
                    onIncludesVat={(on) => setEditValues({ ...editValues, priceIncludesVat: on })}
                    price={editValues.price}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-app-text-muted">
                        Stock you have now
                      </span>
                      <div className="flex items-center gap-1.5 bg-app-bg border border-app-border rounded-xl pl-3 pr-1 py-1 text-xs text-app-text min-w-0">
                        <span className="flex-1 min-w-0 truncate tabular-nums py-1">
                          {products.find((x) => x.id === editingProduct.id)
                            ?.stock ?? editingProduct.stock}{' '}
                          {titleCase(editingProduct.unit)}
                        </span>
                        {canAdjustStock && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingProduct(false);
                              setSelectedProduct(editingProduct);
                              setIsAdjusting(true);
                              setAdjustPackId('');
                            }}
                            title="Adjust stock (logged in Stock history)"
                            aria-label="Adjust stock"
                            className="shrink-0 p-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
                          >
                            <SlidersHorizontal size={14} />
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] text-app-text-muted">Only changed through Adjust stock. All logged.</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-app-text-muted">
                        Low-stock warning at *
                      </label>
                      <NumberInput
                        decimals={QTY_DECIMALS}
                        invalid={!!editErrors.minStock}
                        value={
                          editValues.minStock === 0 ? '' : editValues.minStock
                        }
                        onChange={(v) =>
                          setEditValues({
                            ...editValues,
                            minStock: v ?? 0,
                          })
                        }
                        size="sm"
                      />
                      <span className="text-[10px] text-app-text-muted">Warns you when stock falls this low</span>
                      {editErrors.minStock && <span role="alert" className="text-[11px] font-semibold text-red-600">{editErrors.minStock}</span>}
                    </div>
                  </div>

                  <ProductSaleSwitches
                    soldToCustomers={editValues.soldToCustomers}
                    madeToOrder={editValues.madeToOrder}
                    stock={editingProduct?.madeToOrder ? 0 : Number(editingProduct?.stock) || 0}
                    unit={editingProduct?.unit}
                    onChange={(n) => setEditValues({ ...editValues, ...n })}
                  />

                  {editingProduct && editValues.soldToCustomers && !editValues.madeToOrder && (
                    <PacksEditor
                      productId={editingProduct.id}
                      unit={editingProduct.unit}
                      piecePrice={Number(editingProduct.price) || 0}
                      onChange={(packs) => rememberPacks(editingProduct.id, packs)}
                    />
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex items-center gap-3 mt-2">
                      {/* The Custom Switch Container */}
                      <Switch
                        checked={editValues.perishable}
                        onChange={() =>
                          setEditValues({
                            ...editValues,
                            perishable: !editValues.perishable,
                          })
                        }
                        ariaLabel="Perishable"
                      />

                      {/* Interactive Label */}
                      <label
                        className="text-[10px] font-bold text-app-text-muted cursor-pointer select-none"
                        onClick={() =>
                          setEditValues({
                            ...editValues,
                            perishable: !editValues.perishable,
                          })
                        }
                      >
                        Perishable Product
                      </label>
                    </div>

                    {editValues.perishable && (
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-app-text-muted">
                          Shelf Life (Days) *
                        </label>
                        <NumberInput
                          name="edit-expiryDays"
                          value={
                            editValues.expiryDays === 0
                              ? ''
                              : editValues.expiryDays
                          }
                          onChange={(v) =>
                            setEditValues({
                              ...editValues,
                              expiryDays: v ?? 0,
                            })
                          }
                          size="sm"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold text-app-text-muted">
                      Description / Notes
                    </label>
                    <textarea
                      value={editValues.description}
                      onChange={(e) =>
                        setEditValues({
                          ...editValues,
                          description: e.target.value,
                        })
                      }
                      rows={2}
                      placeholder="Describe catalog specifications..."
                      className="bg-app-bg border border-app-border rounded-xl px-3 py-2 text-xs text-app-text focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-app-text-muted">
                      Product Image
                    </label>
                    <div className="flex items-center gap-3 bg-app-bg border border-app-border rounded-xl p-2">
                      <img
                        src={editProductImage}
                        alt="Product Preview"
                        className="w-12 h-12 rounded-lg object-cover border border-app-border"
                      />
                      <UnifiedUploader
                        allowedTypes={['image']}
                        buttonText="Change Image"
                        onUploadSuccess={(url) => setEditProductImage(url)}
                        bucketName="product-images"
                      />
                    </div>
                  </div>
                </form>

                <div className="absolute bottom-0 left-0 right-0 p-4 pb-[calc(1rem+var(--inset-bottom))] border-t border-app-border bg-app-card flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsEditingProduct(false)}
                    className="px-4 py-2.5 border border-app-border rounded-xl text-xs font-bold text-app-text hover:bg-app-bg transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingEdit}
                    onClick={handleSaveProductEdit}
                    className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold rounded-xl text-xs flex items-center justify-center gap-1 shadow cursor-pointer"
                  >
                    {isSavingEdit ? (
                      <>
                        <Loader size="inline" px={13} />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save size={13} />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </SheetLayer>

      {/* FIXED TOAST BANNER SUCCESS POPUP */}
      <AnimatePresence>
        {successMsg && (
          <div className="absolute bottom-(--mobile-nav-space) md:bottom-6 left-1/2 transform -translate-x-1/2 bg-emerald-500 text-white px-4 py-2 rounded-full flex items-center gap-1.5 shadow-lg z-50 text-xs font-bold">
            <CheckCircle2 size={14} />
            <span>Products saved</span>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
