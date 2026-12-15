// supabase/functions/kra-month-file/index.ts
// The monthly KRA file (Finance > KRA). Every plan has it; it is built from kra_tax_lines
// (20261231061), which every sale, invoice and credit note fills when it is saved.
//   POST { businessId, month: "YYYY-MM" }               the month's file          (kra.view)
//   POST { businessId, month: "YYYY-MM", submit: true } mark it submitted and keep its file (kra.manage)
// The answer is JSON: { name, file } with the xlsx in base64 (the app saves it), and on submit
// also { totals, path }.
// A submitted month's lines never change (a later line is filed in the next open month), so its
// file is the stored one; if storing it failed, it is built again from the same lines.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import {
  createUserClient,
  errorResponse,
  handleCors,
  jsonResponse,
  requirePermission,
  verifyUserMembership,
} from "../shared/cors.ts";
import { buildKraWorkbook, type TaxLine } from "./workbook.ts";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const BUCKET = "business-files";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** PostgREST hands out at most this many rows a request. */
const PAGE = 1000;
const NAME_MAX = 40;
/** Turnover Tax rate (percent) when a business has set none; the same default as kra_tax_profile. */
const DEFAULT_TOT_RATE = 1.5;
// A month: four-digit year, dash, two-digit month 01-12. Matches "2026-11"; rejects "2026-13", "26-11".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B4%7D-%280%5B1-9%5D%7C1%5B0-2%5D%29%24&testString=2026-11
const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
// Anything but letters and digits, for the file name. Matches " " and "&" in "Mama & Sons".
// https://regex101.com/?regex=%5B%5EA-Za-z0-9%5D%2B&testString=Mama%20%26%20Sons
const NOT_NAME = /[^A-Za-z0-9]+/g;
const LINE_COLUMNS = "id, kind, doc_number, occurred_at, tax_month, late, customer_name, customer_pin, item_name, quantity, unit_price, vat_type, taxable, vat, total, orig_doc_number, orig_date";

/** Every line filed in the month, page by page. */
async function monthLines(admin: SupabaseClient, businessId: string, firstDay: string): Promise<TaxLine[]> {
  const page = async (from: number): Promise<TaxLine[]> => {
    const { data, error } = await admin.from("kra_tax_lines").select(LINE_COLUMNS)
      .eq("business_id", businessId).eq("reported_month", firstDay)
      .order("occurred_at").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as TaxLine[];
    return rows.length < PAGE ? rows : [...rows, ...(await page(from + PAGE))];
  };
  return await page(0);
}

async function build(admin: SupabaseClient, businessId: string, month: string): Promise<{ bytes: Uint8Array; name: string }> {
  const firstDay = `${month}-01`;
  const [{ data: business }, { data: profile }, lines] = await Promise.all([
    admin.from("businesses").select("name").eq("id", businessId).maybeSingle(),
    admin.from("kra_tax_profile").select("vat_registered, kra_pin, tot_rate").eq("business_id", businessId).maybeSingle(),
    monthLines(admin, businessId, firstDay),
  ]);
  const name = String(business?.name ?? "Business");
  const bytes = await buildKraWorkbook({
    business: { name, pin: profile?.kra_pin ?? null, vatRegistered: profile?.vat_registered === true, totRate: Number(profile?.tot_rate ?? DEFAULT_TOT_RATE) },
    month,
    lines: lines.map((l) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price), taxable: Number(l.taxable), vat: Number(l.vat), total: Number(l.total) })),
  });
  return { bytes, name: fileName(name, month) };
}

const fileName = (business: string, month: string) => `KRA-${business.replace(NOT_NAME, "-").slice(0, NAME_MAX)}-${month}.xlsx`;

const reply = (name: string, bytes: Uint8Array, extra: Record<string, unknown> = {}) =>
  jsonResponse({ success: true, name, type: XLSX, file: encodeBase64(bytes), ...extra });

Deno.serve(async (req) => {
  const corsResp = handleCors(req);
  if (corsResp) return corsResp;
  try {
    const body = await req.json().catch(() => ({}));
    const businessId = String(body.businessId ?? "");
    const month = String(body.month ?? "");
    const submit = body.submit === true;
    if (!businessId) return errorResponse("businessId is required.", HTTP_BAD_REQUEST);
    if (!MONTH.test(month)) return errorResponse("Choose a month.", HTTP_BAD_REQUEST);

    const { errorResponse: authError } = await verifyUserMembership(req, businessId);
    if (authError) return authError;
    const denied = await requirePermission(req, businessId, ...(submit ? ["kra.manage"] : ["kra.view", "kra.manage"]));
    if (denied) return denied;

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: saved } = await admin.from("kra_tax_months").select("status, file_path")
      .eq("business_id", businessId).eq("tax_month", `${month}-01`).maybeSingle();

    if (submit) {
      if (saved?.status === "submitted") return errorResponse("This month is already marked as submitted.", HTTP_CONFLICT, "KRA_MONTH_SUBMITTED");
      // Lock the month first: from then on its lines can't change, so the file built next is final.
      const path = `${businessId}/kra/${month}-${Date.now()}.xlsx`;
      const { data: totals, error } = await createUserClient(req).rpc("kra_submit_month", {
        p_business_id: businessId, p_month: `${month}-01`, p_file_path: path,
      });
      if (error) return errorResponse(error.message, HTTP_BAD_REQUEST, "KRA_SUBMIT_REFUSED");
      const file = await build(admin, businessId, month);
      const { error: upError } = await admin.storage.from(BUCKET).upload(path, file.bytes, { contentType: XLSX, upsert: false });
      if (upError) console.error("[kra-month-file] storing the submitted file failed:", upError);
      return reply(file.name, file.bytes, { totals, path });
    }

    if (saved?.status === "submitted" && saved.file_path) {
      const { data: stored } = await admin.storage.from(BUCKET).download(saved.file_path);
      if (stored) {
        const { data: business } = await admin.from("businesses").select("name").eq("id", businessId).maybeSingle();
        return reply(fileName(String(business?.name ?? "Business"), month), new Uint8Array(await stored.arrayBuffer()), { stored: true });
      }
    }
    const file = await build(admin, businessId, month);
    return reply(file.name, file.bytes);
  } catch (err) {
    console.error("[kra-month-file] failed:", err);
    return errorResponse("Could not make the KRA file.", HTTP_SERVER_ERROR);
  }
});
