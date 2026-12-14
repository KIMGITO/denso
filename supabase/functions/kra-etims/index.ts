// supabase/functions/kra-etims/index.ts
// KRA eTIMS through the Online Sales Control Unit (OSCU) API. Actions:
//   status      connection details, without the communication key        (settings.view / pos.create_sale)
//   connect     verify PIN + branch + device serial with KRA, store the key (settings.integrations)
//   disconnect  forget the key; receipts stop showing a KRA section         (settings.integrations)
//   sign_sale   send a saved sale to KRA now and store the signature        (pos.create_sale / orders.view)
//   drain       send what the queue holds: sales, then credit notes on signed sales (service key only;
//               run_kra_drain calls it every minute, 20261231058_kra_every_sale.sql)
// The sale or credit note is read from the database, never taken from the request, so what KRA signs is
// what was recorded. Not yet run against the KRA sandbox: field names follow the OSCU specification.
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
import { isTestSystem, TEST_ONLY_MESSAGE } from "../shared/system.ts";
import {
  type Env,
  type ItemCode,
  type SaleLine,
  type SignedItem,
  KraError,
  kraPost,
  ok,
  kraMessage,
  kraDateTime,
  qtyUnit,
  round2,
  retryDelayMinutes,
  saleTaxType,
  saleRows,
  saleItemList,
  creditNoteItemList,
  totalsFields,
  PAYMENT_TYPES,
  REFUND_REASON,
  PIN,
  VERIFY,
} from "./etims.ts";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;
const MINUTE_MS = 60_000;
/** A send claimed this long ago without an answer died half way and may be taken again. */
const STALE_CLAIM_MS = 90_000;
/** The drain stops taking new work after this, so it ends inside the 55 s pg_net wait. */
const DRAIN_BUDGET_MS = 40_000;
const DRAIN_BATCH = 25;
const CONNECT_LIMIT = 10;
const SIGN_LIMIT = 3000;
const HOUR_S = 3600;
const DAY_S = 86_400;
const CUSTOMER_NAME_MAX = 60;
const PHONE_DIGITS = 12;
const ITEM_SEQ_DIGITS = 7;
const BRANCH_DIGITS = 2;
const NO_VAT_TYPES = ["A", "C", "D"];

// A saved sale's id. Matches "6f1c2a9e-0b1d-4c55-9a43-0f8e2d7b1c3a"; rejects "tx-12".
// https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&testString=6f1c2a9e-0b1d-4c55-9a43-0f8e2d7b1c3a
const UUID = /^[0-9a-f-]{36}$/i;
// The branch number: two digits. Matches "00"; rejects "0A".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B2%7D%24&testString=00
const BRANCH = /^[0-9]{2}$/;
// A KRA item classification code: 6 to 10 digits. Matches "5020230100"; rejects "50-20".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B6%2C10%7D%24&testString=5020230100
const ITEM_CLASS = /^[0-9]{6,10}$/;
// Everything but digits, to keep a phone number's digits. Matches "+" and " " in "+254 712 345678".
// https://regex101.com/?regex=%5CD&testString=%2B254%20712%20345678
const NOT_DIGIT = /\D/g;

type Settings = {
  business_id: string;
  environment: Env;
  kra_pin: string;
  branch_id: string;
  device_serial: string;
  taxpayer_name: string | null;
  sdc_id: string | null;
  mrc_no: string | null;
  item_class_code: string;
  no_vat_tax_type: string;
  status: string;
  last_error: string | null;
  connected_at: string | null;
  last_invoice_no: number;
};

type Actor = { id: string; name: string };

/** A business's live KRA connection: settings, the key, and who is sending. */
type Conn = { admin: SupabaseClient; settings: Settings; cmcKey: string; actor: Actor };

type Outcome = { ok: true; row: Record<string, unknown> } | { ok: false; message: string; code: string; status: number };

const failed = (message: string, code: string, status = HTTP_BAD_GATEWAY): Outcome => ({ ok: false, message, code, status });

const later = (attempts: number) => new Date(Date.now() + retryDelayMinutes(attempts) * MINUTE_MS).toISOString();

async function loadSettings(admin: SupabaseClient, businessId: string): Promise<Settings | null> {
  const { data } = await admin.from("kra_etims_settings").select("*").eq("business_id", businessId).maybeSingle();
  return data as Settings | null;
}

/** The connection a business sends with, or null when it is not connected (or test keys on live). */
async function loadConnection(admin: SupabaseClient, businessId: string, actor: Actor): Promise<Conn | null> {
  const settings = await loadSettings(admin, businessId);
  const { data: secret } = await admin.from("kra_etims_secrets").select("cmc_key").eq("business_id", businessId).maybeSingle();
  if (!settings || settings.status !== "connected" || !secret?.cmc_key) return null;
  if (settings.environment !== "production" && !isTestSystem()) return null;
  return { admin, settings, cmcKey: secret.cmc_key, actor };
}

function kraHeaders(c: Conn): Record<string, string> {
  return { tin: c.settings.kra_pin, bhfId: c.settings.branch_id, cmcKey: c.cmcKey };
}

/** The signature fields both receipts and credit notes keep. */
function signatureFields(c: Conn, data: Record<string, unknown>) {
  return {
    kra_pin: c.settings.kra_pin,
    branch_id: c.settings.branch_id,
    sdc_id: (data.sdcId as string) || c.settings.sdc_id,
    mrc_no: (data.mrcNo as string) || c.settings.mrc_no,
    rcpt_no: Number(data.rcptNo),
    tot_rcpt_no: data.totRcptNo != null ? Number(data.totRcptNo) : null,
    internal_data: data.intrlData as string,
    rcpt_signature: data.rcptSign as string,
    signed_at_kra: (data.vsdcRcptPbctDate as string) ?? null,
    qr_url: `${VERIFY[c.settings.environment]}${c.settings.kra_pin}${c.settings.branch_id}${data.rcptSign}`,
  };
}

/** Registers a product (or delivery) with eTIMS the first time it is sold, and returns its code. */
async function ensureItem(c: Conn, key: string, name: string, unit: string | null, taxType: string, price: number, service: boolean): Promise<ItemCode> {
  const { admin, settings } = c;
  const { data: known } = await admin
    .from("kra_etims_items")
    .select("item_code, item_class_code")
    .eq("business_id", settings.business_id)
    .eq("item_key", key)
    .maybeSingle();
  if (known) return known as ItemCode;
  const { count } = await admin.from("kra_etims_items").select("item_key", { count: "exact", head: true }).eq("business_id", settings.business_id);
  const qty = service ? "U" : qtyUnit(unit);
  const type = service ? "3" : "2";
  const code = `KE${type}NT${qty}${String((count ?? 0) + 1).padStart(ITEM_SEQ_DIGITS, "0")}`;
  const saved = await kraPost(settings.environment, "/saveItem", {
    itemCd: code,
    itemClsCd: settings.item_class_code,
    itemTyCd: type,
    itemNm: name,
    itemStdNm: null,
    orgnNatCd: "KE",
    pkgUnitCd: "NT",
    qtyUnitCd: qty,
    taxTyCd: taxType,
    btchNo: null,
    bcd: null,
    dftPrc: round2(price),
    grpPrcL1: null, grpPrcL2: null, grpPrcL3: null, grpPrcL4: null, grpPrcL5: null,
    addInfo: null,
    sftyQty: null,
    isrcAplcbYn: "N",
    useYn: "Y",
    regrId: c.actor.id,
    regrNm: c.actor.name,
    modrId: c.actor.id,
    modrNm: c.actor.name,
  }, kraHeaders(c));
  if (!ok(saved)) throw new KraError(kraMessage(saved, `KRA would not register "${name}".`));
  const row = { business_id: settings.business_id, item_key: key, item_code: code, item_class_code: settings.item_class_code, tax_type: taxType };
  await admin.from("kra_etims_items").insert(row);
  return { item_code: code, item_class_code: settings.item_class_code };
}

/** The next number in this device's invoice sequence (sales and credit notes share it). */
async function nextInvoiceNo(admin: SupabaseClient, businessId: string): Promise<number> {
  const { data, error } = await admin.rpc("kra_next_invoice_no", { p_business_id: businessId });
  if (error) throw error;
  return data as number;
}

// ── A sale ─────────────────────────────────────────────────────────────────────────────────────
// The caller has claimed the receipt row (status 'pending'). On failure the row goes back to
// 'failed' with the time to try again; the invoice number, once given, stays with the sale.
async function sendSale(c: Conn, transactionId: string): Promise<Outcome> {
  const { admin, settings } = c;
  const businessId = settings.business_id;
  const { data: claim } = await admin.from("kra_etims_receipts").select("*").eq("transaction_id", transactionId).maybeSingle();
  const attempts = Number(claim?.attempts ?? 0) + 1;
  let invoiceNo: number | null = claim?.invoice_no ?? null;

  const fail = async (message: string, code: string, status = HTTP_BAD_GATEWAY): Promise<Outcome> => {
    await admin.from("kra_etims_receipts").update({
      status: "failed", invoice_no: invoiceNo, attempts, last_error: message,
      next_attempt_at: later(attempts), updated_at: new Date().toISOString(),
    }).eq("transaction_id", transactionId);
    return failed(message, code, status);
  };

  const { data: tx } = await admin
    .from("transactions")
    .select("id, business_id, total, discount, tax, final_total, payment_method, customer_id, customer_name, staff_name, timestamp, is_delivery, delivery_fee, deleted_at")
    .eq("id", transactionId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (!tx || tx.deleted_at) return fail("Sale not found.", "KRA_NO_SALE", HTTP_NOT_FOUND);

  const { data: lineRows } = await admin
    .from("transaction_items")
    .select("id, product_id, product_name, unit_price, quantity, discount_percentage, products(unit)")
    .eq("transaction_id", transactionId)
    .order("id");
  // The product's unit comes back as one row or a list of one, depending on the client's guess.
  const unitOf = (p: unknown): string | null => {
    const one = (Array.isArray(p) ? p[0] : p) as { unit?: string | null } | null | undefined;
    return one?.unit ?? null;
  };
  const lines: SaleLine[] = (lineRows ?? []).map(({ products, ...l }) => ({ ...l, unit: unitOf(products) }));
  if (!lines.length) return fail("This sale has no items to report.", "KRA_NO_ITEMS", HTTP_BAD_REQUEST);

  const tax = saleTaxType(tx, settings.no_vat_tax_type);
  if ("error" in tax) return fail(tax.error, "KRA_TAX_RATE", HTTP_BAD_REQUEST);
  const rows = saleRows(tx, lines, tax.taxType, tax.rate, settings.no_vat_tax_type);

  // 1. Every product (and delivery) registered with eTIMS, one after another (codes are numbered).
  let codes: ItemCode[];
  try {
    codes = await rows.reduce<Promise<ItemCode[]>>(
      async (acc, r) => [...(await acc), await ensureItem(c, r.key, r.name, r.unit, r.taxType, r.prc, r.service)],
      Promise.resolve([]),
    );
  } catch (err) {
    return fail(err instanceof KraError ? err.message : "Could not register products with KRA.", "KRA_ITEM_REJECTED");
  }
  const built = saleItemList(rows, codes, Number(tx.final_total));

  let customerPhone: string | null = null;
  if (tx.customer_id) {
    const { data: cust } = await admin.from("customers").select("phone").eq("id", tx.customer_id).maybeSingle();
    customerPhone = cust?.phone ? String(cust.phone).replace(NOT_DIGIT, "").slice(-PHONE_DIGITS) : null;
  }
  const { data: business } = await admin.from("businesses").select("name, address").eq("id", businessId).maybeSingle();

  // 2. Invoice number: reuse the one already given to this sale on a retry.
  if (!invoiceNo) {
    invoiceNo = await nextInvoiceNo(admin, businessId);
    await admin.from("kra_etims_receipts").update({ invoice_no: invoiceNo, updated_at: new Date().toISOString() }).eq("transaction_id", transactionId);
  }

  const when = kraDateTime(tx.timestamp);
  const staff = tx.staff_name || c.actor.name;
  const sale = {
    trdInvcNo: String(invoiceNo),
    invcNo: invoiceNo,
    orgInvcNo: 0,
    custTin: null,
    custNm: tx.customer_name ? String(tx.customer_name).slice(0, CUSTOMER_NAME_MAX) : null,
    salesTyCd: "N",
    rcptTyCd: "S",
    pmtTyCd: PAYMENT_TYPES[tx.payment_method] || "07",
    salesSttsCd: "02",
    cfmDt: when.stamp,
    salesDt: when.day,
    stockRlsDt: when.stamp,
    cnclReqDt: null,
    cnclDt: null,
    rfdDt: null,
    rfdRsnCd: null,
    totItemCnt: built.itemList.length,
    ...totalsFields(built),
    totAmt: round2(Number(tx.final_total)),
    prchrAcptcYn: "N",
    remark: null,
    regrId: c.actor.id,
    regrNm: staff,
    modrId: c.actor.id,
    modrNm: staff,
    receipt: {
      custTin: null,
      custMblNo: customerPhone,
      rptNo: invoiceNo,
      trdeNm: business?.name ?? null,
      adrs: business?.address ?? null,
      topMsg: null,
      btmMsg: null,
      prchrAcptcYn: "N",
    },
    itemList: built.itemList,
  };

  let signed;
  try {
    signed = await kraPost(settings.environment, "/saveTrnsSalesOsdc", sale, kraHeaders(c));
  } catch (err) {
    return fail(err instanceof KraError ? err.message : "Could not reach KRA.", "KRA_UNREACHABLE");
  }
  if (!ok(signed) || !signed?.data?.rcptSign) return fail(kraMessage(signed, "KRA did not sign this sale."), "KRA_SALE_REJECTED");

  const receipt = {
    transaction_id: transactionId,
    business_id: businessId,
    environment: settings.environment,
    status: "signed",
    invoice_no: invoiceNo,
    ...signatureFields(c, signed.data),
    items: built.signed,
    attempts,
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  const { error: saveError } = await admin.from("kra_etims_receipts").upsert(receipt);
  if (saveError) throw saveError;
  return { ok: true, row: receipt };
}

// ── A credit note ──────────────────────────────────────────────────────────────────────────────
// Sent as a refund receipt (rcptTyCd R) naming the sale's KRA invoice. The sale must be signed.
async function sendCreditNote(c: Conn, creditNoteId: string): Promise<Outcome> {
  const { admin, settings } = c;
  const businessId = settings.business_id;
  const { data: claim } = await admin.from("kra_etims_credit_notes").select("*").eq("credit_note_id", creditNoteId).maybeSingle();
  if (!claim) return failed("Credit note not queued for KRA.", "KRA_NO_CREDIT_NOTE", HTTP_NOT_FOUND);
  const attempts = Number(claim.attempts ?? 0) + 1;
  let invoiceNo: number | null = claim.invoice_no ?? null;

  const fail = async (message: string, code: string, status = HTTP_BAD_GATEWAY): Promise<Outcome> => {
    await admin.from("kra_etims_credit_notes").update({
      status: "failed", invoice_no: invoiceNo, attempts, last_error: message,
      next_attempt_at: later(attempts), updated_at: new Date().toISOString(),
    }).eq("credit_note_id", creditNoteId);
    return failed(message, code, status);
  };

  const { data: sale } = await admin.from("kra_etims_receipts").select("status, invoice_no, items").eq("transaction_id", claim.transaction_id).maybeSingle();
  if (sale?.status !== "signed" || !sale.invoice_no) return fail("Its sale has not been signed by KRA yet.", "KRA_SALE_NOT_SIGNED", HTTP_CONFLICT);
  const saleItems = (sale.items ?? []) as SignedItem[];

  const { data: note } = await admin
    .from("credit_notes")
    .select("id, customer_name, reason, refund_method, created_at, created_by")
    .eq("id", creditNoteId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (!note) return fail("Credit note not found.", "KRA_NO_CREDIT_NOTE", HTTP_NOT_FOUND);
  const { data: noteLines } = await admin
    .from("credit_note_lines")
    .select("transaction_item_id, name, quantity, line_total")
    .eq("credit_note_id", creditNoteId)
    .order("id");
  if (!noteLines?.length) return fail("This credit note has no lines to report.", "KRA_NO_ITEMS", HTTP_BAD_REQUEST);

  const built = creditNoteItemList(noteLines, saleItems);
  if ("error" in built) return fail(built.error, "KRA_LINE_UNKNOWN", HTTP_BAD_REQUEST);
  const total = round2(built.itemList.reduce((s, it) => s + it.totAmt, 0));

  if (!invoiceNo) {
    invoiceNo = await nextInvoiceNo(admin, businessId);
    await admin.from("kra_etims_credit_notes").update({ invoice_no: invoiceNo, org_invoice_no: sale.invoice_no, updated_at: new Date().toISOString() })
      .eq("credit_note_id", creditNoteId);
  }

  const when = kraDateTime(note.created_at);
  const staff = note.created_by || c.actor.name;
  const refund = {
    trdInvcNo: String(invoiceNo),
    invcNo: invoiceNo,
    orgInvcNo: sale.invoice_no,
    custTin: null,
    custNm: note.customer_name ? String(note.customer_name).slice(0, CUSTOMER_NAME_MAX) : null,
    salesTyCd: "N",
    rcptTyCd: "R",
    pmtTyCd: PAYMENT_TYPES[note.refund_method ?? ""] || "07",
    salesSttsCd: "02",
    cfmDt: when.stamp,
    salesDt: when.day,
    stockRlsDt: when.stamp,
    cnclReqDt: null,
    cnclDt: null,
    rfdDt: when.stamp,
    rfdRsnCd: REFUND_REASON,
    totItemCnt: built.itemList.length,
    ...totalsFields(built),
    totAmt: total,
    prchrAcptcYn: "N",
    remark: note.reason ? String(note.reason).slice(0, CUSTOMER_NAME_MAX) : null,
    regrId: c.actor.id,
    regrNm: staff,
    modrId: c.actor.id,
    modrNm: staff,
    receipt: {
      custTin: null,
      custMblNo: null,
      rptNo: invoiceNo,
      trdeNm: null,
      adrs: null,
      topMsg: null,
      btmMsg: null,
      prchrAcptcYn: "N",
    },
    itemList: built.itemList,
  };

  let signed;
  try {
    signed = await kraPost(settings.environment, "/saveTrnsSalesOsdc", refund, kraHeaders(c));
  } catch (err) {
    return fail(err instanceof KraError ? err.message : "Could not reach KRA.", "KRA_UNREACHABLE");
  }
  if (!ok(signed) || !signed?.data?.rcptSign) return fail(kraMessage(signed, "KRA did not sign this credit note."), "KRA_CREDIT_REJECTED");

  const row = {
    status: "signed",
    environment: settings.environment,
    invoice_no: invoiceNo,
    org_invoice_no: sale.invoice_no,
    ...signatureFields(c, signed.data),
    attempts,
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  const { error: saveError } = await admin.from("kra_etims_credit_notes").update(row).eq("credit_note_id", creditNoteId);
  if (saveError) throw saveError;
  return { ok: true, row: { credit_note_id: creditNoteId, ...row } };
}

// ── The queue ──────────────────────────────────────────────────────────────────────────────────
type Job = { kind: "sale" | "credit_note"; id: string; business_id: string };
type Result = "sent" | "failed" | "released";

async function drain(admin: SupabaseClient): Promise<Record<Result, number>> {
  const started = Date.now();
  const { data, error } = await admin.rpc("fn_kra_claim_batch", { p_limit: DRAIN_BATCH });
  if (error) throw error;
  const jobs = (data ?? []) as Job[];
  const conns = new Map<string, Conn | null>();
  const actor: Actor = { id: "denso", name: "Denso" };
  const tally: Record<Result, number> = { sent: 0, failed: 0, released: 0 };

  const runOne = async (job: Job): Promise<Result> => {
    const table = job.kind === "sale" ? "kra_etims_receipts" : "kra_etims_credit_notes";
    const idColumn = job.kind === "sale" ? "transaction_id" : "credit_note_id";
    if (Date.now() - started > DRAIN_BUDGET_MS) {
      await admin.from(table).update({ status: "queued", updated_at: new Date().toISOString() }).eq(idColumn, job.id);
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
    const outcome = job.kind === "sale" ? await sendSale(conn, job.id) : await sendCreditNote(conn, job.id);
    return outcome.ok ? "sent" : "failed";
  };

  // One at a time, oldest first: a device's invoice numbers go up in the order things happened.
  await jobs.reduce<Promise<void>>(async (prev, job) => {
    await prev;
    tally[await runOne(job)] += 1;
  }, Promise.resolve());
  return tally;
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
            environment: s.environment,
            pin: s.kra_pin,
            branchId: s.branch_id,
            deviceSerial: s.device_serial,
            taxpayerName: s.taxpayer_name,
            sdcId: s.sdc_id,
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

      const environment: Env = body.environment === "production" ? "production" : "sandbox";
      // Live: KRA's test system would print "TEST - NOT VALID" receipts on real sales.
      if (environment === "sandbox" && !isTestSystem()) {
        return errorResponse(TEST_ONLY_MESSAGE.replace("Test payments and test keys", "KRA's test system"), HTTP_BAD_REQUEST, "TEST_ONLY");
      }
      const pin = String(body.pin ?? "").trim().toUpperCase();
      const branchId = String(body.branchId ?? "00").trim().padStart(BRANCH_DIGITS, "0");
      const deviceSerial = String(body.deviceSerial ?? "").trim();
      const itemClassCode = String(body.itemClassCode ?? "").trim();
      const noVatTaxType = NO_VAT_TYPES.includes(body.noVatTaxType) ? body.noVatTaxType : "D";

      if (!PIN.test(pin)) return errorResponse("A KRA PIN looks like P051234567X.", HTTP_BAD_REQUEST);
      if (!BRANCH.test(branchId)) return errorResponse("The branch ID is two digits, usually 00 for the head office.", HTTP_BAD_REQUEST);
      if (!deviceSerial) return errorResponse("Enter the device serial number KRA gave you for this OSCU.", HTTP_BAD_REQUEST);
      if (!ITEM_CLASS.test(itemClassCode)) return errorResponse("Enter a KRA item classification code (6 to 10 digits).", HTTP_BAD_REQUEST);

      const existing = await loadSettings(admin, businessId);
      const { data: secret } = await admin.from("kra_etims_secrets").select("cmc_key").eq("business_id", businessId).maybeSingle();
      const sameDevice = !!existing && existing.kra_pin === pin && existing.branch_id === branchId && existing.device_serial === deviceSerial &&
        existing.environment === environment;

      let cmcKey: string | null = sameDevice ? secret?.cmc_key ?? null : null;
      let info: Record<string, string> = {};
      if (!cmcKey) {
        const init = await kraPost(environment, "/selectInitOsdcInfo", { tin: pin, bhfId: branchId, dvcSrlNo: deviceSerial });
        if (!ok(init)) {
          const message = init?.resultCd === "902"
            ? "KRA says this device is already installed. Ask KRA to reset it, or use the same details that were first connected."
            : kraMessage(init, "KRA did not accept these details.");
          await admin.from("kra_etims_settings").update({ status: "error", last_error: message, updated_at: new Date().toISOString() }).eq("business_id", businessId);
          return errorResponse(message, HTTP_BAD_REQUEST, "KRA_INIT_REJECTED");
        }
        info = ((init?.data as { info?: Record<string, string> } | undefined)?.info) ?? {};
        cmcKey = info.cmcKey ?? null;
        if (!cmcKey) return errorResponse("KRA accepted the details but sent no communication key.", HTTP_BAD_GATEWAY, "KRA_NO_KEY");
      }

      const now = new Date().toISOString();
      const { error: settingsError } = await admin.from("kra_etims_settings").upsert({
        business_id: businessId,
        environment,
        kra_pin: pin,
        branch_id: branchId,
        device_serial: deviceSerial,
        taxpayer_name: info.taxprNm ?? existing?.taxpayer_name ?? null,
        sdc_id: info.sdcId ?? existing?.sdc_id ?? null,
        mrc_no: info.mrcNo ?? existing?.mrc_no ?? null,
        item_class_code: itemClassCode,
        no_vat_tax_type: noVatTaxType,
        status: "connected",
        last_error: null,
        connected_at: now,
        // A different device or PIN starts its own invoice sequence.
        last_invoice_no: sameDevice ? existing.last_invoice_no : 0,
        updated_by: await staffName(),
        updated_at: now,
      });
      if (settingsError) throw settingsError;
      const { error: secretError } = await admin.from("kra_etims_secrets").upsert({ business_id: businessId, cmc_key: cmcKey, updated_at: now });
      if (secretError) throw secretError;
      if (!sameDevice) await admin.from("kra_etims_items").delete().eq("business_id", businessId);

      return jsonResponse({ success: true, connected: true, settings: publicSettings(await loadSettings(admin, businessId)) });
    }

    // ---------------------------------------------------------------- disconnect
    if (action === "disconnect") {
      const denied = await requirePermission(req, businessId, "settings.integrations");
      if (denied) return denied;
      await admin.from("kra_etims_secrets").delete().eq("business_id", businessId);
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

      const outcome = await sendSale(conn, transactionId);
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
