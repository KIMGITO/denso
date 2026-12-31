export type PaperWidth = "58mm" | "80mm";

/** Optional second QR code. Each option is a real link the business controls. */
export type ExtraQrOption = "none" | "business_website" | "whatsapp_chat" | "google_review" | "custom_url";

export type ReceiptNumberFormat = "PREFIX-INCREMENT" | "PREFIX-YYYY-INCREMENT" | "INCREMENT";

export interface BusinessReceiptSettings {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  /** The business's own KRA PIN, printed as text. Not a KRA verification. */
  pinNumber: string;
  registrationNumber: string;
  headerMessage: string;
  thankYouMessage: string;
  footerMessage: string;
  returnPolicy: string;
  receiptPrefix: string;
  receiptNumberFormat: ReceiptNumberFormat;
  /** Paper roll width; drives the printer, the PDF page and the on-screen preview. */
  paperWidth: PaperWidth;
  /**
   * 0 = standard for the paper (32 on 58mm, 48 on 80mm). The others pick the printer font and
   * head width to match (printerProfile in layout.ts): 42 on 58mm (small letters), 42 on 80mm
   * (512-dot printers), 64 on 80mm (small letters).
   */
  charsPerLine: number;
  currencyFormat: string;
  dateFormat: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD" | "medium";
  timeFormat: "12h" | "24h";
  isTaxEnabled: boolean;
  taxPercentage: number;
  showBarcode: boolean;
  extraQr: ExtraQrOption;
  customQrUrl: string;
  /** After a sale, open the receipt and go straight to choosing a printer. */
  autoPrint: boolean;
  /** Send the drawer-kick pulse when a new cash sale is printed (never on a reprint). */
  openCashDrawer: boolean;
  /** The business's time zone for the date and time printed (not saved with the settings). */
  timeZone?: string;
}

/** What the receipt needs from the business (the app's Business, or the businesses row). */
export interface ReceiptBusiness {
  name?: string;
  address?: string;
  contactPhone?: string;
  contactEmail?: string;
  currency?: string;
  isTaxEnabled?: boolean;
  taxPercentage?: number;
  timezone?: string;
}

/** One line of a saved sale, as the app's Transaction carries it. */
export interface ReceiptSaleItem {
  product?: { id?: string; name?: string; unit?: string; price?: number } | null;
  quantity: number;
  discountPercentage?: number;
  /** Sold as a pack (Tray of 30): quantity counts packs and price is the pack's (20261231090). */
  pack?: { name: string; size: number } | null;
}

/** The sale a receipt is drawn from: the app's Transaction, or the row the email server reads. */
export interface ReceiptSale {
  id: string;
  timestamp?: string;
  staffName?: string;
  customerId?: string | null;
  customerName?: string;
  paymentMethod: string;
  items?: ReceiptSaleItem[];
  total: number;
  discount: number;
  tax: number;
  finalTotal: number;
  isDelivery?: boolean;
  deliveryFee?: number;
  deliveryMode?: string;
  riderPay?: number;
  walletApplied?: number;
  paymentRef?: string;
  note?: string;
  promotionCode?: string;
  promotionDiscount?: number;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercentage: number;
  /** Line total after the line discount. */
  total: number;
}

/** What KRA eTIMS returned when it signed this sale. Only ever filled from a real response. */
export interface KraSignature {
  pin: string;
  branchId: string;
  invoiceNo: number;
  sdcId: string;
  mrcNo?: string;
  rcptNo: number;
  totRcptNo?: number;
  internalData: string;
  signature: string;
  signedAt?: string;
  qrUrl: string;
  environment: "sandbox" | "production";
}

export interface ReceiptContent {
  receiptId: string;
  receiptNumber: string;
  transactionDate: string;
  transactionTime: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  paymentMethodCode: string;
  paymentMethod: string;
  items: ReceiptItem[];
  /** Sum of item prices before any discount. */
  subtotal: number;
  /** Item and cart discounts together. */
  discount: number;
  taxTotal: number;
  taxRate: number;
  deliveryFee: number;
  /** Delivered free: the shop pays the rider. */
  freeDelivery?: boolean;
  /** The customer pays the rider this in cash on delivery; it is not part of our total. */
  payRiderOnDelivery?: number;
  grandTotal: number;
  amountPaid: number;
  /** Code of the money that paid (M-Pesa / Airtel code, bank reference). */
  paymentRef?: string;
  /** Part of the bill paid from the customer's wallet (credit sales). */
  walletPaid?: number;
  balanceDue: number;
  note?: string;
  /** A promotion or referral code and the part of `discount` it gave. */
  promotion?: { code: string; discount: number };
  /** Loyalty points: spent on this sale, earned from it, and the customer's balance. */
  loyalty?: { pointsUsed: number; pointsValue: number; pointsEarned: number; balance?: number };
  kra?: KraSignature;
  extraQr?: { url: string; caption: string };
  /** Refunds made on this sale (its credit notes): stamped REFUNDED on the receipt. */
  refund?: { total: number; numbers: string[]; full: boolean };
}
