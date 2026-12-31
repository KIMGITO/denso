// Suppliers, purchases, business assets, stored files and the audit log, read and written
// straight to the database. Row rules there decide who may do what (see
// 20261105014_role_enforcement.sql and 20261116001_suppliers_purchases_assets_files_audit.sql);
// the screens only hide buttons a role can't use.
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';
import { joinName, nameParts } from '../utils/personName';
import { ALL_PERMISSIONS, type PermissionCode } from '../utils/permissions';
import { formatMoney } from '../utils/money';

// ---------------------------------------------------------------- Suppliers

export interface Supplier {
  id: string;
  /** The contact person, "First Last" (kept by the database from the parts). */
  name: string;
  firstName: string;
  lastName: string;
  company: string;
  phone: string;
  email: string;
  productSupplied: string;
  notes: string;
  /** How they get paid; kept by the supplier in their portal (read-only here). */
  pay?: { kraPin: string; mpesaPaybill: string; mpesaAccount: string; mpesaTill: string; bankName: string; bankAccount: string; updatedBySupplierAt: string | null };
}

export type SupplierDraft = Omit<Supplier, 'id'>;

const toSupplier = (r: any): Supplier => ({
  id: r.id,
  name: r.name || '',
  ...nameParts(r),
  company: r.company || '',
  phone: r.phone || '',
  email: r.email || '',
  productSupplied: r.product_supplied || '',
  notes: r.notes || '',
  pay: {
    kraPin: r.kra_pin || '', mpesaPaybill: r.mpesa_paybill || '', mpesaAccount: r.mpesa_account || '', mpesaTill: r.mpesa_till || '',
    bankName: r.bank_name || '', bankAccount: r.bank_account || '', updatedBySupplierAt: r.details_updated_by_supplier_at || null,
  },
});

export async function listSuppliers(businessId: string): Promise<Supplier[]> {
  const { data, error } = await getSupabase()
    .from('suppliers')
    .select('id, name, first_name, last_name, company, phone, email, product_supplied, notes, kra_pin, mpesa_paybill, mpesa_account, mpesa_till, bank_name, bank_account, details_updated_by_supplier_at')
    .eq('business_id', toUuid(businessId))
    .is('deleted_at', null)
    .order('name');
  if (error) throw error;
  return (data || []).map(toSupplier);
}

export async function saveSupplier(businessId: string, draft: SupplierDraft, id?: string, staffName = 'staff'): Promise<string> {
  const row = {
    name: joinName(draft.firstName, draft.lastName) || draft.name.trim(),
    first_name: draft.firstName.trim() || null,
    last_name: draft.firstName.trim() ? draft.lastName.trim() || null : null,
    company: draft.company.trim() || null,
    phone: draft.phone.trim(),
    email: draft.email.trim() || null,
    product_supplied: draft.productSupplied.trim(),
    notes: draft.notes.trim() || null,
    last_modified_by: staffName,
  };
  const db = getSupabase().from('suppliers');
  if (id) {
    const { error } = await db.update(row).eq('id', id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await db.insert({ ...row, business_id: toUuid(businessId) }).select('id').single();
  if (error) throw error;
  return String(data.id);
}

/** Soft delete: past purchases keep the supplier's name. */
export async function removeSupplier(id: string, staffName = 'staff') {
  const { error } = await getSupabase()
    .from('suppliers')
    .update({ deleted_at: new Date().toISOString(), last_modified_by: staffName })
    .eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------- Purchases

export type PurchaseStatus = 'Pending' | 'RFQ' | 'Awaiting approval' | 'Ordered' | 'Part received' | 'Received' | 'Cancelled';
export const PURCHASE_STATUSES: PurchaseStatus[] = ['Pending', 'RFQ', 'Awaiting approval', 'Ordered', 'Part received', 'Received', 'Cancelled'];
/** Still to finish: not yet ordered, waiting, or not everything has arrived. */
export const OPEN_PURCHASE: PurchaseStatus[] = ['Pending', 'RFQ', 'Awaiting approval', 'Ordered', 'Part received'];

export interface PurchaseLine {
  id?: string;
  productId: string | null;
  name: string;
  quantity: number;
  unit: string;
  /** Price per unit. */
  price: number;
  /** Arrived in good order so far (receiving in parts). */
  received?: number;
  /** Arrived damaged so far; not in stock. */
  damaged?: number;
  /** Central buying: the branch this line is for (null = this branch). */
  forBusinessId?: string | null;
  forBranchName?: string;
  /** Bought as this pack (Box of 100): quantity counts boxes and price is per box; receiving adds
   *  quantity x size pieces at price / size each (20261231090). */
  packId?: string | null;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string | null;
  supplierName: string;
  reference: string;
  status: PurchaseStatus;
  total: number;
  date: string;
  notes: string;
  createdBy: string;
  receivedAt: string | null;
  receivedBy: string | null;
  requestedByUserId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectedBy: string | null;
  rejectReason: string | null;
  orderedAt: string | null;
  closedNote: string | null;
  /** The supplier confirmed in their portal, with the day they will deliver. */
  supplierConfirmedAt?: string | null;
  supplierExpectedDate?: string | null;
  supplierNote?: string | null;
  lines: PurchaseLine[];
}

/** The number shown for a purchase until one is typed: PO- and the first 8 of its id. */
export const purchaseRef = (p: { id: string; reference?: string }) =>
  p.reference || `PO-${p.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

export const lineTotal = (lines: PurchaseLine[]) =>
  Math.round(lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.price) || 0), 0) * 100) / 100;

export async function listPurchases(businessId: string, limit = 300): Promise<PurchaseOrder[]> {
  const { data, error } = await getSupabase()
    .from('purchases')
    .select('id, supplier_id, supplier_name, reference_number, status, total_amount, date, notes, created_by, received_at, received_by, requested_by_user_id, approved_by, approved_at, rejected_by, reject_reason, ordered_at, closed_note, supplier_confirmed_at, supplier_expected_date, supplier_note, purchase_items(id, product_id, name, quantity, unit, price, qty_received, qty_damaged, for_business_id, pack_id, created_at)')
    .eq('business_id', toUuid(businessId))
    .order('date', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((r: any) => ({
    id: r.id,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name || '',
    reference: r.reference_number || '',
    status: r.status,
    total: Number(r.total_amount) || 0,
    date: r.date,
    notes: r.notes || '',
    createdBy: r.created_by || '',
    receivedAt: r.received_at,
    receivedBy: r.received_by,
    requestedByUserId: r.requested_by_user_id ?? null,
    approvedBy: r.approved_by ?? null,
    approvedAt: r.approved_at ?? null,
    rejectedBy: r.rejected_by ?? null,
    rejectReason: r.reject_reason ?? null,
    orderedAt: r.ordered_at ?? null,
    closedNote: r.closed_note ?? null,
    supplierConfirmedAt: r.supplier_confirmed_at ?? null,
    supplierExpectedDate: r.supplier_expected_date ?? null,
    supplierNote: r.supplier_note ?? null,
    lines: [...(r.purchase_items || [])]
      .sort((a: any, b: any) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
      .map((i: any) => ({
        id: i.id,
        productId: i.product_id,
        name: i.name,
        quantity: Number(i.quantity) || 0,
        unit: i.unit || '',
        price: Number(i.price) || 0,
        received: Number(i.qty_received) || 0,
        damaged: Number(i.qty_damaged) || 0,
        forBusinessId: i.for_business_id ?? null,
        packId: i.pack_id ?? null,
      })),
  }));
}

export interface PurchaseDraft {
  supplierId: string | null;
  supplierName: string;
  reference: string;
  date: string;
  notes: string;
  status: 'Pending' | 'Ordered';
  lines: PurchaseLine[];
}

/**
 * Create a purchase, or rewrite one that hasn't been received. Lines are replaced as a
 * set: they're never edited once received, so there's no history to keep on them.
 * Saved as "Ordered" above the person's approval limit, the database makes it
 * "Awaiting approval"; the status it ended up with is returned.
 */
export async function savePurchase(businessId: string, draft: PurchaseDraft, staffName: string, id?: string): Promise<{ id: string; status: PurchaseStatus }> {
  const db = getSupabase();
  const lines = draft.lines.filter((l) => l.name.trim() && Number(l.quantity) > 0);
  const head = {
    supplier_id: draft.supplierId,
    supplier_name: draft.supplierName.trim(),
    reference_number: draft.reference.trim() || null,
    date: draft.date,
    notes: draft.notes.trim() || null,
    status: draft.status,
    total_amount: lineTotal(lines),
  };
  let purchaseId = id;
  if (id) {
    const { error } = await db.from('purchases').update(head).eq('id', id);
    if (error) throw error;
    const { error: delErr } = await db.from('purchase_items').delete().eq('purchase_id', id);
    if (delErr) throw delErr;
  } else {
    const { data, error } = await db
      .from('purchases')
      .insert({ ...head, business_id: toUuid(businessId), created_by: staffName })
      .select('id')
      .single();
    if (error) throw error;
    purchaseId = data.id;
  }
  if (lines.length) {
    const { error } = await db.from('purchase_items').insert(
      lines.map((l) => ({
        purchase_id: purchaseId,
        product_id: l.productId,
        name: l.name.trim(),
        quantity: Number(l.quantity),
        unit: l.unit.trim() || 'pcs',
        price: Number(l.price) || 0,
        for_business_id: l.forBusinessId || null,
        pack_id: l.productId && l.packId ? l.packId : null,
      })),
    );
    if (error) throw error;
  }
  const { data: after } = await db.from('purchases').select('status').eq('id', purchaseId!).maybeSingle();
  return { id: purchaseId!, status: ((after as any)?.status || draft.status) as PurchaseStatus };
}

export async function setPurchaseStatus(id: string, status: 'Pending' | 'Ordered' | 'Cancelled') {
  const { error } = await getSupabase().from('purchases').update({ status }).eq('id', id);
  if (error) throw error;
}

/** Marks it received and adds every line linked to a product to stock. Returns how many lines were stocked. */
export async function receivePurchase(id: string, staffName: string, updateCost: boolean): Promise<number> {
  const { data, error } = await getSupabase().rpc('receive_purchase', {
    p_purchase_id: id,
    p_staff_name: staffName,
    p_update_cost: updateCost,
  });
  if (error) throw error;
  return Number(data) || 0;
}

export async function deletePurchase(id: string) {
  const { error } = await getSupabase().from('purchases').delete().eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------- Assets

export type AssetStatus = 'Active' | 'Under Repair' | 'Disposed' | 'Sold';
export const ASSET_STATUSES: AssetStatus[] = ['Active', 'Under Repair', 'Disposed', 'Sold'];

export interface Asset {
  id: string;
  name: string;
  code: string;
  serialNumber: string;
  value: number;
  status: AssetStatus;
  location: string;
  purchasedOn: string;
  notes: string;
}

export type AssetDraft = Omit<Asset, 'id'>;

export async function listAssets(businessId: string): Promise<Asset[]> {
  const { data, error } = await getSupabase()
    .from('business_assets')
    .select('id, name, code, serial_number, value, status, location, purchased_on, notes')
    .eq('business_id', toUuid(businessId))
    .order('name');
  if (error) throw error;
  return (data || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    code: r.code || '',
    serialNumber: r.serial_number || '',
    value: Number(r.value) || 0,
    status: r.status,
    location: r.location || '',
    purchasedOn: r.purchased_on || '',
    notes: r.notes || '',
  }));
}

export async function saveAsset(businessId: string, draft: AssetDraft, id?: string) {
  const row = {
    name: draft.name.trim(),
    code: draft.code.trim(),
    serial_number: draft.serialNumber.trim() || null,
    value: Number(draft.value) || 0,
    status: draft.status,
    location: draft.location.trim() || null,
    purchased_on: draft.purchasedOn || null,
    notes: draft.notes.trim() || null,
  };
  const db = getSupabase().from('business_assets');
  const { error } = id ? await db.update(row).eq('id', id) : await db.insert({ ...row, business_id: toUuid(businessId) });
  if (error) throw error;
}

export async function deleteAsset(id: string) {
  const { error } = await getSupabase().from('business_assets').delete().eq('id', id);
  if (error) throw error;
}

/** Next free code like AST-004, from the codes already used. */
export function nextAssetCode(assets: Asset[]): string {
  const max = assets.reduce((m, a) => {
    const n = /^AST-(\d+)$/i.exec(a.code)?.[1];
    return n ? Math.max(m, Number(n)) : m;
  }, 0);
  return `AST-${String(max + 1).padStart(3, '0')}`;
}

// ---------------------------------------------------------------- Files

export const FILES_BUCKET = 'business-files';
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** What the bucket accepts; anything else is refused before upload with a clear message. */
export const FILE_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif',
  'application/pdf', 'text/plain', 'text/csv',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
];
export const FILE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.pdf,.txt,.csv,.xls,.xlsx,.doc,.docx,.ppt,.pptx,.zip';

export interface StoredFile {
  id: string;
  name: string;
  size: string;
  sizeBytes: number | null;
  type: string;
  path: string | null;
  uploadedBy: string;
  date: string;
  notes: string;
}

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;

export async function listFiles(businessId: string): Promise<StoredFile[]> {
  const { data, error } = await getSupabase()
    .from('storage_files')
    .select('id, name, size, size_bytes, type, url, storage_path, uploaded_by, date, notes')
    .eq('business_id', toUuid(businessId))
    .order('date', { ascending: false });
  if (error) throw error;
  return (data || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    size: r.size || '',
    sizeBytes: r.size_bytes,
    type: r.type || '',
    path: r.storage_path || null,
    uploadedBy: r.uploaded_by || '',
    date: r.date,
    notes: r.notes || '',
  }));
}

export async function uploadFile(businessId: string, file: File, staffName: string, notes = '') {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is ${formatBytes(file.size)}. Maximum is 20 MB.`);
  if (file.type && !FILE_TYPES.includes(file.type)) {
    throw new Error(`${file.name} can't be stored. Use a photo, PDF or office file.`);
  }
  const db = getSupabase();
  const safe = file.name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, ' ').slice(-120);
  const path = `${toUuid(businessId)}/files/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
  const { error: upErr } = await db.storage.from(FILES_BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) throw upErr;
  const { error } = await db.from('storage_files').insert({
    business_id: toUuid(businessId),
    name: file.name,
    size: formatBytes(file.size),
    size_bytes: file.size,
    type: file.type || 'application/octet-stream',
    url: path,
    storage_path: path,
    uploaded_by: staffName,
    notes: notes.trim() || null,
  });
  if (error) {
    // Don't leave a file nobody can see in the list.
    await db.storage.from(FILES_BUCKET).remove([path]);
    throw error;
  }
}

/** A link that works for a few minutes; the bucket is private. */
export async function fileLink(file: StoredFile, download = false): Promise<string> {
  if (!file.path) throw new Error('Listed before online storage. Nothing to open.');
  const { data, error } = await getSupabase()
    .storage.from(FILES_BUCKET)
    .createSignedUrl(file.path, 300, download ? { download: file.name } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteFile(file: StoredFile) {
  const db = getSupabase();
  if (file.path) {
    const { error } = await db.storage.from(FILES_BUCKET).remove([file.path]);
    if (error) throw error;
  }
  const { error } = await db.from('storage_files').delete().eq('id', file.id);
  if (error) throw error;
}

// ---------------------------------------------------------------- Audit log

export interface AuditEntry {
  id: string;
  action: string;
  table: string;
  recordId: string;
  label: string;
  by: string;
  at: string;
  changes: Record<string, { from: unknown; to: unknown }>;
  details: Record<string, unknown>;
  /** LOG-2026-000123 (20261202001). */
  refNo?: string;
}

/**
 * Which logged changes can be undone from the Audit Log (20261231028), and the permission that edits
 * them (any one). The database checks the same again. Sales, payments, purchases and stock: never.
 */
export const UNDO_PERMISSIONS: Record<string, PermissionCode[]> = {
  products: ['products.update'],
  product_categories: ['products.manage_categories'],
  suppliers: ['suppliers.update', 'suppliers.manage'],
  customers: ['customers.update', 'customers.manage'],
  employees: ['staff.update'],
  business_assets: ['assets.manage'],
  delivery_zones: ['deliveries.delivery_zones', 'deliveries.manage'],
  expense_categories: ['expenses.manage'],
  petty_cash_categories: ['expenses.manage'],
  recipes: ['production.update', 'production.manage'],
};
const UNDO_ACTIONS = new Set(['UPDATE', 'STATUS', 'DELETE', 'RESTORE']);
/** Never put back, as fn_undo_protected (20261231028): identity, stock, balances, points, PIN and role. */
const UNDO_PROTECTED = /^(id|business_id|tenant_id|created_at|updated_at|version|search_vector|sync_status|stock|pin|role|user_id|auth_user_id|ref_no)$|(balance|wallet|points|_total$|total_spent|debt)/;

/** Whether this entry shows Undo (or Bring back), for a role. */
export function canUndo(e: AuditEntry, can: (p: PermissionCode) => boolean): boolean {
  const perms = UNDO_PERMISSIONS[e.table];
  if (!perms || !UNDO_ACTIONS.has(e.action) || !perms.some(can)) return false;
  return Object.keys(e.changes).some((k) => !UNDO_PROTECTED.test(k)) || (e.action === 'DELETE' && !!e.details.before);
}

/** Puts one logged change back, or brings back a removed record. */
export async function undoAuditChange(auditId: string): Promise<void> {
  const { error } = await getSupabase().rpc('undo_audit_change', { p_audit_id: auditId });
  if (error) throw error;
}

export async function listAudit(
  businessId: string,
  opts: { since?: string; table?: string; limit?: number; id?: string } = {},
): Promise<AuditEntry[]> {
  let q = getSupabase()
    .from('audit_logs')
    .select('id, action, table_name, record_id, details, timestamp, ref_no')
    .eq('business_id', toUuid(businessId))
    // Until 20261231041 every "I'm online" beat was logged; they'd fill the list and hide the real changes.
    .is('details->changes->last_seen_at', null)
    .order('timestamp', { ascending: false })
    .limit(opts.limit ?? 300);
  if (opts.since) q = q.gte('timestamp', opts.since);
  if (opts.table) q = q.eq('table_name', opts.table);
  if (opts.id) q = q.eq('id', opts.id);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map((r: any) => {
    const d = (r.details && typeof r.details === 'object' ? r.details : {}) as Record<string, any>;
    return {
      id: r.id,
      action: r.action,
      table: r.table_name || '',
      recordId: r.record_id || '',
      label: String(d.label ?? d.employee_name ?? d.name ?? ''),
      by: String(d.by ?? d.staff_name ?? ''),
      at: r.timestamp,
      changes: (d.changes && typeof d.changes === 'object' ? d.changes : {}) as AuditEntry['changes'],
      details: d,
      refNo: r.ref_no || undefined,
    };
  }).filter(saysSomething);
}

/**
 * Changes made to sales after they were made (amounts, items, customer, note…), by sale id,
 * oldest first. The database writes these itself (20261125001); nobody can skip or edit them.
 */
export async function listSaleEdits(businessId: string, sinceDays = 120): Promise<Map<string, AuditEntry[]>> {
  const since = new Date(Date.now() - sinceDays * 86_400_000).toISOString();
  const entries = await listAudit(businessId, { since, table: 'transactions', limit: 1000 });
  const bySale = new Map<string, AuditEntry[]>();
  for (const e of entries.reverse()) {
    if (e.action === 'CREATE') continue;
    const list = bySale.get(e.recordId) ?? [];
    list.push(e);
    bySale.set(e.recordId, list);
  }
  return bySale;
}

/** Plain words for the tables the log covers, one and many. */
const AUDIT_WORDS: Record<string, [one: string, many: string]> = {
  products: ['Product', 'Products'],
  product_categories: ['Category', 'Categories'],
  customers: ['Customer', 'Customers'],
  suppliers: ['Supplier', 'Suppliers'],
  purchases: ['Purchase', 'Purchases'],
  transactions: ['Sale', 'Sales'],
  credit_notes: ['Refund', 'Refunds'],
  expenses: ['Expense', 'Expenses'],
  employees: ['Staff', 'Staff'],
  role_permissions: ['Permissions', 'Permissions'],
  business_assets: ['Asset', 'Assets'],
  storage_files: ['File', 'Files'],
  delivery_zones: ['Delivery zone', 'Delivery zones'],
  recipes: ['Recipe', 'Recipes'],
  expense_categories: ['Expense category', 'Expense categories'],
  petty_cash_categories: ['Petty cash category', 'Petty cash categories'],
  businesses: ['Branch', 'Branches'],
};
/** The type filter on the Audit Log. */
export const AUDIT_FILTERS = Object.entries(AUDIT_WORDS).map(([id, [, many]]) => ({ id, label: many }));

/** "Price: KSh 50.00 → KSh 60.00", for the fields people care about, in plain words. */
const FIELD_LABELS: Record<string, string> = {
  name: 'Name', price: 'Price', cost: 'Cost', category: 'Category', sku: 'SKU', unit: 'Unit',
  min_stock: 'Low-stock level', status: 'Status', phone: 'Phone', email: 'Email', company: 'Company',
  product_supplied: 'Supplies', value: 'Value', location: 'Location', serial_number: 'Serial',
  code: 'Code', total_amount: 'Total', supplier_name: 'Supplier', reference_number: 'Number',
  deleted_at: 'Removed', notes: 'Notes', note: 'Note',
  final_total: 'Total', total: 'Before discounts', discount: 'Discount', tax: 'VAT', amount_paid: 'Paid',
  payment_method: 'Payment', customer_name: 'Customer', delivery_fee: 'Delivery fee',
  delivery_mode: 'Delivery paid', rider_pay: 'Rider pay', is_delivery: 'Delivery', timestamp: 'Time of sale', wallet_applied: 'From wallet',
  staff_name: 'Sold by', received_by: 'Received by', created_by: 'Created by', description: 'Description', is_active: 'On sale',
  job_title: 'Job title', employee_number: 'Staff number', employment_status: 'Employment', work_schedule: 'Work schedule',
  started_on: 'Started', left_at: 'Left', assigned_branches: 'Branches', tasks: 'Tasks',
  debt_balance: 'Owes', wallet_balance: 'Wallet', loyalty_points: 'Points', tier: 'Tier', customer_type: 'Type',
  payment_terms: 'Payment terms', notify_promotions: 'Promotion messages', notify_service: 'Service messages',
  show_on_website: 'On website', website_was_price: 'Website was-price', website_group: 'Website group', website_option: 'Website option', supplier_price: 'Supplier price',
  reorder_level: 'Reorder at', reorder_qty: 'Reorder quantity', perishable: 'Perishable', expiry_days: 'Days to expiry',
  lead_time_days: 'Days to deliver', approved_amount: 'Approved amount', approved_by: 'Approved by',
  rejected_by: 'Rejected by', reject_reason: 'Why rejected', fee: 'Fee', active: 'Active', purchased_on: 'Bought on',
  amount: 'Amount', reason: 'Reason', removed_by: 'Removed by', removed_reason: 'Why removed', date: 'Date',
  refund_status: 'Refund', refund_due: 'Refund due', yield_quantity: 'Makes', yield_unit: 'Makes (unit)',
  kra_pin: 'KRA PIN', mpesa_paybill: 'Paybill', mpesa_account: 'Paybill account', mpesa_till: 'Till number', bank_name: 'Bank', bank_account: 'Bank account',
};
const MONEY_FIELDS = new Set(['price', 'cost', 'value', 'total_amount', 'final_total', 'total', 'discount', 'tax', 'amount_paid', 'delivery_fee',
  'rider_pay', 'wallet_applied', 'debt_balance', 'wallet_balance', 'website_was_price', 'supplier_price', 'approved_amount', 'fee', 'amount', 'refund_due']);
/** Pictures, and links to another record: that they changed is all there is to say. */
const JUST_CHANGED: Record<string, string> = { image: 'Photo', avatar: 'Photo', preferred_supplier_id: 'Preferred supplier', delivery_zone_id: 'Delivery zone' };
/** Never worth a line: bookkeeping, and a PIN (older entries hold it). Links to other records go by their name. */
const HIDDEN_FIELDS = new Set(['last_seen_at', 'active_shift_id', 'pin', 'purchases_count', 'received_at', 'image_url', 'search_text', 'approved_at',
  'rejected_at', 'ordered_at', 'erased_at', 'original_method', 'storage_path', 'size_bytes', 'updated_by_name', 'ref_no', 'details_updated_by_supplier_at']);

/** The fields of a change worth showing, in order. */
function shownFields(changes: AuditEntry['changes'], table?: string): string[] {
  const keys = Object.keys(changes);
  const afterSale = keys.includes('purchases_count');
  return keys.filter((k) => !HIDDEN_FIELDS.has(k) && (!/_id$/.test(k) || !!JUST_CHANGED[k])
    // The full name says it; a role has its own entry; a sale moves its customer's points.
    && !((k === 'first_name' || k === 'last_name') && keys.includes('name'))
    && !(table === 'employees' && k === 'role')
    && !(afterSale && (k === 'loyalty_points' || k === 'tier')));
}

const fieldLabel = (k: string) => JUST_CHANGED[k] || FIELD_LABELS[k] || k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function showValue(k: string, x: unknown): string {
  if (x === null || x === undefined || x === '') return 'none';
  if (typeof x === 'boolean') return x ? 'Yes' : 'No';
  // A sale's lines are logged as "Bread price" and "Bread line total" (20261125001).
  if ((MONEY_FIELDS.has(k) || / (price|line total)$/.test(k)) && Number.isFinite(Number(x))) return formatMoney(Number(x));
  if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}([T ]|$)/.test(x)) {
    const day = x.length === 10;
    return new Date(day ? `${x}T00:00:00+03:00` : x).toLocaleString('en-KE', { dateStyle: 'medium', ...(day ? {} : { timeStyle: 'short' as const }), timeZone: 'Africa/Nairobi' });
  }
  return String(x);
}

export function describeChanges(changes: AuditEntry['changes'], table?: string): string[] {
  return shownFields(changes, table).map((k) => {
    const v = changes[k];
    if (k === 'deleted_at') return v.to ? 'Removed' : 'Brought back';
    if (JUST_CHANGED[k] || [v.from, v.to].some((x) => x !== null && typeof x === 'object')) return `${fieldLabel(k)} changed`;
    return `${fieldLabel(k)}: ${showValue(k, v.from)} → ${showValue(k, v.to)}`;
  });
}

const permissionWords = (codes: unknown) => (Array.isArray(codes) ? codes : [])
  .map((c) => ALL_PERMISSIONS.find((p) => p.code === c)?.description || String(c));

/** What an entry says under its title: the changes, or what was added or removed. */
export function describeEntry(e: AuditEntry): string[] {
  const d = e.details;
  if (e.action === 'UPDATE_PERMISSIONS') {
    return [...permissionWords(d.added).map((p) => `Can now: ${p}`), ...permissionWords(d.removed).map((p) => `No longer: ${p}`)];
  }
  if (e.action === 'UPDATE_ROLE') return d.old_role ? [`Role: ${String(d.old_role)} → ${String(d.new_role || '')}`] : [];
  const facts = d.facts && typeof d.facts === 'object' ? Object.entries(d.facts as Record<string, unknown>) : [];
  return [
    ...facts.map(([k, v]) => `${k === 'total' ? 'Total' : fieldLabel(k)}: ${showValue(k, v)}`),
    // The title says it was removed, or brought back.
    ...describeChanges(e.changes, e.table).filter((c) => c !== 'Removed' && c !== 'Brought back'),
  ];
}

/** False for an old entry that only logged bookkeeping (someone online, a sale's points). */
export function saysSomething(e: AuditEntry): boolean {
  return Object.keys(e.changes).length === 0 || shownFields(e.changes, e.table).length > 0;
}

export function describeAction(e: AuditEntry): string {
  const what = AUDIT_WORDS[e.table]?.[0] || (e.table ? e.table.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Record');
  switch (e.action) {
    case 'CREATE': return `${what} added`;
    case 'DELETE': return `${what} removed`;
    case 'RESTORE': return `${what} brought back`;
    case 'STATUS': return `${what} marked ${String(e.details.status || '').toLowerCase()}`;
    case 'UPDATE': {
      // "Product price changed", "Staff phone and email changed"; more than that is "details".
      const fields = shownFields(e.changes, e.table);
      const known = fields.length > 0 && fields.length <= 2 && fields.every((k) => FIELD_LABELS[k] || JUST_CHANGED[k]);
      const words = fields.map((k) => fieldLabel(k)).map((w) => (/^[A-Z]{2}/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1)));
      return known ? `${what} ${words.join(' and ')} changed` : `${what} details changed`;
    }
    case 'UPDATE_PIN': return 'PIN changed';
    case 'UPDATE_ROLE': return `Role changed to ${String(e.details.new_role || '')}`;
    case 'UPDATE_PAY': return 'Pay changed';
    case 'UPDATE_PERMISSIONS': return Array.isArray(e.details.added) ? 'Permissions changed' : 'Permissions saved';
    default: return e.action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  }
}
