// Building blocks for report text sent on WhatsApp (owner's layout, 2027-01-01).
// WhatsApp formatting: *bold*, _italic_, ~strike~, ``` fixed-width box ```, "- " bullets,
// "1. " numbered lines and "> " quotes. Spaces only line up inside a ``` box, so every
// label/value part of a report goes in one, with the values lined up on the right.
// The in-app viewer (MarkdownBlock) reads the same marks.

/** The line above and below each part of a report, with no blank lines around it. */
export const WA_LINE = '━━━━━━━━━━━━━━';

/** A row of a box: a label and its value. A label alone prints as it is (a sub-line). */
export type WaRow = [label: string, value?: string];

/** A rule inside a box, before a total. */
export const WA_RULE: WaRow = ['\u0000rule'];

/** Spaces between a label and its value, and the shortest rule. */
const GAP = 2;
const MIN_RULE = 8;

/**
 * Rows in a ``` box: labels padded to the longest label and values right-aligned to the widest
 * value, so the second column lines up on the phone. Empty rows give nothing.
 */
export function waBox(rows: WaRow[]): string[] {
  const valued = rows.filter((r) => r !== WA_RULE && r[1]);
  if (!rows.some((r) => r !== WA_RULE)) return [];
  const lw = Math.max(0, ...valued.map((r) => r[0].length));
  const vw = Math.max(0, ...valued.map((r) => (r[1] ?? '').length));
  const body = rows.map((r) => {
    if (r === WA_RULE) return '-'.repeat(Math.max(lw + GAP + vw, MIN_RULE));
    const [label, value] = r;
    return value ? `${label.padEnd(lw + GAP)}${value.padStart(vw)}` : label;
  });
  return ['```', ...body, '```'];
}

/** A bold title line. */
export const waTitle = (text: string) => `*${text.trim()}*`;

/** Text as a quote: every line starts with "> ". */
export const waQuote = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((l) => `> ${l.trim()}`.trimEnd());
