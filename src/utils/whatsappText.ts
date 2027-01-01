// Building blocks for report text sent on WhatsApp (owner's layout, 2027-01-01).
// WhatsApp formatting: *bold*, _italic_, ~strike~, ``` fixed-width box ```, "- " bullets,
// "1. " numbered lines and "> " quotes. Spaces only line up inside a ``` box, so every
// label/value part of a report goes in one, with the values lined up on the right.
// The in-app viewer (MarkdownBlock) reads the same marks.
//
// Width (2027-01-01): a ``` box fits about 26 fixed-width characters per line on a 360 dp
// phone, the narrowest common screen (markdown-to-whatsapp measures 26 there). A longer line
// wraps and the columns fall apart, so nothing in a box is wider than WA_WIDTH: a row that does
// not fit puts its value on the next line, right-aligned, and a long label wraps at a space.

/** Fixed-width characters per line that fit the narrowest WhatsApp bubble. */
export const WA_WIDTH = 26;

/**
 * The underline under each part of a report: a full-width line in the fixed-width font (ASCII
 * underscores join into one line; box-drawing signs come from another font and can wrap).
 * A blank line goes above it, none below.
 */
export const WA_LINE = '```' + '_'.repeat(WA_WIDTH) + '```';

/** The divider lines to push: a blank line, then the underline. */
export const waDivider = (): string[] => ['', WA_LINE];

/** A row of a box: a label and its value. A label alone prints as it is (a sub-line). */
export type WaRow = [label: string, value?: string];

/** A rule inside a box, before a total. */
export const WA_RULE: WaRow = ['\u0000rule'];

/** Spaces between a label and its value, and the shortest rule. */
const GAP = 2;
const MIN_RULE = 8;

/** Text cut at spaces into lines of at most `width`; later lines keep the indent plus 2. */
function wrap(text: string, width: number): string[] {
  if (text.length <= width) return [text];
  const indent = text.match(/^ */)![0];
  const out: string[] = [];
  let cur = indent;
  for (const word of text.trim().split(/ +/)) {
    if (cur.trim() && `${cur} ${word}`.length > width) {
      out.push(cur);
      cur = `${indent}  ${word}`;
    } else cur = cur.trim() ? `${cur} ${word}` : `${cur}${word}`;
  }
  out.push(cur);
  return out;
}

/**
 * Rows in a ``` box: labels padded to the longest label and values right-aligned to the widest
 * value, so the second column lines up on the phone. A row that would make the box wider than
 * `width` goes on two lines: the label, then the value right-aligned to the same column.
 * Empty rows give nothing.
 */
export function waBox(rows: WaRow[], width = WA_WIDTH): string[] {
  if (!rows.some((r) => r !== WA_RULE)) return [];
  const valued = rows.filter((r) => r !== WA_RULE && r[1]);
  let inline = valued.filter((r) => r[0].length + GAP + (r[1] ?? '').length <= width);
  const lw = () => Math.max(0, ...inline.map((r) => r[0].length));
  const vw = () => Math.max(0, ...inline.map((r) => (r[1] ?? '').length));
  // Too wide together: the longest label goes on two lines until the rest fit.
  while (inline.length && lw() + GAP + vw() > width) {
    const longest = inline.reduce((a, b) => (b[0].length > a[0].length ? b : a));
    inline = inline.filter((r) => r !== longest);
  }
  const labelW = lw();
  const stackedW = Math.max(0, ...valued.filter((r) => !inline.includes(r)).map((r) => (r[1] ?? '').length));
  const col = Math.min(width, Math.max(inline.length ? labelW + GAP + vw() : 0, stackedW));
  const body = rows.flatMap((r) => {
    if (r === WA_RULE) return ['-'.repeat(Math.min(width, Math.max(col, MIN_RULE)))];
    const [label, value] = r;
    if (!value) return wrap(label, width);
    if (inline.includes(r)) return [`${label.padEnd(col - value.length)}${value}`];
    return [...wrap(label, width), value.padStart(col)];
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

/** What the owner calls each payment method. */
export const methodLabel = (m: string) => (m === 'M-Pesa' ? 'Till (M-Pesa)' : m);
