// Client side of KRA: the tax status (VAT registered or Turnover Tax), the monthly KRA file
// (kra-month-file, every plan) and, with the "KRA eTIMS automatic" add-on, sending sales through
// DigiTax (kra-etims, which holds the key; the app only sees what came back).
import { useEffect, useState } from "react";
import { getSupabase } from "../supabaseClient";
import { SupabaseService } from "../supabaseService";
import type { KraSignature } from "../receipt/types";
import { DEFAULT_TOT_RATE, type TaxProfile, vatPercentFromProfile } from "./kraMonths";
import { hasModule } from "../../stores/planStore";

/** The add-on that sends each sale to KRA as it happens (20261231062). */
export const KRA_AUTO_MODULE = "kra_auto";

export type { TaxProfile } from "./kraMonths";

export interface KraSettings {
  /** The provider sales go through (DigiTax, the only one since 20261231062). */
  provider: "digitax";
  environment: "sandbox" | "production";
  pin: string;
  branchId: string;
  taxpayerName?: string | null;
  itemClassCode: string;
  noVatTaxType: "A" | "C" | "D";
  status: "connected" | "disconnected" | "error";
  lastError?: string | null;
  connectedAt?: string | null;
}

/** How far a DigiTax shop's stock has got. */
export interface KraStockProgress {
  sent: number;
  waiting: number;
  lastError: string | null;
}

export interface KraStatus {
  connected: boolean;
  settings: KraSettings | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const statusCache = new Map<string, KraStatus>();
const inFlight = new Map<string, Promise<KraSignature>>();
const listeners = new Set<(businessId: string, status: KraStatus) => void>();

function publish(businessId: string, status: KraStatus) {
  statusCache.set(businessId, status);
  listeners.forEach((l) => l(businessId, status));
}

function toSignature(row: any): KraSignature | null {
  if (!row || row.status !== "signed" || !row.rcpt_signature) return null;
  return {
    pin: row.kra_pin,
    branchId: row.branch_id,
    invoiceNo: row.invoice_no,
    sdcId: row.sdc_id,
    mrcNo: row.mrc_no || undefined,
    rcptNo: row.rcpt_no,
    totRcptNo: row.tot_rcpt_no ?? undefined,
    internalData: row.internal_data,
    signature: row.rcpt_signature,
    signedAt: row.signed_at_kra || undefined,
    qrUrl: row.qr_url,
    environment: row.environment,
  };
}

export const kraService = {
  isSavedSale(transactionId: string): boolean {
    return UUID.test(transactionId);
  },

  cachedStatus(businessId: string): KraStatus | undefined {
    return statusCache.get(businessId);
  },

  async status(businessId: string, force = false): Promise<KraStatus> {
    if (!force && statusCache.has(businessId)) return statusCache.get(businessId)!;
    if (!UUID.test(businessId)) {
      const none = { connected: false, settings: null };
      publish(businessId, none);
      return none;
    }
    // Read straight from the table (RLS allows staff); avoids an edge call on every receipt.
    const { data, error } = await getSupabase().from("kra_etims_settings").select("*").eq("business_id", businessId).maybeSingle();
    if (error) throw error;
    const status: KraStatus = {
      // Without the add-on nothing new goes to KRA (the server refuses too), so receipts don't try.
      connected: data?.status === "connected" && hasModule(KRA_AUTO_MODULE),
      settings: data
        ? {
            provider: "digitax",
            environment: data.environment,
            pin: data.kra_pin,
            branchId: data.branch_id,
            taxpayerName: data.taxpayer_name,
            itemClassCode: data.item_class_code,
            noVatTaxType: data.no_vat_tax_type,
            status: data.status,
            lastError: data.last_error,
            connectedAt: data.connected_at,
          }
        : null,
    };
    publish(businessId, status);
    return status;
  },

  /** Connects through DigiTax. A blank key keeps the one already saved (to change the other choices). */
  async connectDigitax(businessId: string, details: { apiKey: string; itemClassCode: string; noVatTaxType: KraSettings["noVatTaxType"] }): Promise<KraStatus> {
    return this.sendConnect(businessId, { provider: "digitax", ...details });
  },

  async sendConnect(businessId: string, details: Record<string, unknown>): Promise<KraStatus> {
    const res = await SupabaseService.callEdgeFunction("kra-etims", { action: "connect", businessId, ...details });
    const status = { connected: !!res?.connected, settings: res?.settings ?? null };
    publish(businessId, status);
    return status;
  },

  async stockProgress(businessId: string): Promise<KraStockProgress> {
    const rows = () => getSupabase().from("kra_etims_stock").select("product_id", { count: "exact", head: true }).eq("business_id", businessId);
    const [sent, waiting, failed] = await Promise.all([
      rows().eq("status", "synced"),
      rows().neq("status", "synced"),
      getSupabase().from("kra_etims_stock").select("last_error").eq("business_id", businessId).eq("status", "failed").limit(1).maybeSingle(),
    ]);
    const error = sent.error || waiting.error || failed.error;
    if (error) throw error;
    return { sent: sent.count ?? 0, waiting: waiting.count ?? 0, lastError: failed.data?.last_error ?? null };
  },

  async disconnect(businessId: string): Promise<void> {
    await SupabaseService.callEdgeFunction("kra-etims", { action: "disconnect", businessId });
    await this.status(businessId, true);
  },

  /** The signature already stored for a sale, if KRA signed it. */
  async getSignature(transactionId: string): Promise<KraSignature | null> {
    if (!UUID.test(transactionId)) return null;
    const { data, error } = await getSupabase().from("kra_etims_receipts").select("*").eq("transaction_id", transactionId).maybeSingle();
    if (error) throw error;
    return toSignature(data);
  },

  /** Sends the saved sale to KRA (safe to repeat: a signed sale is returned as-is). Calls for one sale share a request. */
  signSale(businessId: string, transactionId: string): Promise<KraSignature> {
    const running = inFlight.get(transactionId);
    if (running) return running;
    const request = (async () => {
      const res = await SupabaseService.callEdgeFunction("kra-etims", { action: "sign_sale", businessId, transactionId });
      const signature = toSignature(res?.receipt);
      if (!signature) throw new Error('KRA returned no signature for this sale.');
      return signature;
    })().finally(() => inFlight.delete(transactionId));
    inFlight.set(transactionId, request);
    return request;
  },

  /** After a sale: report it to KRA in the background when this business is connected. */
  async reportSaleIfConnected(businessId: string, transactionId: string): Promise<void> {
    if (!UUID.test(transactionId)) return;
    const status = await this.status(businessId).catch(() => null);
    if (!status?.connected) return;
    await this.signSale(businessId, transactionId).catch((err) => {
      // The receipt screen shows the failure and offers a retry; the sale itself is already saved.
      console.warn("[kra] Sale not signed yet:", err?.message || err);
    });
  },

  subscribe(listener: (businessId: string, status: KraStatus) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useKraStatus(businessId: string | null | undefined): { status: KraStatus | undefined; refresh: () => Promise<void> } {
  const [status, setStatus] = useState<KraStatus | undefined>(() => (businessId ? kraService.cachedStatus(businessId) : undefined));
  useEffect(() => {
    if (!businessId) return;
    setStatus(kraService.cachedStatus(businessId));
    kraService.status(businessId).then(setStatus).catch(() => setStatus({ connected: false, settings: null }));
    return kraService.subscribe((id, s) => {
      if (id === businessId) setStatus(s);
    });
  }, [businessId]);
  return {
    status,
    refresh: async () => {
      if (businessId) setStatus(await kraService.status(businessId, true));
    },
  };
}

// ── Tax status ───────────────────────────────────────────────────────────────────────────────
const profileCache = new Map<string, TaxProfile>();
/** Kept on the device, so a till that starts offline still knows the business is VAT registered. */
const PROFILE_KEY = "kra_tax_profile_";
function savedProfile(businessId: string): TaxProfile | undefined {
  try {
    const raw = localStorage.getItem(PROFILE_KEY + businessId);
    return raw ? (JSON.parse(raw) as TaxProfile) : undefined;
  } catch {
    return undefined;
  }
}
const profileListeners = new Set<(businessId: string, profile: TaxProfile) => void>();

export const taxProfileService = {
  cached(businessId: string): TaxProfile | undefined {
    return profileCache.get(businessId) ?? savedProfile(businessId);
  },

  async load(businessId: string, force = false): Promise<TaxProfile> {
    if (!force && profileCache.has(businessId)) return profileCache.get(businessId)!;
    const none: TaxProfile = { vatRegistered: false, kraPin: null, totRate: DEFAULT_TOT_RATE };
    if (!UUID.test(businessId)) return none;
    const { data, error } = await getSupabase().from("kra_tax_profile").select("vat_registered, kra_pin, tot_rate").eq("business_id", businessId).maybeSingle();
    if (error) throw error;
    const profile: TaxProfile = data
      ? { vatRegistered: data.vat_registered === true, kraPin: data.kra_pin, totRate: Number(data.tot_rate) }
      : none;
    profileCache.set(businessId, profile);
    try {
      localStorage.setItem(PROFILE_KEY + businessId, JSON.stringify(profile));
    } catch { /* storage full or private mode: the next load asks again */ }
    profileListeners.forEach((l) => l(businessId, profile));
    return profile;
  },

  /** Saves the tax status (kra.manage); the server checks the PIN and keeps VAT in step. */
  async save(businessId: string, profile: TaxProfile): Promise<TaxProfile> {
    const { error } = await getSupabase().rpc("kra_save_tax_profile", {
      p_business_id: businessId,
      p_vat_registered: profile.vatRegistered,
      p_kra_pin: profile.kraPin ?? null,
      p_tot_rate: profile.totRate ?? DEFAULT_TOT_RATE,
    });
    if (error) throw error;
    return this.load(businessId, true);
  },

  subscribe(listener: (businessId: string, profile: TaxProfile) => void): () => void {
    profileListeners.add(listener);
    return () => profileListeners.delete(listener);
  },
};

export function useTaxProfile(businessId: string | null | undefined): TaxProfile | undefined {
  const [profile, setProfile] = useState<TaxProfile | undefined>(() => (businessId ? taxProfileService.cached(businessId) : undefined));
  useEffect(() => {
    if (!businessId) return;
    setProfile(taxProfileService.cached(businessId));
    taxProfileService.load(businessId).then(setProfile).catch(() => setProfile(undefined));
    return taxProfileService.subscribe((id, p) => {
      if (id === businessId) setProfile(p);
    });
  }, [businessId]);
  return profile;
}

/** VAT a sale may charge, as a percent, kept up to date with the business's tax status. */
export function useVatPercent(
  business: { id?: string; taxPercentage?: number } | null | undefined,
): number {
  return vatPercentFromProfile(business, useTaxProfile(business?.id));
}

// ── The monthly KRA file ─────────────────────────────────────────────────────────────────────
export interface KraMonthTotals {
  by_type: Record<string, { taxable: number; vat: number; total: number }>;
  sales_count: number;
  sales_total: number;
  credit_notes_count: number;
  credit_notes_total: number;
  taxable_total: number;
  vat_total: number;
  net_total: number;
  missing_pin_count: number;
  late_count: number;
  vat_registered: boolean;
  tot_rate: number;
  tot_due: number;
}

export interface KraMonthStatus {
  month: string;
  status: "open" | "submitted";
  submittedAt: string | null;
  submittedBy: string | null;
}

export const kraMonthService = {
  async totals(businessId: string, month: string): Promise<KraMonthTotals> {
    const { data, error } = await getSupabase().rpc("kra_month_totals", { p_business_id: businessId, p_month: `${month}-01` });
    if (error) throw error;
    return data as KraMonthTotals;
  },

  /** Submitted months, by YYYY-MM. */
  async statuses(businessId: string): Promise<Record<string, KraMonthStatus>> {
    const { data, error } = await getSupabase().from("kra_tax_months").select("tax_month, status, submitted_at, submitted_by").eq("business_id", businessId);
    if (error) throw error;
    return Object.fromEntries((data ?? []).map((r) => {
      const month = String(r.tax_month).slice(0, 7);
      return [month, { month, status: r.status, submittedAt: r.submitted_at, submittedBy: r.submitted_by }];
    }));
  },

  /** The month's file, ready to save. */
  async download(businessId: string, month: string): Promise<{ name: string; blob: Blob }> {
    const res = await SupabaseService.callEdgeFunction("kra-month-file", { businessId, month });
    return { name: res.name, blob: base64ToBlob(res.file, res.type) };
  },

  /** Marks an ended month as submitted (kra.manage); returns its file, as kept. */
  async submit(businessId: string, month: string): Promise<{ name: string; blob: Blob }> {
    const res = await SupabaseService.callEdgeFunction("kra-month-file", { businessId, month, submit: true });
    return { name: res.name, blob: base64ToBlob(res.file, res.type) };
  },

  async reopen(businessId: string, month: string, reason: string): Promise<void> {
    const { error } = await getSupabase().rpc("kra_reopen_month", { p_business_id: businessId, p_month: `${month}-01`, p_reason: reason });
    if (error) throw error;
  },
};

function base64ToBlob(b64: string, type: string): Blob {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
}
