// supabase/functions/kra-etims/digitax_send.ts
// Sends a shop's sales, refunds and stock through DigiTax. DigiTax takes a sale at once and signs
// it a few seconds later, so its id is saved the moment it is taken: from then on the sale is only
// looked up, never sent again.
import { type Conn, failed, HTTP_BAD_GATEWAY, HTTP_BAD_REQUEST, HTTP_CONFLICT, HTTP_NOT_FOUND, later, type Outcome, readSale } from "./conn.ts";
import { type CreditNoteLine, KraError, lineTotals, saleRows } from "./etims.ts";
import {
  accepted,
  digitaxCall,
  type DigitaxItem,
  digitaxMessage,
  digitaxSignature,
  existingSaleId,
  isShortOfStock,
  itemBody,
  refundBody,
  refundItems,
  saleBody,
  saleItems,
  signedOn,
  stockMove,
  type StockTarget,
} from "./digitax.ts";

const CHECK_EVERY_MS = 2000;
/** How long the till waits for the signature before leaving it to the queue. */
const TILL_WAIT_MS = 14_000;
const CHECK_AGAIN_MS = 20_000;
const BUSY_AGAIN_MS = 60_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const now = () => new Date().toISOString();
const said = (err: unknown, fallback: string) => (err instanceof KraError ? err.message : fallback);

type Table = { name: "kra_etims_receipts" | "kra_etims_credit_notes"; idColumn: "transaction_id" | "credit_note_id" };
const SALES: Table = { name: "kra_etims_receipts", idColumn: "transaction_id" };
const NOTES: Table = { name: "kra_etims_credit_notes", idColumn: "credit_note_id" };

type Claim = { attempts: number | null; provider_sale_id: string | null };

/** One sale or credit note on its way: its row, and how each ending is written on it. */
function tracker(c: Conn, table: Table, id: string, claim: Claim | null) {
  const attempts = Number(claim?.attempts ?? 0) + 1;
  const write = async (row: Record<string, unknown>) => {
    const { error } = await c.admin.from(table.name).update({ ...row, updated_at: now() }).eq(table.idColumn, id);
    if (error) throw error;
  };
  return {
    write,
    fail: async (message: string, code: string, status = HTTP_BAD_GATEWAY, more: Record<string, unknown> = {}): Promise<Outcome> => {
      await write({ status: "failed", attempts, last_error: message, next_attempt_at: later(attempts), ...more });
      return failed(message, code, status);
    },
    /** DigiTax took it. Saved before anything else, so it can't be sent twice. */
    taken: (saleId: string, more: Record<string, unknown> = {}) =>
      write({ provider: "digitax", provider_sale_id: saleId, environment: c.settings.environment, ...more }),
    waiting: async (): Promise<Outcome> => {
      await write({ status: "queued", next_attempt_at: new Date(Date.now() + CHECK_AGAIN_MS).toISOString() });
      return { ok: false, waiting: true, message: "KRA is still signing this sale. Try again in a minute.", code: "KRA_IN_PROGRESS", status: HTTP_CONFLICT };
    },
    signed: async (sale: Record<string, unknown>): Promise<Outcome> => {
      const row = {
        status: "signed", provider: "digitax", environment: c.settings.environment, attempts, last_error: null,
        ...digitaxSignature(sale, c.settings.kra_pin, c.settings.branch_id),
      };
      await write(row);
      const { data } = await c.admin.from(table.name).select("*").eq(table.idColumn, id).maybeSingle();
      return { ok: true, row: data ?? row };
    },
  };
}

type Tracker = ReturnType<typeof tracker>;

/** Looks a taken sale (or credit note) up until KRA's answer is in, or the wait is over. */
async function collect(c: Conn, t: Tracker, saleId: string, waitMs: number): Promise<Outcome> {
  const until = Date.now() + waitMs;
  while (true) {
    const reply = await digitaxCall(c.key, "GET", `/sales/${encodeURIComponent(saleId)}`);
    if (!accepted(reply)) {
      return t.fail(digitaxMessage(reply, "DigiTax can't find this sale under this shop's key."), "KRA_SALE_LOST", HTTP_NOT_FOUND);
    }
    if (reply.body.status === "FAILED") {
      // KRA refused it. The same number may be used again, so the next try sends it afresh.
      const why = String(reply.body.kra_response_message || "KRA did not sign this sale.");
      return t.fail(`KRA: ${why}`, "KRA_SALE_REJECTED", HTTP_BAD_GATEWAY, { provider_sale_id: null });
    }
    if (reply.body.status === "COMPLETED" && reply.body.receipt_signature) {
      if (signedOn(String(reply.body.etims_url ?? "")) !== c.settings.environment) return wrongSystem(c, t);
      return t.signed(reply.body);
    }
    if (Date.now() + CHECK_EVERY_MS > until) return t.waiting();
    await sleep(CHECK_EVERY_MS);
  }
}

/** The key belongs to the other system (a test key on live, or a live key on Denso POS Test): stop the connection. */
async function wrongSystem(c: Conn, t: Tracker): Promise<Outcome> {
  const message = c.settings.environment === "production"
    ? "This DigiTax key is for a test business, so KRA did not get this sale. Connect with the live key."
    : "This DigiTax key is a live key. Denso POS Test only takes the key of a DigiTax test business.";
  await c.admin.from("kra_etims_settings").update({ status: "error", last_error: message, updated_at: now() }).eq("business_id", c.settings.business_id);
  return t.fail(message, "KRA_WRONG_SYSTEM", HTTP_CONFLICT, { provider_sale_id: null });
}

/** A taken row belongs to the account it was sent through. */
const otherProvider = "This went to KRA another way. Connect that way again to finish it.";

// ── A sale ─────────────────────────────────────────────────────────────────────────────────────

export async function sendDigitaxSale(c: Conn, transactionId: string, wait: boolean): Promise<Outcome> {
  const { data: claim } = await c.admin.from(SALES.name).select("*").eq("transaction_id", transactionId).maybeSingle();
  const t = tracker(c, SALES, transactionId, claim);
  const waitMs = wait ? TILL_WAIT_MS : 0;
  try {
    if (claim?.provider_sale_id) return await collect(c, t, claim.provider_sale_id, waitMs);
    const read = await readSale(c, transactionId);
    if ("problem" in read) return t.fail(read.problem.message, read.problem.code, read.problem.status);
    const { tx, lines } = read;

    const rows = saleRows(tx, lines, c.settings.no_vat_tax_type);
    const productIds = new Map(lines.map((l) => [l.id, l.product_id]));
    const items = saleItems(rows, lineTotals(rows, Number(tx.final_total)), productIds, c.settings.item_class_code);
    const body = saleBody(transactionId, tx.timestamp, tx.payment_method, items);

    let reply = await digitaxCall(c.key, "POST", "/sales-with-items", body);
    if (isShortOfStock(reply)) {
      // DigiTax has not had this product's stock yet (or not all of it): send it, then the sale again.
      for (const it of items) if (it.productId) await syncStock(c, it.productId, it.qty);
      reply = await digitaxCall(c.key, "POST", "/sales-with-items", body);
    }
    const saleId = accepted(reply) ? String(reply.body.id) : existingSaleId(reply);
    if (!saleId) return t.fail(digitaxMessage(reply, "DigiTax did not take this sale."), "KRA_SALE_REJECTED");
    await t.taken(saleId, { items });
    return await collect(c, t, saleId, waitMs);
  } catch (err) {
    console.error("[kra-etims] digitax sale:", err);
    return t.fail(said(err, "Could not send this sale to DigiTax."), err instanceof KraError ? err.code : "KRA_UNREACHABLE");
  }
}

// ── A credit note ──────────────────────────────────────────────────────────────────────────────

export async function sendDigitaxCreditNote(c: Conn, creditNoteId: string, wait: boolean): Promise<Outcome> {
  const { admin, settings } = c;
  const { data: claim } = await admin.from(NOTES.name).select("*").eq("credit_note_id", creditNoteId).maybeSingle();
  if (!claim) return failed("Credit note not queued for KRA.", "KRA_NO_CREDIT_NOTE", HTTP_NOT_FOUND);
  const t = tracker(c, NOTES, creditNoteId, claim);
  const waitMs = wait ? TILL_WAIT_MS : 0;
  try {
    if (claim.provider_sale_id) return await collect(c, t, claim.provider_sale_id, waitMs);
    const { data: sale } = await admin.from(SALES.name).select("status, provider, provider_sale_id, invoice_no, items").eq("transaction_id", claim.transaction_id).maybeSingle();
    if (sale?.status !== "signed") return t.fail("Its sale has not been signed by KRA yet.", "KRA_SALE_NOT_SIGNED", HTTP_CONFLICT);
    if (sale.provider !== "digitax" || !sale.provider_sale_id) return t.fail(otherProvider, "KRA_OTHER_PROVIDER", HTTP_CONFLICT);

    const { data: note } = await admin.from("credit_notes").select("id, created_at").eq("id", creditNoteId).eq("business_id", settings.business_id).maybeSingle();
    if (!note) return t.fail("Credit note not found.", "KRA_NO_CREDIT_NOTE", HTTP_NOT_FOUND);
    const { data: lines } = await admin.from("credit_note_lines").select("transaction_item_id, name, quantity, line_total, pack_size").eq("credit_note_id", creditNoteId).order("id");
    if (!lines?.length) return t.fail("This credit note has no lines to report.", "KRA_NO_ITEMS", HTTP_BAD_REQUEST);
    const items = refundItems(lines as CreditNoteLine[], (sale.items ?? []) as DigitaxItem[]);
    if ("error" in items) return t.fail(items.error, "KRA_LINE_UNKNOWN", HTTP_BAD_REQUEST);

    const reply = await digitaxCall(c.key, "POST", "/credit-notes-with-barcode", refundBody(creditNoteId, sale.provider_sale_id, note.created_at, items));
    const noteId = accepted(reply) ? String(reply.body.id) : existingSaleId(reply);
    if (!noteId) return t.fail(digitaxMessage(reply, "DigiTax did not take this credit note."), "KRA_CREDIT_REJECTED");
    await t.taken(noteId, { org_invoice_no: sale.invoice_no });
    // DigiTax puts refunded goods back in stock even when the shop did not: compare them again.
    await queueStock(c, items.flatMap((it) => (it.productId ? [it.productId] : [])));
    return await collect(c, t, noteId, waitMs);
  } catch (err) {
    console.error("[kra-etims] digitax credit note:", err);
    return t.fail(said(err, "Could not send this credit note to DigiTax."), err instanceof KraError ? err.code : "KRA_UNREACHABLE");
  }
}

// ── Stock ──────────────────────────────────────────────────────────────────────────────────────

async function queueStock(c: Conn, productIds: string[]): Promise<void> {
  if (!productIds.length) return;
  const at = now();
  const rows = productIds.map((product_id) => ({
    product_id, business_id: c.settings.business_id, status: "queued", attempts: 0, next_attempt_at: at, queued_at: at, updated_at: at,
  }));
  const { error } = await c.admin.from("kra_etims_stock").upsert(rows);
  if (error) throw error;
}

/** The product's id at DigiTax and what it holds; registered with its stock the first time. */
async function digitaxItem(c: Conn, productId: string, t: StockTarget, stock: number): Promise<{ id: string; held: number }> {
  const { admin, settings } = c;
  const { data: known } = await admin.from("kra_etims_items").select("provider_item_id").eq("business_id", settings.business_id).eq("item_key", productId).maybeSingle();
  if (known?.provider_item_id) {
    const reply = await digitaxCall(c.key, "GET", `/items/${encodeURIComponent(known.provider_item_id)}`);
    if (accepted(reply)) return { id: known.provider_item_id, held: Number(reply.body.stock_quantity) };
    if (reply.status !== HTTP_NOT_FOUND) throw new KraError(digitaxMessage(reply, `DigiTax could not look up "${t.name}".`));
  }
  // Registering a product DigiTax already has returns the one it has, so this is safe to repeat.
  const body = itemBody(productId, t, settings.item_class_code, stock);
  const reply = await digitaxCall(c.key, "POST", "/items", body);
  if (!accepted(reply)) throw new KraError(digitaxMessage(reply, `DigiTax would not register "${t.name}".`));
  const id = String(reply.body.id);
  const { error } = await admin.from("kra_etims_items").upsert({
    business_id: settings.business_id, item_key: productId, item_code: String(reply.body.etims_item_code || id),
    item_class_code: body.item_class_code, tax_type: body.tax_type_code, provider_item_id: id,
  });
  if (error) throw error;
  return { id, held: Number(reply.body.stock_quantity) };
}

/** Makes DigiTax hold what the shop holds. `atLeast`: a sale about to be sent needs this much there. */
async function syncStock(c: Conn, productId: string, atLeast = 0): Promise<{ stock: number | null; busy: boolean }> {
  const { data, error } = await c.admin.rpc("fn_kra_stock_target", { p_product_id: productId }).maybeSingle();
  if (error) throw error;
  const t = data as StockTarget | null;
  if (!t) return { stock: null, busy: false };
  // Mid-send sales make the sum uncertain. A sale asking for stock can't wait; the queue compares again after it.
  if (t.busy && atLeast === 0) return { stock: null, busy: true };
  const wanted = Math.max(Number(t.target), atLeast);
  const item = await digitaxItem(c, productId, t, wanted);
  const move = stockMove(item.id, item.held, wanted, t);
  if (move) {
    const reply = await digitaxCall(c.key, "PUT", "/stock/adjust", move);
    if (!accepted(reply)) throw new KraError(digitaxMessage(reply, `DigiTax would not change the stock of "${t.name}".`));
  }
  return { stock: wanted, busy: false };
}

/** One product from the stock queue. A change made meanwhile has set it back to queued, and stays. */
export async function sendDigitaxStock(c: Conn, productId: string): Promise<boolean> {
  const started = now();
  const write = async (row: Record<string, unknown>) => {
    const { error } = await c.admin.from("kra_etims_stock").update({ ...row, updated_at: now() }).eq("product_id", productId).eq("status", "pending");
    if (error) throw error;
  };
  try {
    const done = await syncStock(c, productId);
    if (done.busy) await write({ status: "queued", next_attempt_at: new Date(Date.now() + BUSY_AGAIN_MS).toISOString() });
    else await write({ status: "synced", stock_sent: done.stock, synced_at: started, attempts: 0, last_error: null });
    return true;
  } catch (err) {
    console.error("[kra-etims] digitax stock:", err);
    const { data: row } = await c.admin.from("kra_etims_stock").select("attempts").eq("product_id", productId).maybeSingle();
    const attempts = Number(row?.attempts ?? 0) + 1;
    await write({ status: "failed", attempts, last_error: said(err, "Could not send this product's stock to DigiTax."), next_attempt_at: later(attempts) });
    return false;
  }
}
