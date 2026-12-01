// The email look: one palette, one type scale. A business's own colour replaces the amber accent,
// made dark enough to read where it is used as text.

export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

export const PALETTE = {
  page: "#F2F3F5",
  card: "#FFFFFF",
  ink: "#16191D",
  body: "#3B4048",
  muted: "#6B7280",
  rule: "#E4E6EA",
  wash: "#F7F8FA",
  amber: "#F59E0B",
  amberText: "#B45309",
  warn: "#B42318",
  good: "#067647",
} as const;

export interface Accent {
  /** Button and top-rule colour. */
  fill: string;
  /** Text on the button. */
  onFill: string;
  /** The colour when used as text on white (links, status). */
  text: string;
}

// A hex colour: matches "#f59e0b" and "#fff", rejects "red" and "url(x)".
// https://regex101.com/?regex=%5E%23(%5B0-9a-f%5D%7B3%7D%7C%5B0-9a-f%5D%7B6%7D)%24&flags=i&testString=%23f59e0b
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** WCAG AA contrast for normal text. */
const AA_TEXT = 4.5;
/** Each darkening step keeps 90% of the colour; 20 steps reach near black. */
const DARKEN_STEP = 0.9;
const MAX_STEPS = 20;
const CHANNEL_MAX = 255;
const HEX_BASE = 16;
const HEX_PAIR = 2;
const SHORT_HEX_LENGTH = 3;
const CHANNEL_STARTS = [0, 2, 4] as const;
// sRGB relative luminance (WCAG 2.x).
const SRGB_LINEAR_LIMIT = 0.03928;
const SRGB_LINEAR_DIVISOR = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_SCALE = 1.055;
const SRGB_GAMMA = 2.4;
const LUMA_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;
const CONTRAST_FLARE = 0.05;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const h = hex.slice(1);
  const full = h.length === SHORT_HEX_LENGTH ? h.split("").map((c) => c + c).join("") : h;
  return CHANNEL_STARTS.map((i) => parseInt(full.slice(i, i + HEX_PAIR), HEX_BASE)) as Rgb;
}

function toHex(c: Rgb): string {
  return "#" + c.map((v) => Math.max(0, Math.min(CHANNEL_MAX, Math.round(v))).toString(HEX_BASE).padStart(HEX_PAIR, "0")).join("");
}

function luminance(c: Rgb): number {
  return c
    .map((v) => v / CHANNEL_MAX)
    .map((s) => (s <= SRGB_LINEAR_LIMIT ? s / SRGB_LINEAR_DIVISOR : ((s + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_GAMMA))
    .reduce((sum, s, i) => sum + s * LUMA_WEIGHTS[i], 0);
}

export function contrast(a: string, b: string): number {
  const la = luminance(rgb(a));
  const lb = luminance(rgb(b));
  return (Math.max(la, lb) + CONTRAST_FLARE) / (Math.min(la, lb) + CONTRAST_FLARE);
}

/** The accent for a business colour (or amber). Text uses a darker shade until it reads on white. */
export function accentFor(color: unknown): Accent {
  if (typeof color !== "string" || !HEX.test(color)) {
    return { fill: PALETTE.amber, onFill: PALETTE.ink, text: PALETTE.amberText };
  }
  const fill = toHex(rgb(color));
  const onFill = contrast(fill, PALETTE.ink) >= contrast(fill, "#ffffff") ? PALETTE.ink : "#ffffff";
  // The first darker shade that reads on white (or the darkest one tried).
  const shades = Array.from({ length: MAX_STEPS + 1 }, (_, step) =>
    toHex(rgb(fill).map((v) => v * DARKEN_STEP ** step) as Rgb));
  const text = shades.find((shade) => contrast(shade, "#ffffff") >= AA_TEXT) ?? shades[MAX_STEPS];
  return { fill, onFill, text };
}

/** "#0f766e" -> [15, 118, 110]. */
export const hexToRgb = (hex: string): [number, number, number] => rgb(hex);
