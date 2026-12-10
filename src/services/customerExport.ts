// src/services/customerExport.ts
// One customer's own data as one Excel workbook (20261231027), for a Data Protection Act request:
// the profile, then a sheet per kind of record that names them (sales, items, payments, debts,
// invoices, points, messages...). The database gathers it (customer_data_export: customers.export,
// secret columns left out, logged); this only lays it out and saves it.
import ExcelJS from 'exceljs';
import { getSupabase } from './supabaseClient';
import fileService from '../core/native/FileService';

type Row = Record<string, unknown>;
/** Excel allows 31 characters in a sheet name. */
const SHEET_NAME_MAX = 31;

const cell = (v: unknown): string | number | boolean | null =>
  v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : (v as string | number | boolean);

function addSheet(wb: ExcelJS.Workbook, name: string, rows: Row[]): void {
  const ws = wb.addWorksheet(name.replace(/_/g, ' ').slice(0, SHEET_NAME_MAX), { views: [{ state: 'frozen', ySplit: 1 }] });
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  ws.addRow(cols).font = { bold: true };
  for (const r of rows) ws.addRow(cols.map((c) => cell(r[c])));
  ws.columns.forEach((c) => { c.width = 18; });
}

/** Builds and saves the workbook. Returns the file name. */
export async function exportCustomerData(customerId: string, customerName: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('customer_data_export', { p_customer_id: customerId });
  if (error) throw error;
  const out = data as { customer: Row; records: Record<string, Row[]>; exported_at: string };
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Denso';
  const profile = wb.addWorksheet('Profile');
  profile.addRow(['Data held about', customerName]).font = { bold: true };
  profile.addRow(['Exported', new Date(out.exported_at).toLocaleString('en-KE')]);
  profile.addRow([]);
  for (const [k, v] of Object.entries(out.customer ?? {})) profile.addRow([k.replace(/_/g, ' '), cell(v)]);
  profile.getColumn(1).width = 24;
  profile.getColumn(2).width = 48;
  for (const [table, rows] of Object.entries(out.records ?? {})) addSheet(wb, table, rows);
  const buffer = await wb.xlsx.writeBuffer();
  const safe = customerName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer';
  const filename = `${safe}-data-${new Date().toISOString().slice(0, 10)}.xlsx`;
  await fileService.saveFile(filename, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return filename;
}
