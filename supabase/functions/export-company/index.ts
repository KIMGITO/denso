// Builds full company exports (20261231027). Woken by the database (request_company_export, the
// before-delete trigger and the 5-minute run_data_exports job) with the service key; nobody else
// may call it. Who may ask is decided by the database (export.data), never here.
// Deploy: npx supabase functions deploy export-company --no-verify-jwt
//
// For each waiting export: every table holding the company's rows (export_company_tables) to one CSV
// each, secret columns left out; summary.xlsx; README.txt; the company's uploaded files up to
// MAX_FILE_BYTES in total. One ZIP to the private bucket data-exports, a signed link, and the database
// emails it. Expired exports' files are deleted here.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { zipSync, strToU8 } from "https://esm.sh/fflate@0.8.2";
import * as XLSX from "https://esm.sh/xlsx@0.18.5";
import { jsonResponse } from "../shared/cors.ts";
import { isServiceKey } from "../shared/guard.ts";
import { readme, toCsv, type ExportCounts } from "./build.ts";

const PAGE = 1000;
/** Uploaded files in one ZIP, in total (the function's memory is limited). */
const MAX_FILE_BYTES = 150 * 1_048_576;
/** Stop taking new exports after this, so one run ends well inside the function's time limit. */
const RUN_BUDGET_MS = 100_000;
const LINK_SECONDS_MIN = 7 * 86_400;
const HTTP_UNAUTHORIZED = 401;
const BUCKET = "data-exports";

interface ExportRow {
  id: string; tenant_id: string; business_id: string; reason: string; expires_at: string | null;
}

async function allRows(db: SupabaseClient, table: string, branchIds: string[]): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let ordered = true;
  for (let from = 0; ; from += PAGE) {
    let q = db.from(table).select("*").in("business_id", branchIds).range(from, from + PAGE - 1);
    if (ordered) q = q.order("id");
    let { data, error } = await q;
    if (error && ordered && from === 0) {
      // A table without an id column: read it unordered.
      ordered = false;
      ({ data, error } = await db.from(table).select("*").in("business_id", branchIds).range(0, PAGE - 1));
    }
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

async function build(db: SupabaseClient, e: ExportRow): Promise<void> {
  const { data: company } = await db.from("tenants").select("name, purge_after").eq("id", e.tenant_id).single();
  const { data: branches } = await db.from("businesses").select("id, name").eq("tenant_id", e.tenant_id);
  const branchIds = (branches ?? []).map((b: { id: string }) => b.id);
  const { data: tables, error: tErr } = await db.rpc("export_company_tables");
  if (tErr) throw new Error(tErr.message);
  const { data: pattern } = await db.rpc("export_secret_column_pattern");
  const secret = new RegExp(String(pattern), "i");

  const zip: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  const counts: ExportCounts = {
    company: company?.name ?? "Company", branches: (branches ?? []).map((b: { name: string }) => b.name),
    exportedAt: new Date().toISOString().slice(0, 16).replace("T", " "), tables: [], files: 0, filesSkipped: 0,
  };
  let rows = 0;
  for (const table of (tables ?? []) as string[]) {
    const data = await allRows(db, table, branchIds);
    counts.tables.push({ name: table, rows: data.length });
    rows += data.length;
    if (data.length) zip[`csv/${table}.csv`] = strToU8(toCsv(data, secret));
  }

  const { data: files } = await db.rpc("export_company_files", { p_tenant_id: e.tenant_id });
  let fileBytes = 0;
  for (const f of (files ?? []) as Array<{ bucket: string; name: string; size_bytes: number }>) {
    if (fileBytes + Number(f.size_bytes) > MAX_FILE_BYTES) { counts.filesSkipped++; continue; }
    const { data: blob } = await db.storage.from(f.bucket).download(f.name);
    if (!blob) { counts.filesSkipped++; continue; }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    fileBytes += bytes.length;
    zip[`files/${f.bucket}/${f.name}`] = [bytes, { level: 0 }];
    counts.files++;
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Full data export", counts.company], ["Made (UTC)", counts.exportedAt], ["Branches", counts.branches.join(", ")],
    ["Uploaded files", counts.files], [], ["Kind of record (file in csv/)", "Records"],
    ...counts.tables.filter((t) => t.rows > 0).map((t) => [t.name, t.rows]),
  ]), "Summary");
  zip["summary.xlsx"] = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  zip["README.txt"] = strToU8(readme(counts));

  const body = zipSync(zip, { level: 6 });
  const path = `${e.business_id}/${e.id}.zip`;
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, body, { contentType: "application/zip", upsert: true });
  if (upErr) throw new Error(`upload: ${upErr.message}`);
  const until = e.reason === "before_delete" && company?.purge_after ? new Date(company.purge_after).getTime() : 0;
  const seconds = Math.max(LINK_SECONDS_MIN, Math.ceil((until - Date.now()) / 1000));
  const safeName = counts.company.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "company";
  const { data: link } = await db.storage.from(BUCKET).createSignedUrl(path, seconds, { download: `${safeName}-data-${counts.exportedAt.slice(0, 10)}.zip` });
  const { error: finErr } = await db.rpc("data_export_finish", {
    p_id: e.id, p_ok: true, p_path: path, p_size: body.length, p_tables: counts.tables.length, p_rows: rows,
    p_files: counts.files, p_files_skipped: counts.filesSkipped, p_url: link?.signedUrl ?? null,
  });
  if (finErr) throw new Error(`finish: ${finErr.message}`);
}

Deno.serve(async (req) => {
  if (!(await isServiceKey(req))) return jsonResponse({ error: "not allowed" }, HTTP_UNAUTHORIZED);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const started = Date.now();

  // Old exports past their date: delete the file.
  const { data: expired } = await db.rpc("data_export_expired");
  const paths = ((expired ?? []) as Array<{ path: string | null }>).map((x) => x.path).filter((p): p is string => !!p);
  if (paths.length) await db.storage.from(BUCKET).remove(paths);

  let built = 0;
  while (Date.now() - started < RUN_BUDGET_MS) {
    const { data: e, error } = await db.rpc("data_export_claim");
    if (error || !e?.id) break;
    try {
      await build(db, e as ExportRow);
      built++;
    } catch (err) {
      console.error("[export-company]", e.id, (err as Error).message);
      await db.rpc("data_export_finish", {
        p_id: e.id, p_ok: false, p_path: null, p_size: null, p_tables: null, p_rows: null, p_files: null,
        p_files_skipped: null, p_url: null, p_error: (err as Error).message,
      });
    }
  }
  return jsonResponse({ built, expired: paths.length });
});
