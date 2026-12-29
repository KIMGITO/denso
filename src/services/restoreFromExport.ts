// Bring back records from a full export ZIP (Settings > Export data > Bring back from a ZIP, 20261231079).
// Reads csv/<table>.csv as the export wrote it (supabase/functions/export-company/build.ts) and sends the rows
// to restore_from_export in batches. The database decides what may be written: permission per branch, never
// money or stock, only the columns the file carries.
import { unzipSync } from 'fflate';
import { getSupabase } from './supabaseClient';
import { toUserMessage } from '../utils/userError';

/** The kinds that may be brought back, parents first (scripts/db-backup.sh COMPANY_TABLES). */
export const RESTORE_KINDS = [
  { kind: 'delivery_zones', label: 'Delivery zones' },
  { kind: 'suppliers', label: 'Suppliers' },
  { kind: 'product_categories', label: 'Product categories' },
  { kind: 'expense_categories', label: 'Expense categories' },
  { kind: 'petty_cash_categories', label: 'Petty cash categories' },
  { kind: 'business_assets', label: 'Assets' },
  { kind: 'products', label: 'Products' },
  { kind: 'customers', label: 'Customers' },
  { kind: 'employees', label: 'Staff details' },
  { kind: 'recipes', label: 'Recipes' },
] as const;

export type RestoreKind = (typeof RESTORE_KINDS)[number]['kind'];
export type CsvRow = Record<string, string>;
type CountKey = 'missing' | 'changed' | 'inserted' | 'updated' | 'links_cleared' | 'other_branch' | 'erased';
export type RestoreCounts = Record<CountKey, number> & {
  /** Column -> how many records would change in it (Check shows it, so a file Excel changed stands out). */
  changed_columns: Record<string, number>;
};

/** Rows per call; the database takes at most 1000. */
const BATCH = 500;
const BOM = '﻿';

interface CsvState {
  records: string[][]; record: string[]; cell: string;
  quoted: boolean; quoteSeen: boolean; skipLf: boolean; started: boolean;
}

/** One character of a CSV file, into the state that is passed along (kept in place: files run to millions of characters).
 *  A quote inside a quoted cell is written twice; \r\n is one line break. */
function csvStep(s: CsvState, ch: string): CsvState {
  const st = s;
  if (st.skipLf && ch === '\n') { st.skipLf = false; return st; }
  st.skipLf = false;
  st.started = true;
  if (st.quoteSeen) {
    st.quoteSeen = false;
    if (ch === '"') { st.cell += '"'; return st; }
    st.quoted = false;
  }
  if (st.quoted) {
    if (ch === '"') st.quoteSeen = true; else st.cell += ch;
    return st;
  }
  if (ch === '"') { st.quoted = true; return st; }
  if (ch === ',') { st.record.push(st.cell); st.cell = ''; return st; }
  if (ch === '\r' || ch === '\n') {
    st.record.push(st.cell); st.records.push(st.record);
    st.record = []; st.cell = ''; st.started = false; st.skipLf = ch === '\r';
    return st;
  }
  st.cell += ch;
  return st;
}

/** A CSV file as rows of text cells keyed by the header. Quoted cells may hold commas, quotes and line breaks. */
export function parseCsv(text: string): CsvRow[] {
  const src = text.startsWith(BOM) ? text.slice(1) : text;
  const start: CsvState = { records: [], record: [], cell: '', quoted: false, quoteSeen: false, skipLf: false, started: false };
  const end = Array.from(src).reduce(csvStep, start);
  if (end.started) { end.record.push(end.cell); end.records.push(end.record); }
  const [header, ...body] = end.records;
  if (!header) return [];
  return body
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

/** A file's text, refusing one that isn't UTF-8 (Excel's plain "CSV" loses letters like é). */
function utf8Text(bytes: Uint8Array, name: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${name} was saved in a way that loses letters like é. Use the ZIP as it was downloaded, or save it as CSV UTF-8.`);
  }
}

/** The restorable kinds found in an export ZIP, with their rows. */
export function readExportZip(bytes: Uint8Array): Partial<Record<RestoreKind, CsvRow[]>> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name.startsWith('csv/') });
  } catch {
    throw new Error("This isn't a Denso export ZIP.");
  }
  if (Object.keys(files).length === 0) throw new Error("This isn't a Denso export ZIP.");
  return Object.fromEntries(RESTORE_KINDS
    .filter(({ kind }) => files[`csv/${kind}.csv`])
    .map(({ kind }) => [kind, parseCsv(utf8Text(files[`csv/${kind}.csv`], `${kind}.csv`))]));
}

/** Customers merged into another come after the rest, so the one they point to is already there. */
export function orderRows(kind: RestoreKind, rows: CsvRow[]): CsvRow[] {
  if (kind !== 'customers') return rows;
  return [...rows.filter((r) => !r.merged_into_id), ...rows.filter((r) => r.merged_into_id)];
}

const COUNT_KEYS: CountKey[] = ['missing', 'changed', 'inserted', 'updated', 'links_cleared', 'other_branch', 'erased'];
const ZERO: RestoreCounts = { missing: 0, changed: 0, inserted: 0, updated: 0, links_cleared: 0, other_branch: 0, erased: 0, changed_columns: {} };

/** Preview (apply false) or bring back (apply true) one kind, in batches. Stops on the first error. */
export async function restoreKind(
  businessId: string, kind: RestoreKind, rows: CsvRow[], apply: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<RestoreCounts> {
  const ordered = orderRows(kind, rows);
  const starts = Array.from({ length: Math.ceil(ordered.length / BATCH) }, (_, i) => i * BATCH);
  const add = (a: RestoreCounts, b: Partial<RestoreCounts>): RestoreCounts => {
    const cols = Object.entries(b.changed_columns ?? {})
      .reduce((acc, [col, n]) => ({ ...acc, [col]: (acc[col] ?? 0) + Number(n) }), a.changed_columns);
    const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, a[k] + Number(b[k] ?? 0)])) as Record<CountKey, number>;
    return { ...counts, changed_columns: cols };
  };
  // One batch after another: each waits for the last, so parents land before the rows that link to them.
  return starts.reduce<Promise<RestoreCounts>>(async (prev, from) => {
    const sum = await prev;
    const { data, error } = await getSupabase().rpc('restore_from_export', {
      p_business_id: businessId, p_table: kind, p_rows: ordered.slice(from, from + BATCH), p_apply: apply,
    });
    if (error) throw new Error(toUserMessage(error, 'Could not bring these records back.'));
    onProgress?.(Math.min(from + BATCH, ordered.length), ordered.length);
    return add(sum, (data ?? {}) as Partial<RestoreCounts>);
  }, Promise.resolve({ ...ZERO }));
}
