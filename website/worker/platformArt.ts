// Icons and pictures for the platform's public pages (redesign 2026-12-30, from the owner's mock-ups).
// Icons are line drawings in the style of Lucide (ISC licence), inline so the pages need no scripts
// and no extra requests. Pictures are cut from the owner's mock-ups by website/scripts/cut-platform-art.py
// into website/public/platform/art/ (background removed, the mock-ups' own logo painted out).
import { escapeHtml } from '../src/render';

const PATHS = {
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  report: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 18v-3M12 18v-6M16 18v-4"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>',
  wifiOff: '<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M2 2l20 20"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8M10 20v-5h4v5"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  devices: '<rect x="3" y="4" width="13" height="16" rx="2"/><rect x="14" y="9" width="7" height="12" rx="1.5"/>',
  fileCheck: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><rect x="9" y="11" width="6" height="5" rx="1"/><path d="M10 11V9a2 2 0 0 1 4 0v2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  bell: '<path d="M3 20h18M5 20a7 7 0 0 1 14 0M12 9V7M10 7h4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-8"/>',
  alert: '<path d="m10.3 3.9-8.2 14A2 2 0 0 0 3.8 21h16.4a2 2 0 0 0 1.7-3.1l-8.2-14a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-4l-3-4h-5"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  scale: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a4 4 0 0 0 6 0zM19 7l-3 7a4 4 0 0 0 6 0z"/>',
  pill: '<path d="m10.5 20.5 10-10a4.9 4.9 0 0 0-7-7l-10 10a4.9 4.9 0 0 0 7 7zM8.5 8.5l7 7"/>',
  milk: '<path d="M8 2h8M9 2v3l-2 4v11a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V9l-2-4V2M7 12h10"/>',
  chef: '<path d="M17 21H7M6 17h12M6 17v-3.3A4 4 0 1 1 9 6a3 3 0 0 1 6 0 4 4 0 1 1 3 7.7V17"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** An inline line icon; decorative (hidden from screen readers), since the words beside it say the same. */
/** Icon sizes in CSS pixels, by name: name|pixels. */
const SIZE_TEXT = `xs|16
sm|18
md|20
base|22
lg|24
xl|26
xxl|30`;
export type IconSize = 'xs' | 'sm' | 'md' | 'base' | 'lg' | 'xl' | 'xxl';
const SIZES = new Map(SIZE_TEXT.split('\n').map((l) => l.split('|')).map(([k, v]) => [k, Number(v)]));

export function icon(name: IconName, size: IconSize = 'base'): string {
  const px = SIZES.get(size);
  return `<svg class="ic" viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}

/** The pictures cut from the mock-ups: name|width|height in pixels (for width/height, so nothing jumps while loading). */
const ART_TEXT = `type-duka|442|262
type-milk|385|254
type-restaurant|430|254
type-chemist|420|270
restaurant-kiosk|858|461
chef|441|359
waiter-table|491|376
waiter|900|867
rider|486|356
stall-vendor|380|408
online-phone|640|860
basket|640|669
stall|640|681
milk-bar|1000|562
thumb-milk|52|54
thumb-bread|51|39
thumb-eggs|48|44
leaf-right|121|235
leaf-plans-l|260|744
leaf-plans-r|216|854
faq-bubble|142|142
leaf-faq-l|160|470
leaf-faq-r|196|520
shop-phone|445|455
scene-rider|555|355
scene-stall|515|390
os-pay|105|110
os-match|104|102
os-stock|103|102
os-offline|104|102
os-step1|53|73
os-step2|85|75
os-step3|79|70
os-tab-scene|700|655
os-tab-step1|81|94
os-tab-step2|98|94
os-tab-step3|85|92
os-tab-pay|112|114
os-tab-match|112|114
os-tab-stock|113|114
os-tab-offline|113|113
os-m-scene|620|326
r-kiosk|490|321
r-chef|350|275
r-waiter|405|291
r-ic1|117|115
r-ic2|116|115
r-ic3|115|115
r-ic4|115|115
r-tab-scene|700|753
r-tab-ic1|117|101
r-tab-ic2|116|120
r-tab-ic3|117|120
r-tab-ic4|117|120
r-m-scene|620|333
duka-hero|1000|590
milk-hero|900|536
chem-hero|880|493
duka-ic1|109|109
duka-ic2|109|110
duka-ic3|108|110
duka-ic4|108|110
milk-ic1|108|107
milk-ic2|103|104
milk-ic3|102|104
milk-ic4|103|104
chem-ic1|128|128
chem-ic2|128|128
chem-ic3|127|128
chem-ic4|127|128
milk-ill1|262|111
milk-ill2|302|103
milk-ill3|326|127
milk-ill4|302|116
chem-ill1|246|87
chem-ill2|262|87
chem-ill3|238|119
chem-ill4|222|76
f-hero|1600|960
f-queue|1200|900
f-payment-code|1200|900
f-owner-away|1200|900
f-offline|1200|900
f-low-stock|1200|900
f-owed|1200|900
f-books|1200|900
f-online-shop|1200|900
f-delivery|1200|900
f-customers-back|1200|900
f-team|1200|900
f-branches|1200|900
f-advisor|1200|900
f-devices|1200|900
f-closing-band|1800|600
milk-delivery-in|1200|900
milk-selling|1200|900
milk-regular|1200|900
milk-offline|1200|900
chem-stock|1200|900
chem-till|1200|900
chem-staff|1200|900
restaurant-offline|1200|900
food-delivery|1200|900
super-hero|1600|960
super-branches|1200|900
super-buying|1200|900
super-tills|1200|900
super-promotions|1200|900
beauty-hero|1600|960
beauty-stock|1200|900
beauty-loyalty|1200|900
beauty-online|1200|900
beauty-offline|1200|900
hardware-hero|1600|960
hardware-quotes|1200|900
hardware-credit|1200|900
hardware-stock|1200|900
hardware-delivery|1200|900
fashion-hero|1600|960
fashion-till|1200|900
fashion-stock|1200|900
fashion-online|1200|900
fashion-loyalty|1200|900
electronics-hero|1600|960
electronics-payments|1200|900
electronics-staff|1200|900
electronics-stock|1200|900
electronics-online|1200|900`;
const ART = new Map(ART_TEXT.split('\n').map((l) => l.split('|')).map(([n, w, h]) => [n, [Number(w), Number(h)]]));
/** A picture's name: a line of ART_TEXT. */
export type ArtName = string;

/** One picture. eager for the first screen's picture, lazy for the rest. alt '' when it only decorates. */
export function art(name: ArtName, alt: string, cls = '', eager = false): string {
  const [w, h] = ART.get(name) ?? [0, 0];
  return `<img class="art${cls ? ` ${cls}` : ''}" src="/platform/art/${name}.webp" width="${w}" height="${h}" alt="${escapeHtml(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}
