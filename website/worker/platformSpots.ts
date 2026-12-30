// Small colour pictures for the platform's public pages (owner, 2026-12-30): flat vector drawings
// with no circle or tile behind them, in place of line icons and the circled pictures cut from the
// mock-ups. Drawn here as inline SVG (64 x 64), so the pages need no extra requests and stay sharp
// at any size. Decorative: the words beside each picture say the same, so screen readers skip them.

const D = '#0e6b3a'; // deep green
const G = '#2a9a48'; // green
const L = '#8fd19e'; // light green
const P = '#d8efd3'; // pale green
const A = '#f5a524'; // amber
const Y = '#fddf80'; // pale amber
const B = '#f2c477'; // cardboard
const BB = '#b5762a'; // cardboard edge
const R = '#e5533d'; // red
const K = '#16261c'; // ink

/** Stroke widths, in the 64-unit drawing. */
const THIN = 2;
const EDGE = 2.5;
const LINE = 3;
const BOLD = 3.5;
const THICK = 4;
const BAR = 5;
const TICK = 8;
/** A picture's size when the page gives none, in CSS pixels. */
const DEFAULT_PX = 48;

const line = (d: string, color: string, w = LINE) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const edge = (color: string, w = EDGE) => `stroke="${color}" stroke-width="${w}" stroke-linejoin="round"`;

const SPOTS = {
  price: `<path d="M30 8h18a4 4 0 0 1 4 4v18L28 54a4 4 0 0 1-5.7 0L10 41.7a4 4 0 0 1 0-5.7z" fill="${G}"/><circle cx="42" cy="18" r="4" fill="#fff"/>${line('M21 35l9 9M26 30l9 9', P)}<circle cx="50" cy="48" r="9" fill="${Y}" ${edge(A)}/>${line('M50 44v8', A, EDGE)}`,
  devices: `<rect x="8" y="14" width="38" height="26" rx="3" fill="#fff" ${edge(D)}/><rect x="12" y="18" width="30" height="18" rx="1" fill="${P}"/><path d="M4 44h46l-3 5H7z" fill="${G}"/><rect x="42" y="24" width="16" height="30" rx="3" fill="${D}"/><rect x="44.5" y="28" width="11" height="19" rx="1" fill="${L}"/><circle cx="50" cy="50.5" r="1.4" fill="#fff"/>`,
  offline: `<path d="M18 48h28a10 10 0 0 0 1-20 14 14 0 0 0-27-3 11.5 11.5 0 0 0-2 23z" fill="${P}" ${edge(G)}/>${line('M22 52v4M32 52v6M42 52v4', L)}${line('M10 10l44 44', R, THICK)}`,
  kra: `<path d="M16 6h22l12 12v37a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#fff" ${edge(D)}/><path d="M38 6v12h12z" fill="${P}" ${edge(D)}/>${line('M20 27h17M20 34h21M20 41h11', L)}<circle cx="45" cy="48" r="10" fill="${G}"/>${line('M40.5 48l3 3 6-6.5', '#fff')}`,
  privacy: `<path d="M32 5l21 8v15c0 14-9 24-21 30C20 52 11 42 11 28V13z" fill="${G}"/><path d="M32 5l21 8v15c0 14-9 24-21 30z" fill="${D}"/>${line('M26.5 29v-4a5.5 5.5 0 0 1 11 0v4', '#fff')}<rect x="23" y="29" width="18" height="14" rx="2.5" fill="#fff"/><circle cx="32" cy="36" r="2.4" fill="${D}"/>`,
  grace: `<rect x="7" y="12" width="40" height="38" rx="4" fill="#fff" ${edge(D)}/><path d="M7 16a4 4 0 0 1 4-4h32a4 4 0 0 1 4 4v7H7z" fill="${G}" ${edge(D)}/>${line('M17 7v9M37 7v9', D)}${line('M14 31h5M24 31h5M14 40h5', L, THICK)}<circle cx="46" cy="46" r="13" fill="${Y}" ${edge(A)}/>${line('M46 39v7l5 3', D)}`,
  chat: `<path d="M8 10h32a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H22l-9 8v-8H8a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4z" fill="${G}"/><circle cx="15" cy="23" r="2.6" fill="#fff"/><circle cx="24" cy="23" r="2.6" fill="#fff"/><circle cx="33" cy="23" r="2.6" fill="#fff"/><path d="M30 30h24a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-3v7l-8-7H30a4 4 0 0 1-4-4V34a4 4 0 0 1 4-4z" fill="${P}" ${edge(D)}/>${line('M33 39h18M33 45h11', D, EDGE)}`,
  receipt: `<path d="M14 6h36v52l-4.5-3-4.5 3-4.5-3-4.5 3-4.5-3-4.5 3-4.5-3-4.5 3z" fill="#fff" ${edge(D)}/>${line('M21 17h22M21 25h22M21 33h14', L)}${line('M21 43h22', G, BOLD)}`,
  cash: `<rect x="4" y="16" width="44" height="26" rx="3" fill="${L}" ${edge(D)} transform="rotate(-8 26 29)"/><rect x="12" y="24" width="46" height="26" rx="3" fill="${G}" ${edge(D)}/><circle cx="35" cy="37" r="7" fill="${P}"/>${line('M18 30h4M48 44h4', P)}<circle cx="52" cy="14" r="8" fill="${Y}" ${edge(A)}/>`,
  mpesa: `<rect x="14" y="4" width="30" height="56" rx="5" fill="${D}"/><rect x="17.5" y="10" width="23" height="40" rx="2" fill="#fff"/>${line('M22 37V24l7 8 7-8v13', G, BOLD)}<circle cx="29" cy="55" r="2" fill="${L}"/><circle cx="50" cy="46" r="10" fill="${Y}" ${edge(A)}/>${line('M45.5 46l3 3 5.5-6', D)}`,
  card: `<rect x="6" y="14" width="52" height="34" rx="5" fill="${G}"/><path d="M6 22h52v7H6z" fill="${D}"/><rect x="12" y="35" width="10" height="7" rx="1.5" fill="${Y}"/>${line('M30 39h20', P)}`,
  stock: `<path d="M20 8h24v22H20z" fill="#f6d39a" ${edge(BB)}/><path d="M8 30h24v24H8zM32 30h24v24H32z" fill="${B}" ${edge(BB)}/>${line('M32 8v7M20 30v7M44 30v7', BB, EDGE)}${line('M12 48h8M36 48h8', '#fff')}<circle cx="52" cy="14" r="8" fill="${G}"/>${line('M48.5 14l2.5 2.5 4.5-5', '#fff', EDGE)}`,
  report: `<rect x="10" y="10" width="42" height="48" rx="4" fill="#fff" ${edge(D)}/><rect x="22" y="5" width="18" height="10" rx="2.5" fill="${G}"/>${line('M19 49v-8M27 49V33M35 49v-12M43 49V25', G, BAR)}${line('M43 49V25', D, BAR)}`,
  morning: `<circle cx="32" cy="38" r="12" fill="${A}"/>${line('M32 13v5M14 21l3.5 3.5M50 21l-3.5 3.5M7 37h5M52 37h5', A)}<path d="M2 50c10-8 22-9 32-4s18 4 28-1v15H2z" fill="${G}"/><path d="M2 56c14-6 30-6 60-3v7H2z" fill="${D}"/>`,
  rush: `<circle cx="14" cy="24" r="6" fill="${L}"/><path d="M3 50a11 11 0 0 1 22 0z" fill="${L}"/><circle cx="50" cy="24" r="6" fill="${L}"/><path d="M39 50a11 11 0 0 1 22 0z" fill="${L}"/><circle cx="32" cy="18" r="8" fill="${G}"/><path d="M18 50a14 14 0 0 1 28 0z" fill="${G}"/><path d="M40 42h16l-1.5 16h-13z" fill="${A}" ${edge('#c46f0c', THIN)}/>${line('M44 42v-3a4 4 0 0 1 8 0v3', '#c46f0c', EDGE)}`,
  dish: `${line('M3 28h6M2 35h5', L)}<path d="M10 44a22 22 0 0 1 44 0z" fill="${G}"/>${line('M18 40a15 15 0 0 1 10-13', P)}<circle cx="32" cy="19" r="3.5" fill="${D}"/><rect x="5" y="44" width="54" height="6" rx="3" fill="${D}"/>`,
  closing: `<path d="M36 6a24 24 0 1 0 20 36A19 19 0 0 1 36 6z" fill="${D}"/><circle cx="49" cy="12" r="2.2" fill="${A}"/><path d="M55 22l1.6 3.4 3.4 1.6-3.4 1.6L55 32l-1.6-3.4-3.4-1.6 3.4-1.6z" fill="${A}"/><path d="M24 30h16v24l-2.7-1.8-2.6 1.8-2.7-1.8-2.7 1.8-2.6-1.8L24 54z" fill="#fff" ${edge(G, THIN)}/>${line('M28 37h8M28 43h6', L, EDGE)}`,
  delivery: `<path d="M4 16h32v28H4z" fill="${G}"/><path d="M36 24h12l10 10v10H36z" fill="${D}"/><path d="M40 28h7l5 6H40z" fill="${P}"/>${line('M10 25h14M10 31h9', P)}<circle cx="15" cy="46" r="6" fill="${K}"/><circle cx="15" cy="46" r="2.5" fill="#fff"/><circle cx="47" cy="46" r="6" fill="${K}"/><circle cx="47" cy="46" r="2.5" fill="#fff"/>`,
  shop: `<path d="M9 28h46v28H9z" fill="#fff" ${edge(D)}/><rect x="27" y="38" width="10" height="18" fill="${L}"/><rect x="14" y="36" width="9" height="8" rx="1" fill="${P}"/><rect x="41" y="36" width="9" height="8" rx="1" fill="${P}"/><path d="M6 16l4-8h44l4 8v5a6.5 6.5 0 0 1-13 0 6.5 6.5 0 0 1-13 0 6.5 6.5 0 0 1-13 0 6.5 6.5 0 0 1-13 0z" fill="${G}" ${edge(D)}/>${line('M21 8l-2 13M32 8v13M43 8l2 13', P, THIN)}`,
  growth: `<rect x="8" y="38" width="10" height="18" rx="2" fill="${L}"/><rect x="23" y="28" width="10" height="28" rx="2" fill="${G}"/><rect x="38" y="18" width="10" height="38" rx="2" fill="${D}"/>${line('M8 30l14-12 10 6 18-16', A)}${line('M43 8h7v7', A)}`,
  branches: `<rect x="6" y="22" width="22" height="36" rx="2" fill="${L}"/><rect x="24" y="8" width="30" height="50" rx="2" fill="${G}"/>${line('M31 16h4M43 16h4M31 26h4M43 26h4M31 36h4M43 36h4M11 31h4M11 40h4M11 49h4', P, THICK)}<rect x="35" y="46" width="8" height="12" fill="${D}"/>${line('M3 58h58', D)}`,
  website: `<rect x="4" y="10" width="50" height="38" rx="4" fill="#fff" ${edge(D)}/><path d="M4 14a4 4 0 0 1 4-4h42a4 4 0 0 1 4 4v5H4z" fill="${G}" ${edge(D)}/><circle cx="10" cy="14.5" r="1.5" fill="#fff"/><circle cx="15" cy="14.5" r="1.5" fill="#fff"/><rect x="10" y="25" width="14" height="10" rx="2" fill="${P}"/>${line('M28 27h18M28 33h10', L)}<path d="M40 36h18l-2 22H42z" fill="${A}" ${edge('#c46f0c', THIN)}/>${line('M45 36v-3a4 4 0 0 1 8 0v3', '#c46f0c', EDGE)}`,
  pin: `<ellipse cx="32" cy="58" rx="13" ry="3.5" fill="${P}"/><path d="M32 57S12 38 12 24a20 20 0 0 1 40 0c0 14-20 33-20 33z" fill="${G}"/><circle cx="32" cy="24" r="8" fill="#fff"/>`,
  sameprice: `<rect x="4" y="8" width="48" height="34" rx="3" fill="#fff" ${edge(D)}/><rect x="9" y="13" width="38" height="24" rx="1" fill="${P}"/>${line('M22 50h12M28 42v8', D)}<path d="M44 30h12a2 2 0 0 1 2 2v12L46 56 34 44z" fill="${A}"/><circle cx="52" cy="36" r="2.2" fill="#fff"/>`,
  alert: `<path d="M6 26h30v30H6z" fill="${B}" ${edge(BB)}/>${line('M21 26v8', BB, EDGE)}${line('M11 50h8', '#fff')}<path d="M45 10l16 30H29z" fill="${R}" ${edge('#b8321f', THIN)}/>${line('M45 21v9M45 35v.5', '#fff', BOLD)}`,
  match: `<rect x="6" y="8" width="26" height="44" rx="4" fill="${D}"/><rect x="9" y="13" width="20" height="30" rx="1.5" fill="#fff"/>${line('M13 22h12M13 28h8', L)}<path d="M36 12h22v40l-3.7-2.4-3.6 2.4-3.7-2.4-3.7 2.4-3.6-2.4L36 52z" fill="#fff" ${edge(D)}/>${line('M41 22h12M41 29h8', L)}<circle cx="32" cy="46" r="9" fill="${G}" stroke="#fff" stroke-width="2.5"/>${line('M27.5 46l3 3 5.5-6', '#fff')}`,
  email: `<rect x="5" y="14" width="54" height="38" rx="4" fill="#fff" ${edge(D)}/><path d="M5 18a4 4 0 0 1 4-4h46a4 4 0 0 1 4 4L32 38z" fill="${P}" ${edge(D)}/>${line('M8 48l16-14M56 48 40 34', L)}<circle cx="52" cy="14" r="7" fill="${A}"/>`,
  call: `<path d="M18 6l8 2 3 12-6 4a32 32 0 0 0 15 15l4-6 12 3 2 8c0 6-5 10-11 9C26 51 11 36 9 17 8 11 12 6 18 6z" fill="${G}"/>${line('M38 8a18 18 0 0 1 18 18M38 17a9 9 0 0 1 9 9', L)}`,
  tick: line('M12 33l13 13 28-28', G, TICK),
  tickLight: line('M12 33l13 13 28-28', L, TICK),
} as const;

export type SpotName = keyof typeof SPOTS;

/** One picture, px wide and high. cls adds a class for the page's own sizing. */
export function spot(name: SpotName, px = DEFAULT_PX, cls = ''): string {
  return `<svg class="sp${cls ? ` ${cls}` : ''}" viewBox="0 0 64 64" width="${px}" height="${px}" aria-hidden="true" focusable="false">${SPOTS[name]}</svg>`;
}

/** Every picture's name, for a preview sheet and the tests. */
export const SPOT_NAMES = Object.keys(SPOTS) as SpotName[];
