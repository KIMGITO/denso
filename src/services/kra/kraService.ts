// Client side of KRA eTIMS. All KRA calls go through the kra-etims edge function,
// which holds the communication key; the app only ever sees what KRA returned.
import { useEffect, useState } from "react";
import { getSupabase } from "../supabaseClient";
import { SupabaseService } from "../supabaseService";
import type { KraSignature } from "../receipt/types";

export interface KraSettings {
  /** kra: Denso reports to KRA itself. digitax: through DigiTax, with the shop's DigiTax key. */
  provider: "kra" | "digitax";
  environment: "sandbox" | "production";
  pin: string;
  branchId: string;
  /** Only for a direct connection. */
  deviceSerial: string | null;
  taxpayerName?: string | null;
  sdcId?: string | null;
  itemClassCode: string;
  noVatTaxType: "A" | "C" | "D";
  status: "connected" | "disconnected" | "error";
  lastError?: string | null;
  connectedAt?: string | null;
}

/** What a direct connection to KRA asks for. */
export type KraDirectDetails = Pick<KraSettings, "environment" | "pin" | "branchId" | "itemClassCode" | "noVatTaxType"> & { deviceSerial: string };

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
      connected: data?.status === "connected",
      settings: data
        ? {
            provider: data.provider ?? "kra",
            environment: data.environment,
            pin: data.kra_pin,
            branchId: data.branch_id,
            deviceSerial: data.device_serial,
            taxpayerName: data.taxpayer_name,
            sdcId: data.sdc_id,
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

  async connect(businessId: string, details: KraDirectDetails): Promise<KraStatus> {
    return this.sendConnect(businessId, { provider: "kra", ...details });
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

/**
 * VAT a sale may charge, as a percent (16 = 16%). VAT is only allowed while KRA eTIMS is
 * connected: without signed receipts no sale, quote or order may carry VAT, even with the
 * business tax switch on. Unknown status (still loading, offline) counts as not connected.
 * The database applies the same rule (vat_allowed), so an old app can't get VAT past it.
 */
export function vatPercentFor(
  business: { isTaxEnabled?: boolean; taxPercentage?: number } | null | undefined,
  kra: KraStatus | undefined,
): number {
  if (!business?.isTaxEnabled || kra?.connected !== true) return 0;
  return typeof business.taxPercentage === "number" ? business.taxPercentage : 16;
}

/** vatPercentFor for the given business, kept up to date with its eTIMS connection. */
export function useVatPercent(
  business: { id?: string; isTaxEnabled?: boolean; taxPercentage?: number } | null | undefined,
): number {
  const { status } = useKraStatus(business?.id);
  return vatPercentFor(business, status);
}
