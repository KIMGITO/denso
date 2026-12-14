// src/utils/writtenCode.ts
// Matches handwriting to the shop's own product codes.
//
// Reading handwriting letter by letter is right only about 4 times in 10. But the shop's codes are
// known, so the question is easier: which of them does this line look most like, and how sure is
// that? The text reader gives, for each thin slice of the line from left to right ("step"), how
// likely each character is. Every product code is laid over those steps (the best alignment, as in
// CTC decoding), and whatever digits follow the code are the quantity.

/** Characters the reader knows, in its own order; class 0 is "nothing here". From scripts/models/build_code_reader.py. */
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,-/|!$+?:*×·&()#=' ";
export const CLASSES = CHARS.length + 1;

/** One line of writing as the reader saw it: `steps` rows of CLASSES likelihoods. */
export interface Reading { steps: number; probs: Float32Array }

export interface CodeMatch {
  code: string;
  /** Digits after the code, "" when there were none. */
  rest: string;
  /** How badly the code fits the writing, per character. 0 is a perfect fit. */
  doubt: number;
}

// What a pen-written character is mistaken for. Only digits can be digits and only letters
// letters, because a code's letters and digits have fixed places.
const LETTER_LIKE: Record<string, string> = {
  O: '0Q', I: '1l|!', Z: '27', S: '5$', G: '6', B: '8', T: '7+', L: '1', Q: '09', D: '0', A: '4', U: 'V', V: 'U', Y: '4',
};
const DIGIT_LIKE: Record<string, string> = {
  0: 'OoQDaU', 1: 'Il|/!i', 2: 'Zz', 4: 'Yy', 5: 'Ss', 6: 'Gb', 7: 'T?', 8: 'B', 9: 'gq', '.': ',·',
};
const LIKE_WEIGHT = 0.3;
// Written the same by hand, so the place in the code alone says which it is: no doubt is added.
const SAME_SHAPE: Record<string, string> = { O: '0', I: '1l|', 0: 'Oo', 1: 'Il|' };
/** Pens leave small, faint points, and losing one turns 1.5 into 15. */
const POINT_BOOST = 4;
/** Cost of other writing before or after the code ("2) TRFR533 Mala"). */
const OTHER_WRITING = 3;
const TINY = 1e-6;
const NEVER = -1e9;

const DIGITS = '0123456789.';
const GAPS = ' -x×*:=';

const logs = (r: Reading, chars: { c: string; weight: number }[]): Float64Array => {
  const at = chars.map(({ c, weight }) => ({ i: CHARS.indexOf(c) + 1, weight })).filter(({ i }) => i > 0);
  return Float64Array.from({ length: r.steps }, (_, t) =>
    Math.log(at.reduce((sum, { i, weight }) => sum + r.probs[t * CLASSES + i] * weight, TINY)));
};

const alike = (c: string, likes: string | undefined) =>
{
  const same = new Set([c, c.toLowerCase(), ...(SAME_SHAPE[c] ?? '')]);
  const near = Array.from(likes ?? '').filter((x) => !same.has(x));
  return [...Array.from(same, (x) => ({ c: x, weight: 1 })), ...near.map((x) => ({ c: x, weight: LIKE_WEIGHT }))];
};

/** The line letter by letter, for showing what was read. */
export function plainText({ steps, probs }: Reading): string {
  let text = '';
  let before = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    for (let i = 1; i < CLASSES; i++) if (probs[t * CLASSES + i] > probs[t * CLASSES + best]) best = i;
    if (best && best !== before) text += CHARS[best - 1];
    before = best;
  }
  return text.trim();
}

/** The likeliest quantity from step `from` on. `last` is the code's last digit, still being written there. */
function digitsFrom(from: number, steps: number, gap: Float64Array, digits: Float64Array[], last: string): string {
  let rest = '';
  let before = last;
  for (let t = from; t < steps; t++) {
    let best = '';
    let score = gap[t];
    digits.forEach((d, i) => { if (d[t] > score) { score = d[t]; best = DIGITS[i]; } });
    if (best && best !== before) rest += best;
    before = best;
  }
  return rest;
}

/**
 * The shop's codes this line could be, best first. `codes` are uppercase: made codes ("TRFR533")
 * may be followed by a quantity, others (typed by the shop) must be the whole line.
 */
export function matchCodes(reading: Reading, codes: readonly { code: string; made: boolean }[], keep = 3): CodeMatch[] {
  const { steps, probs } = reading;
  if (!steps) return [];
  const blank = Float64Array.from({ length: steps }, (_, t) => Math.log(probs[t * CLASSES] + TINY));
  const any = new Float64Array(steps);
  for (let t = 0; t < steps; t++) {
    let top = 0;
    for (let i = 0; i < CLASSES; i++) top = Math.max(top, probs[t * CLASSES + i]);
    any[t] = Math.log(top + TINY);
  }
  const best = any.reduce((a, b) => a + b, 0);
  const gapChars = logs(reading, Array.from(GAPS, (c) => ({ c, weight: 1 })));
  const gap = blank.map((b, t) => Math.max(b, gapChars[t]));
  const digits = Array.from(DIGITS, (c) =>
    logs(reading, alike(c, DIGIT_LIKE[c])).map((v) => (c === '.' ? Math.min(0, v + Math.log(POINT_BOOST)) : v)));

  // Cheapest way to spend the steps before the code, and after it: digits, or other writing.
  const before = new Float64Array(steps + 1);
  const quantityAfter = new Float64Array(steps + 1);
  const otherAfter = new Float64Array(steps + 1);
  for (let t = 0; t < steps; t++) before[t + 1] = before[t] + any[t];
  for (let t = steps - 1; t >= 0; t--) {
    let top = gap[t];
    for (const d of digits) top = Math.max(top, d[t]);
    quantityAfter[t] = quantityAfter[t + 1] + top;
    otherAfter[t] = otherAfter[t + 1] + any[t];
  }

  const seen = new Map<string, Float64Array>();
  const likelihood = (c: string, digit: boolean) => {
    const key = `${digit ? '#' : ''}${c}`;
    let found = seen.get(key);
    if (!found) seen.set(key, found = logs(reading, alike(c, (digit ? DIGIT_LIKE : LETTER_LIKE)[c])));
    return found;
  };

  const results = codes.map(({ code, made }) => {
    const marks = Array.from(code, (c) => likelihood(c, /\d/.test(c)));
    // States: gap, 1st character, gap, 2nd, … last character, gap.
    const n = marks.length * 2 + 1;
    let row = new Float64Array(n).fill(NEVER);
    let score = NEVER;
    let end = steps;
    let quantity = true;
    for (let t = 0; t < steps; t++) {
      const next = new Float64Array(n);
      const start = t ? before[t] - OTHER_WRITING : 0;
      for (let k = 0; k < n; k++) {
        let from = row[k];
        if (k) from = Math.max(from, row[k - 1]);
        if (k < 2) from = Math.max(from, start);
        // Straight from one character to a different one, with no gap between.
        if (k > 2 && k % 2 && code[(k - 1) / 2] !== code[(k - 3) / 2]) from = Math.max(from, row[k - 2]);
        next[k] = from + (k % 2 ? marks[(k - 1) / 2][t] : gap[t]);
      }
      row = next;
      const here = Math.max(row[n - 1], row[n - 2]);
      const withQuantity = here + (made ? quantityAfter[t + 1] : t === steps - 1 ? 0 : NEVER);
      const withOther = here + (made ? otherAfter[t + 1] - OTHER_WRITING : NEVER);
      if (Math.max(withQuantity, withOther) > score) {
        score = Math.max(withQuantity, withOther);
        end = t + 1;
        quantity = withQuantity >= withOther;
      }
    }
    return { code, made, end, quantity, doubt: Math.max(0, best - score) / marks.length };
  });
  return results
    .sort((a, b) => a.doubt - b.doubt)
    .slice(0, keep)
    .map(({ code, made, end, quantity, doubt }) => ({
      code, doubt,
      rest: made && quantity ? digitsFrom(end, steps, gap, digits, code[code.length - 1]) : '',
    }));
}
