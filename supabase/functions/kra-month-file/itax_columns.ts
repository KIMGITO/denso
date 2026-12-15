// supabase/functions/kra-month-file/itax_columns.ts
// The column headers of the monthly KRA file's sales sheets, in iTax's order, in one place.
// PROVISIONAL: not yet checked against the iTax VAT3 return template. When the owner downloads the
// current template from iTax (Returns > File Return > VAT), copy its "sales to registered persons"
// and "sales to non-registered persons" headers here exactly, and update
// supabase/tests/functions/kra_month_file_test.ts with them.

/** One row per invoice to a buyer with a KRA PIN. */
export const ITAX_REGISTERED_COLUMNS = [
  "PIN of Purchaser",
  "Name of Purchaser",
  "Invoice Date",
  "Invoice Number",
  "Description of Goods / Services",
  "Taxable Value (Ksh)",
  "Amount of VAT (Ksh)",
] as const;

/** Totals per tax type of everything sold to buyers without a KRA PIN. */
export const ITAX_UNREGISTERED_COLUMNS = [
  "Tax Type",
  "Description",
  "Taxable Value (Ksh)",
  "Amount of VAT (Ksh)",
  "Total (Ksh)",
] as const;

export const ITAX_COLUMNS_CHECKED = false;
