// "Your data is ready" (20261231027): the link to the full company export ZIP. Platform look.
import { day, num, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

const MB = 1_048_576;

/** "4.2 MB", or "less than 1 MB". */
function sizeText(bytes: unknown): string {
  const n = num(bytes);
  return n < MB ? "less than 1 MB" : `${(Math.round((n / MB) * 10) / 10).toString()} MB`;
}

export const EXPORTS: Readonly<Record<string, Template>> = {
  data_export_ready: {
    text: {
      subject: "Your {{company}} data is ready to download",
      preheader: "One ZIP file with every record and file. The link works until {{expires}}.",
      heading: "Your data is ready",
      intro: "Hello {{first_name}},\n\nEverything {{company}} has on {{platform_name}} is in one ZIP file ({{size}}): a summary workbook, one spreadsheet file (CSV) per kind of record from the very first day, and your uploaded pictures and files.\n\n{{delete_note}}\n\nThe link works until **{{expires}}**. After that, ask for a new export in Settings > Export data.",
      button: "Download the ZIP",
      note: "Keep the file somewhere safe: it holds your customers' details.",
    },
    vars: (c) => ({
      company: str(c.p.company) || "your company",
      expires: day(c.p.expiresAt),
      size: sizeText(c.p.size),
      delete_note: c.p.deleteOn
        ? `Your company is set to be deleted on **${day(c.p.deleteOn)}**. This is your copy to keep.`
        : "Nothing changes in the app: this is a copy.",
    }),
    link: (c) => str(c.p.url) || undefined,
    why: "You're getting this because you asked for a full export, or your company is being deleted.",
  },
};
