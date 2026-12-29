// Bring back records from a full export ZIP (Settings > Export data > Bring back from a ZIP, 20261231079).
// Reads csv/<table>.csv as the export wrote it (supabase/functions/export-company/build.ts) and sends the rows
// to restore_from_export in batches. The database decides what may be written: permission per branch, never
// money or stock, only the columns the file carries.
import { strFromU8, unzipSync } from 'fflate';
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
export type RestoreCounts = {
  missing: number; changed: number; inserted: number; updated: number; links_cleared: number; other_branch: number;
};

/** Rows per call; the database takes at most 1000. */
const BATCH = 500;
const BOM = '﻿';

interface CsvState {
  records: string[][]; record: string[]; cell: string;
  quoted: boolean; quoteSeen: boolean; skipLf: boolean; started: boolean;
}

const endCell = (s: CsvState): CsvState => ({ ...s, record: [...s.record, s.cell], cell: '' });
const endRecord = (s: CsvState): CsvState => {
  const done = endCell(s);
  return { ...done, records: [...done.records, done.record], record: [], started: false };
};

/** One character of a CSV file. A quote inside a quoted cell is written twice; \r\n is one line break. */
function csvStep(prev: CsvState, ch: string): CsvState {
  if (prev.skipLf && ch === '\n') return { ...prev, skipLf: false };
  let s: CsvState = { ...prev, skipLf: false, started: true };
  if (s.quoteSeen) {
    s = { ...s, quoteSeen: false };
    if (ch === '"') return { ...s, cell: `${s.cell}"` };
    s = { ...s, quoted: false };
  }
  if (s.quoted) return ch === '"' ? { ...s, quoteSeen: true } : { ...s, cell: s.cell + ch };
  if (ch === '"') return { ...s, quoted: true };
  if (ch === ',') return endCell(s);
  if (ch === '\r' || ch === '\n') return { ...endRecord(s), skipLf: ch === '\r' };
  return { ...s, cell: s.cell + ch };
}

/** A CSV file as rows of text cells keyed by the header. Quoted cells may hold commas, quotes and line breaks. */
export function parseCsv(text: string): CsvRow[] {
  const src = text.startsWith(BOM) ? text.slice(1) : text;
  const start: CsvState = { records: [], record: [], cell: '', quoted: false, quoteSeen: false, skipLf: false, started: false };
  const end = Array.from(src).reduce(csvStep, start);
  const { records } = end.started ? endRecord(end) : end;
  const [header, ...body] = records;
  if (!header) return [];
  return body
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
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
    .map(({ kind }) => [kind, parseCsv(strFromU8(files[`csv/${kind}.csv`]))]));
}

/** Customers merged into another come after the rest, so the one they point to is already there. */
export function orderRows(kind: RestoreKind, rows: CsvRow[]): CsvRow[] {
  if (kind !== 'customers') return rows;
  return [...rows.filter((r) => !r.merged_into_id), ...rows.filter((r) => r.merged_into_id)];
}

const ZERO: RestoreCounts = { missing: 0, changed: 0, inserted: 0, updated: 0, links_cleared: 0, other_branch: 0 };

/** Preview (apply false) or bring back (apply true) one kind, in batches. Stops on the first error. */
export async function restoreKind(
  businessId: string, kind: RestoreKind, rows: CsvRow[], apply: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<RestoreCounts> {
  const ordered = orderRows(kind, rows);
  const starts = Array.from({ length: Math.ceil(ordered.length / BATCH) }, (_, i) => i * BATCH);
  const add = (a: RestoreCounts, b: Partial<RestoreCounts>): RestoreCounts =>
    Object.fromEntries((Object.keys(ZERO) as (keyof RestoreCounts)[]).map((k) => [k, a[k] + Number(b[k] ?? 0)])) as RestoreCounts;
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
