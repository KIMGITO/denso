// The parts of a full company export that don't touch the network (tested in
// supabase/tests/functions/export_build_test.ts): CSV text, secret columns, the README.

type Row = Record<string, unknown>;

/** One CSV cell: quoted when needed, objects as JSON, nothing for null. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The columns of these rows, in first-seen order, minus the secret ones. */
export function csvColumns(rows: Row[], secret: RegExp): string[] {
  const seen = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) if (!secret.test(key)) seen.add(key);
  return [...seen];
}

/** A whole CSV file. A byte-order mark first, so Excel reads names in any language correctly. */
export function toCsv(rows: Row[], secret: RegExp): string {
  const cols = csvColumns(rows, secret);
  const lines = [cols.map(csvCell).join(",")];
  for (const row of rows) lines.push(cols.map((c) => csvCell(row[c])).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

export interface ExportCounts {
  company: string;
  branches: string[];
  exportedAt: string;
  tables: Array<{ name: string; rows: number }>;
  files: number;
  filesSkipped: number;
}

/** README.txt: what is in the ZIP and how to read it. */
export function readme(c: ExportCounts): string {
  const withRows = c.tables.filter((t) => t.rows > 0);
  return [
    `Full data export of ${c.company}`,
    `Made: ${c.exportedAt} (UTC)`,
    `Branches: ${c.branches.join(", ") || "-"}`,
    "",
    "What is in this file",
    "- summary.xlsx: what was exported, with the number of records of each kind.",
    "- csv/<kind>.csv: every record of that kind, from the first day. Open in Excel, Google Sheets or any database tool.",
    "  Columns are as the system stores them: ids link the files together (for example transaction_items.transaction_id",
    "  is the id in transactions.csv). Amounts are in the shop's currency; dates and times are in UTC.",
    "- files/<folder>/...: uploaded pictures and documents (product pictures, logos, staff photos, receipts, files).",
    "",
    "Left out on purpose: passwords, PINs, payment provider keys and other secrets.",
    c.filesSkipped > 0
      ? `${c.filesSkipped} uploaded files were too large to fit in one download. They are still in the app; ask support for them.`
      : "Every uploaded file is included.",
    "",
    `Kinds of records with data: ${withRows.length} of ${c.tables.length}. Uploaded files: ${c.files}.`,
    "",
    ...withRows.map((t) => `${t.name}.csv  ${t.rows} records`),
    "",
  ].join("\r\n");
}
