// The shop's receipt settings (integration_configurations, section "receipt"), read the same way
// by the app and by the email server.
import type { BusinessReceiptSettings, ExtraQrOption, PaperWidth, ReceiptBusiness } from "./types.ts";
import { PRINTER_PROFILES } from "./layout.ts";

/**
 * Values earlier versions shipped as defaults and saved into businesses' configs.
 * They describe the app's developer, not the shop, so they are treated as empty.
 */
const LEGACY_PLACEHOLDERS = new Set([
  "KayKay's",
  " Nairobi, Kenya",
  "+254 743 952 173",
  "codensons@gmail.com",
  "www.kaykays.co.ke",
  "N/A",
  "Welcome to KayKay's, Your Trusted App for your business!",
  "You were served using KayKay's POS Application!",
  "Get yourself one for your business.",
  "Contact KayKay's via +254743952173.",
  "Asante Sana! from KayKay's.",
  "https://kaykays.co.ke/verify",
]);

const EXTRA_QR: readonly ExtraQrOption[] = ["none", "business_website", "whatsapp_chat", "google_review", "custom_url"];
const NUMBER_FORMATS: readonly BusinessReceiptSettings["receiptNumberFormat"][] = ["PREFIX-INCREMENT", "PREFIX-YYYY-INCREMENT", "INCREMENT"];
const DATE_FORMATS: readonly BusinessReceiptSettings["dateFormat"][] = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "medium"];
const DEFAULT_VAT = 16;

/** Saved by the current settings screen: every value in it was chosen by the shop. */
export const SETTINGS_VERSION = 2;

function cleaner(stripLegacy: boolean) {
  const clean = (value: unknown): string => {
    if (typeof value !== "string") return "";
    return stripLegacy && LEGACY_PLACEHOLDERS.has(value) ? "" : value;
  };
  const pick = (saved: unknown, fallback = ""): string => clean(saved).trim() || fallback;
  return { clean, pick };
}

export function defaultReceiptSettings(business?: ReceiptBusiness): BusinessReceiptSettings {
  return {
    businessName: business?.name || "",
    address: business?.address || "",
    phone: business?.contactPhone || "",
    email: business?.contactEmail || "",
    website: "",
    pinNumber: "",
    registrationNumber: "",
    headerMessage: "",
    thankYouMessage: "Thank you for your business.",
    footerMessage: "",
    returnPolicy: "",
    receiptPrefix: "RCT",
    receiptNumberFormat: "PREFIX-YYYY-INCREMENT",
    paperWidth: "58mm",
    charsPerLine: 0,
    currencyFormat: business?.currency && business.currency.toLowerCase() !== "ksh" ? business.currency : "KSh",
    dateFormat: "DD/MM/YYYY",
    timeFormat: "24h",
    isTaxEnabled: business?.isTaxEnabled === true,
    taxPercentage: typeof business?.taxPercentage === "number" ? business.taxPercentage : DEFAULT_VAT,
    showBarcode: true,
    extraQr: "none",
    customQrUrl: "",
    autoPrint: false,
    openCashDrawer: false,
    timeZone: business?.timezone || undefined,
  };
}

/** Characters per line kept only when the printer can do it on that paper; 0 is the standard. */
export function validCharsPerLine(paper: PaperWidth, chars: unknown): number {
  const n = Number(chars);
  const options = PRINTER_PROFILES[paper];
  // The standard one is stored as 0, so a later change of paper keeps the standard.
  return options.slice(1).some((p) => p.columns === n) ? n : 0;
}

/** The stored config: whatever any version of the settings screen saved. */
export type SavedReceiptConfig = Readonly<Record<string, unknown>>;

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** Old configs said "A4", which printed on 80mm rolls. */
const PAPER_OF: Readonly<Record<string, PaperWidth>> = { "58mm": "58mm", "80mm": "80mm", A4: "80mm" };

/** Reads a stored config, including ones saved by older versions, into the current shape. */
export function normalizeReceiptSettings(saved: SavedReceiptConfig | null | undefined, business?: ReceiptBusiness): BusinessReceiptSettings {
  const base = defaultReceiptSettings(business);
  const s = saved || {};
  // Placeholders are only stripped from configs older versions wrote. Once the shop saves
  // from the current screen, what they typed is kept, even if it matches an old default.
  const { clean, pick } = cleaner(s.settingsVersion !== SETTINGS_VERSION);

  const paperWidth: PaperWidth = PAPER_OF[String(s.paperWidth)] ?? base.paperWidth;

  const savedQr: ExtraQrOption = oneOf(EXTRA_QR, s.extraQr) ? s.extraQr : "none";
  const extraQr: ExtraQrOption = !s.extraQr && s.showQrCode && oneOf(EXTRA_QR, s.qrCodeOption) ? s.qrCodeOption : savedQr;

  return {
    ...base,
    businessName: pick(s.businessName, base.businessName),
    address: pick(s.address, base.address),
    phone: pick(s.phone, base.phone),
    email: pick(s.email, base.email),
    website: pick(s.website),
    pinNumber: pick(s.pinNumber).toUpperCase(),
    registrationNumber: pick(s.registrationNumber),
    headerMessage: pick(s.headerMessage),
    thankYouMessage: typeof s.thankYouMessage === "string" ? clean(s.thankYouMessage) : base.thankYouMessage,
    footerMessage: pick(s.footerMessage),
    returnPolicy: pick(s.returnPolicy),
    receiptPrefix: typeof s.receiptPrefix === "string" ? s.receiptPrefix.trim() : base.receiptPrefix,
    receiptNumberFormat: oneOf(NUMBER_FORMATS, s.receiptNumberFormat) ? s.receiptNumberFormat : base.receiptNumberFormat,
    paperWidth,
    charsPerLine: validCharsPerLine(paperWidth, s.charsPerLine),
    currencyFormat: pick(s.currencyFormat, base.currencyFormat),
    dateFormat: oneOf(DATE_FORMATS, s.dateFormat) ? s.dateFormat : base.dateFormat,
    timeFormat: s.timeFormat === "12h" ? "12h" : "24h",
    showBarcode: s.showBarcode !== false,
    extraQr,
    customQrUrl: pick(s.customQrUrl),
    autoPrint: s.autoPrint === true,
    openCashDrawer: s.openCashDrawer === true,
  };
}

/**
 * The settings a receipt is drawn with: the saved ones, with address, phone and email following
 * Business settings (the saved copy only fills in what the business has not set), and tax and
 * time zone always the business's.
 */
export function receiptSettingsFor(saved: SavedReceiptConfig | null | undefined, business?: ReceiptBusiness): BusinessReceiptSettings {
  const settings = normalizeReceiptSettings(saved, business);
  if (!business) return settings;
  const own = (v: string | undefined, fallback: string) => (v || "").trim() || fallback;
  return {
    ...settings,
    address: own(business.address, settings.address),
    phone: own(business.contactPhone, settings.phone),
    email: own(business.contactEmail, settings.email),
    isTaxEnabled: business.isTaxEnabled === true,
    taxPercentage: typeof business.taxPercentage === "number" ? business.taxPercentage : settings.taxPercentage,
    timeZone: business.timezone || settings.timeZone,
  };
}
