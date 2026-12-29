// supabase/functions/kra-etims/index.ts
// Reports sales and refunds to KRA eTIMS through a KRA-approved provider, for shops with the
// "KRA eTIMS automatic" add-on (module kra_auto, 20261231062). Every other shop keeps the monthly
// KRA file (kra-month-file). The provider is kra_etims_settings.provider; DigiTax is the only one
// (SENDERS below; another provider is a new entry there). Direct KRA (OSCU) was removed.
// Actions:
//   status      connection details, without the key                       (settings.view / pos.create_sale)
//   connect     check the DigiTax key and store it; needs the add-on      (settings.integrations)
//   disconnect  forget the key; receipts stop showing a KRA section         (settings.integrations)
//   sign_sale   send a saved sale to KRA now and store the signature        (pos.create_sale / orders.view)
//   drain       send what the queue holds: sales, then credit notes on signed sales, then a DigiTax shop's
//               stock (service key only; run_kra_drain calls it every minute, 20261231060_kra_digitax.sql)
// The sale or credit note is read from the database, never taken from the request, so what KRA signs is
// what was recorded. The DigiTax way has run against DigiTax's test system. Sales queued before the
// add-on lapsed still go; new ones stay in the monthly file only.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import {
  handleCors,
  jsonResponse,
  errorResponse,
  verifyUserMembership,
  requirePermission,
  enforceRateLimit,
} from "../shared/cors.ts";
import { isServiceKey } from "../shared/guard.ts";
import { isTestSystem } from "../shared/system.ts";
import { KraError, PIN } from "./etims.ts";
import {
  type Actor,
  type Conn,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_NOT_FOUND,
  later,
  type Outcome,
  type Provider,
  type Settings,
} from "./conn.ts";
import { accepted, CLASS_GOODS, DIGITAX_CLASS, digitaxCall, digitaxMessage, isTestKey } from "./digitax.ts";
import { sendDigitaxCreditNote, sendDigitaxSale, sendDigitaxStock } from "./digitax_send.ts";

const HTTP_UNAUTHORIZED = 401;
const HTTP_SERVER_ERROR = 500;
/** A send claimed this long ago without an answer died half way and may be taken again. */
const STALE_CLAIM_MS = 90_000;
/** The drain stops taking new work after this, so it ends inside the 55 s pg_net wait. */
const DRAIN_BUDGET_MS = 40_000;
const DRAIN_BATCH = 25;
/** Products whose stock is compared with DigiTax at the same time. */
const STOCK_AT_ONCE = 5;
const CONNECT_LIMIT = 10;
const SIGN_LIMIT = 3000;
const HOUR_S = 3600;
const DAY_S = 86_400;
const BRANCH_DIGITS = 2;
const HTTP_PAYMENT_REQUIRED = 402;
/** The add-on that sends sales to KRA as they happen (20261231062). */
const ADDON = "kra_auto";
const ADDON_MESSAGE = "Sending sales to KRA as they happen is the KRA eTIMS automatic add-on. Add it under Plans, or keep using the monthly KRA file.";
const NO_VAT_TYPES = ["A", "C", "D"];

// A saved sale's id. Matches "6f1c2a9e-0b1d-4c55-9a43-0f8e2d7b1c3a"; rejects "tx-12".
// https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&testString=6f1c2a9e-0b1d-4c55-9a43-0f8e2d7b1c3a
const UUID = /^[0-9a-f-]{36}$/i;
// The branch number: two digits. Matches "00"; rejects "0A".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B2%7D%24&testString=00
const BRANCH = /^[0-9]{2}$/;
async function loadSettings(admin: SupabaseClient, businessId: string): Promise<Settings | null> {
  const { data } = await admin.from("kra_etims_settings").select("*").eq("business_id", businessId).maybeSingle();
  return data as Settings | null;
}

/** The connection a business sends with, or null when it is not connected (or test keys on live). */
async function loadConnection(admin: SupabaseClient, businessId: string, actor: Actor): Promise<Conn | null> {
  const settings = await loadSettings(admin, businessId);
  const { data: secret } = await admin.from("kra_etims_secrets").select("api_key").eq("business_id", businessId).maybeSingle();
  const key = secret?.api_key;
  if (!settings || settings.status !== "connected" || !key) return null;
  if (settings.environment !== "production" && !isTestSystem()) return null;
  return { admin, settings, key, actor };
}

// ── The queue ──────────────────────────────────────────────────────────────────────────────────
type Job = { kind: "sale" | "credit_note" | "stock"; id: string; business_id: string };
type Result = "sent" | "waiting" | "failed" | "released";

const QUEUES = {
  sale: { table: "kra_etims_receipts", idColumn: "transaction_id" },
  credit_note: { table: "kra_etims_credit_notes", idColumn: "credit_note_id" },
  stock: { table: "kra_etims_stock", idColumn: "product_id" },
};

/** What a provider does. `wait`: stay for the provider's signature. */
type Sender = {
  sale: (c: Conn, id: string, wait: boolean) => Promise<Outcome>;
  creditNote: (c: Conn, id: string, wait: boolean) => Promise<Outcome>;
  stock: (c: Conn, productId: string) => Promise<boolean>;
};

/** One entry per provider kra_etims_settings.provider allows. */
const SENDERS: Record<Provider, Sender> = {
  digitax: { sale: sendDigitaxSale, creditNote: sendDigitaxCreditNote, stock: sendDigitaxStock },
};

/** Sends one sale or credit note through the shop's provider. */
async function send(c: Conn, kind: "sale" | "credit_note", id: string, wait: boolean): Promise<Outcome> {
  const sender = SENDERS[c.settings.provider];
  return kind === "sale" ? await sender.sale(c, id, wait) : await sender.creditNote(c, id, wait);
}

/** Whether the business has the automatic add-on on its plan. */
async function hasAddon(admin: SupabaseClient, businessId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("has_module", { p_business_id: businessId, p_module: ADDON });
  if (error) throw error;
  return data === true;
}

async function drain(admin: SupabaseClient): Promise<Record<Result, number>> {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > DRAIN_BUDGET_MS;
  const { data, error } = await admin.rpc("fn_kra_claim_batch", { p_limit: DRAIN_BATCH });
  if (error) throw error;
  const jobs = (data ?? []) as Job[];
  const conns = new Map<string, Conn | null>();
  const actor: Actor = { id: "denso", name: "Denso POS" };
  const tally: Record<Result, number> = { sent: 0, waiting: 0, failed: 0, released: 0 };
  const waiting: { kind: "sale" | "credit_note"; id: string; conn: Conn }[] = [];

  const runOne = async (job: Job): Promise<Result> => {
    const { table, idColumn } = QUEUES[job.kind];
    if (outOfTime()) {
      await admin.from(table).update({ status: "queued", updated_at: new Date().toISOString() }).eq(idColumn, job.id).eq("status", "pending");
      return "released";
    }
    if (!conns.has(job.business_id)) conns.set(job.business_id, await loadConnection(admin, job.business_id, actor));
    const conn = conns.get(job.business_id);
    if (!conn) {
      const { data: row } = await admin.from(table).select("attempts").eq(idColumn, job.id).maybeSingle();
      const attempts = Number(row?.attempts ?? 0) + 1;
      await admin.from(table).update({
        status: "failed", attempts, last_error: "KRA eTIMS is not connected for this business.",
        next_attempt_at: later(attempts), updated_at: new Date().toISOString(),
      }).eq(idColumn, job.id);
      return "failed";
    }
    if (job.kind === "stock") return (await SENDERS[conn.settings.provider].stock(conn, job.id)) ? "sent" : "failed";
    const outcome = await send(conn, job.kind, job.id, false);
    if (outcome.ok) return "sent";
    if (!outcome.waiting) return "failed";
    waiting.push({ kind: job.kind, id: job.id, conn });
    return "waiting";
  };

  // One at a time, oldest first: a device's invoice numbers go up in the order things happened.
  for (const job of jobs.filter((j) => j.kind !== "stock")) tally[await runOne(job)] += 1;
  // Stock has no order, so several products go together (the first connection sends every product).
  const stock = jobs.filter((j) => j.kind === "stock");
  for (let i = 0; i < stock.length; i += STOCK_AT_ONCE) {
    for (const result of await Promise.all(stock.slice(i, i + STOCK_AT_ONCE).map(runOne))) tally[result] += 1;
  }
  // DigiTax signs within seconds: what it took above is probably signed by now.
  for (const w of waiting) {
    if (outOfTime()) break;
    const outcome = await send(w.conn, w.kind, w.id, false);
    if (!outcome.ok && outcome.waiting) continue;
    tally.waiting -= 1;
    tally[outcome.ok ? "sent" : "failed"] += 1;
  }
  return tally;
}

// ── Connecting through DigiTax ─────────────────────────────────────────────────────────────────

/** A new device or account has none of the shop's products yet, so they are registered afresh. */
async function forgetGoods(admin: SupabaseClient, businessId: string): Promise<void> {
  await admin.from("kra_etims_items").delete().eq("business_id", businessId);
  await admin.from("kra_etims_stock").delete().eq("business_id", businessId);
}

/**
 * Checks the shop's DigiTax key and connects with it; the PIN and branch are the ones DigiTax holds
 * for that key. Returns what is wrong, or null once connected. The key decides the system: Denso POS
 * Test only takes test keys, live only live ones. A blank key keeps the one already connected.
 */
async function connectDigitax(admin: SupabaseClient, businessId: string, body: Record<string, unknown>, staff: string): Promise<string | null> {
  const existing = await loadSettings(admin, businessId);
  const { data: secret } = await admin.from("kra_etims_secrets").select("api_key").eq("business_id", businessId).maybeSingle();
  const key = String(body.apiKey ?? "").trim() || secret?.api_key;
  if (!key) return "Paste the key DigiTax gave you for this shop.";
  if (isTestSystem() && !isTestKey(key)) return "Denso POS Test only takes the key of a DigiTax test business.";
  if (!isTestSystem() && isTestKey(key)) return "This key is for a DigiTax test business. Make a live key in DigiTax and paste that one.";
  const itemClassCode = String(body.itemClassCode ?? "").trim() || CLASS_GOODS;
  if (!DIGITAX_CLASS.test(itemClassCode)) return "A DigiTax classification code has 8 digits. Leave it blank for goods in general.";
  const noVatTaxType = NO_VAT_TYPES.includes(String(body.noVatTaxType)) ? String(body.noVatTaxType) : "D";

  const reply = await digitaxCall(key, "GET", "/etims-info");
  if (!accepted(reply)) return digitaxMessage(reply, "DigiTax did not accept this key.");
  const info = reply.body as { tax_pin?: string; branch_office_id?: string; branch_office_name?: string; business_id?: string };
  const branchId = String(info.branch_office_id ?? "").padStart(BRANCH_DIGITS, "0");
  if (!info.business_id || !PIN.test(String(info.tax_pin ?? "")) || !BRANCH.test(branchId)) {
    return "This DigiTax business has no KRA PIN yet. Finish its eTIMS set-up in DigiTax, then connect again.";
  }

  const sameAccount = existing?.provider_business_id === info.business_id;
  if (!sameAccount) await forgetGoods(admin, businessId);
  const now = new Date().toISOString();
  const { error } = await admin.from("kra_etims_settings").upsert({
    business_id: businessId,
    provider: "digitax",
    provider_business_id: info.business_id,
    environment: isTestSystem() ? "sandbox" : "production",
    kra_pin: info.tax_pin,
    branch_id: branchId,
    device_serial: null,
    taxpayer_name: info.branch_office_name || null,
    sdc_id: null,
    mrc_no: null,
    item_class_code: itemClassCode,
    no_vat_tax_type: noVatTaxType,
    status: "connected",
    last_error: null,
    connected_at: now,
    last_invoice_no: existing?.last_invoice_no ?? 0,
    updated_by: staff,
    updated_at: now,
  });
  if (error) throw error;
  const { error: secretError } = await admin.from("kra_etims_secrets").upsert({ business_id: businessId, api_key: key, cmc_key: null, updated_at: now });
  if (secretError) throw secretError;
  const { error: stockError } = await admin.rpc("fn_kra_queue_all_stock", { p_business_id: businessId });
  if (stockError) throw stockError;
  return null;
}

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;

  try {
    const body = await req.json().catch(() => ({}));
    const { action, businessId } = body;
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    // ---------------------------------------------------------------- drain (pg_cron only)
    if (action === "drain") {
      if (!(await isServiceKey(req))) return errorResponse("Not allowed.", HTTP_UNAUTHORIZED);
      return jsonResponse({ success: true, ...(await drain(admin)) });
    }

    if (!businessId) return errorResponse("businessId is required.", HTTP_BAD_REQUEST);
    const { userId, errorResponse: authError } = await verifyUserMembership(req, businessId);
    if (authError) return authError;

    const staffName = async (): Promise<string> => {
      const { data } = await admin.from("users").select("name").eq("id", userId).maybeSingle();
      return data?.name || "Staff";
    };

    const publicSettings = (s: Settings | null) =>
      s
        ? {
            provider: s.provider,
            environment: s.environment,
            pin: s.kra_pin,
            branchId: s.branch_id,
            taxpayerName: s.taxpayer_name,
            itemClassCode: s.item_class_code,
            noVatTaxType: s.no_vat_tax_type,
            status: s.status,
            lastError: s.last_error,
            connectedAt: s.connected_at,
          }
        : null;

    // ---------------------------------------------------------------- status
    if (action === "status") {
      const denied = await requirePermission(req, businessId, "settings.view", "settings.integrations", "pos.create_sale", "orders.view");
      if (denied) return denied;
      const settings = await loadSettings(admin, businessId);
      return jsonResponse({ success: true, connected: settings?.status === "connected", settings: publicSettings(settings) });
    }

    // ---------------------------------------------------------------- connect
    if (action === "connect") {
      const denied = await requirePermission(req, businessId, "settings.integrations");
      if (denied) return denied;
      const limited = await enforceRateLimit(`kra-connect:biz:${businessId}`, CONNECT_LIMIT, HOUR_S);
      if (limited) return limited;

      if (!(await hasAddon(admin, businessId))) return errorResponse(ADDON_MESSAGE, HTTP_PAYMENT_REQUIRED, "KRA_ADDON_REQUIRED");
      const problem = await connectDigitax(admin, businessId, body, await staffName());
      if (problem) return errorResponse(problem, HTTP_BAD_REQUEST, "DIGITAX_NOT_CONNECTED");
      return jsonResponse({ success: true, connected: true, settings: publicSettings(await loadSettings(admin, businessId)) });
    }

    // ---------------------------------------------------------------- disconnect
    if (action === "disconnect") {
      const denied = await requirePermission(req, businessId, "settings.integrations");
      if (denied) return denied;
      await admin.from("kra_etims_secrets").delete().eq("business_id", businessId);
      await admin.from("kra_etims_stock").delete().eq("business_id", businessId);
      await admin
        .from("kra_etims_settings")
        .update({ status: "disconnected", last_error: null, updated_by: await staffName(), updated_at: new Date().toISOString() })
        .eq("business_id", businessId);
      return jsonResponse({ success: true, connected: false });
    }

    // ---------------------------------------------------------------- sign_sale
    // Sends one sale now (the receipt screen), instead of waiting for the queue.
    if (action === "sign_sale") {
      const denied = await requirePermission(req, businessId, "pos.create_sale", "orders.view");
      if (denied) return denied;
      const limited = await enforceRateLimit(`kra-sign:biz:${businessId}`, SIGN_LIMIT, DAY_S);
      if (limited) return limited;

      const transactionId = String(body.transactionId ?? "");
      if (!UUID.test(transactionId)) return errorResponse("This sale has not been saved yet.", HTTP_BAD_REQUEST);

      const conn = await loadConnection(admin, businessId, { id: userId ?? "staff", name: await staffName() });
      if (!conn) return errorResponse("KRA eTIMS is not connected for this business.", HTTP_CONFLICT, "KRA_NOT_CONNECTED");
      // Without the add-on a new sale stays in the monthly file only; one already queued still goes.
      const { data: queued } = await admin.from("kra_etims_receipts").select("transaction_id").eq("transaction_id", transactionId).maybeSingle();
      if (!queued && !(await hasAddon(admin, businessId))) return errorResponse(ADDON_MESSAGE, HTTP_PAYMENT_REQUIRED, "KRA_ADDON_REQUIRED");

      const { data: existing } = await admin.from("kra_etims_receipts").select("*").eq("transaction_id", transactionId).maybeSingle();
      if (existing?.status === "signed") return jsonResponse({ success: true, receipt: existing });

      const { data: owned } = await admin.from("transactions").select("id").eq("id", transactionId).eq("business_id", businessId).maybeSingle();
      if (!owned) return errorResponse("Sale not found.", HTTP_NOT_FOUND);

      // Claim the sale so two tills (or a till and the queue) cannot send it at the same time.
      const claimedAt = new Date().toISOString();
      if (!existing) {
        const { error: claimError } = await admin.from("kra_etims_receipts").insert({
          transaction_id: transactionId, business_id: businessId, environment: conn.settings.environment, status: "pending", updated_at: claimedAt,
        });
        if (claimError?.code === "23505") return errorResponse("This sale is already being sent to KRA. Try again in a minute.", HTTP_CONFLICT, "KRA_IN_PROGRESS");
        if (claimError) throw claimError;
      } else {
        const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
        const { data: claimed } = await admin
          .from("kra_etims_receipts")
          .update({ status: "pending", environment: conn.settings.environment, updated_at: claimedAt })
          .eq("transaction_id", transactionId)
          .or(`status.in.(queued,failed),updated_at.lt."${staleBefore}"`)
          .select("transaction_id");
        if (!claimed?.length) return errorResponse("This sale is already being sent to KRA. Try again in a minute.", HTTP_CONFLICT, "KRA_IN_PROGRESS");
      }

      const outcome = await send(conn, "sale", transactionId, true);
      if (!outcome.ok) return errorResponse(outcome.message, outcome.status, outcome.code);
      return jsonResponse({ success: true, receipt: outcome.row });
    }

    return errorResponse("Unknown action.", HTTP_BAD_REQUEST);
  } catch (err) {
    console.error("[kra-etims] failed:", err);
    if (err instanceof KraError) return errorResponse(err.message, err.status, err.code);
    return errorResponse("Something went wrong talking to KRA.", HTTP_SERVER_ERROR);
  }
});
