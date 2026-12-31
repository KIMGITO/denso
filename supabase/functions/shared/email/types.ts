// What a template is given and what it returns. Payloads are built in the database
// (20261223001: fn_email_doc, the triggers and the schedule), so their fields are read loosely.
import type { Block } from "./blocks.ts";
import type { Brand } from "./layout.ts";

type Amount = number | string;

/** fn_email_shop: the business an email is from. */
export interface Shop {
  id?: string;
  name?: string;
  color?: string;
  email?: string;
  phone?: string;
  address?: string;
  host?: string;
  slug?: string;
  logo?: string;
  senderName?: string;
  replyTo?: string;
  footerNote?: string;
  poweredBy?: boolean;
  /** Set when replies come to the app's inbox (20261223002). */
  inboxKey?: string;
  /** The business's own sending domain, only while Resend says it is verified (20261226001). */
  sendingDomain?: string;
  /** The business's email handle on the platform domain (Business email add-on, 20261231030). */
  emailHandle?: string;
  /** A domain of its own whose mail reaches the inbox (own-domain email add-on, 20261231030). */
  receivingDomain?: string;
}

/** fn_email_platform: the platform's own look and links. */
export interface Platform {
  name?: string;
  senderName?: string;
  replyTo?: string;
  footerNote?: string;
  supportEmail?: string;
  appUrl?: string;
  /** An https logo for platform emails; unset = the web app's /email-logo.png. */
  logoUrl?: string;
  termsUrl?: string;
  /** The domain Resend receives mail for; unset = receiving is off. */
  inboundDomain?: string;
  downloads?: { android?: string; windows?: string; linux?: string };
}

/** An order line (website orders) or a stock line (low-stock list). */
export interface PayloadItem {
  name?: string;
  unit?: string;
  quantity?: Amount;
  unitPrice?: Amount;
  lineTotal?: Amount;
  stock?: Amount;
  min?: Amount;
}

/** One line of a platform bill. */
export interface BillLine {
  label?: string;
  amount?: Amount;
}

/** fn_next_bill: what the company pays next, and when. */
export interface Bill {
  lines?: BillLine[];
  price?: Amount;
  due_on?: string;
}

/** One piece of an email written in Compose (email_broadcasts.blocks, 20261231046). */
export type BroadcastBlock =
  | { t: "heading"; text: string }
  | { t: "text"; text: string }
  | { t: "image"; url: string; alt: string }
  | { t: "button"; label: string; url: string }
  | { t: "notice"; text: string };

/** Everything the database puts in an email's payload, by kind. */
export interface Payload {
  shop?: Shop;
  platform?: Platform;
  doc?: Doc;
  /** Emails written in Compose: the pieces, and this person's {{values}}. */
  broadcastSubject?: string;
  blocks?: BroadcastBlock[];
  values?: Record<string, string>;
  /** Subscription renewals (20261231037): the next bill (fn_next_bill keys), the saved card, tries. */
  plan_name?: string;
  due_on?: string;
  price?: Amount;
  card_fee?: Amount;
  /** What the bill is made of (fn_next_bill, 20261231042). */
  lines?: BillLine[];
  /** The next bill, on reminders and "ended" emails. */
  bill?: Bill;
  cardLast4?: string;
  cardBrand?: string;
  cardEnd?: string;
  dueOn?: string;
  try?: Amount;
  of?: Amount;
  paid_up_to?: string;
  pay_path?: string;
  plan?: string;
  cycle?: string;
  billing_cycle?: string;
  from?: string;
  /** Platform payment emails (20261231012): who paid, for what, and what an admin should do. */
  company?: string;
  what?: string;
  hours?: Amount;
  paymentId?: string;
  actions?: string[];
  /** Erased once the email is finished (invitation codes). */
  secret?: { code?: string };
  /** The recipient's own first name (a row's first_name, 20261231018); {{first_name}} prefers it to splitting toName. */
  to_first_name?: string;
  // codes sent straight away (send-email)
  code?: string;
  expiryMinutes?: number;
  // team
  inviter?: string;
  invitedBy?: string;
  expiresOn?: string;
  role?: string;
  expiresAt?: string;
  supplier?: string;
  existingAccount?: boolean;
  message?: string;
  sentBy?: string;
  member?: string;
  oldRole?: string;
  newRole?: string;
  // account and security
  userEmail?: string;
  at?: string;
  newEmail?: string;
  userAgent?: string;
  ip?: string;
  // subscription
  planName?: string;
  paidUntil?: string;
  oldPlan?: string;
  change?: string;
  daysLeft?: number;
  trialEnd?: string;
  // full export (20261231027)
  url?: string;
  size?: number;
  rows?: number;
  files?: number;
  // maintenance windows (20261231026)
  startsAt?: string;
  endedAt?: string;
  kind?: string;
  scope?: string;
  // backup failed (20261231029)
  environment?: string;
  failedAt?: string;
  step?: string;
  lastGoodAt?: string | null;
  runUrl?: string;
  // deleting a company (20261227001)
  deleteOn?: string;
  deletedAt?: string;
  stillSuspended?: boolean;
  /** Unpaid company deleted: the owner's sign-in was deleted too (20261231016). */
  loginDeleted?: boolean;
  // money
  amount?: Amount;
  balance?: Amount;
  method?: string;
  reference?: string;
  supplierName?: string;
  purchaseRef?: string;
  requestedBy?: string;
  reason?: string;
  /** Back in stock (20261231088): the product that came back. */
  productId?: string;
  productName?: string;
  // digests
  items?: ReadonlyArray<PayloadItem>;
  total?: Amount;
  out?: number;
  count?: number;
  /** Payment problems (report_payment_problem, 20261231013). */
  account?: string;
  mpesa_text?: string;
  // website orders (20261218003)
  orderNumber?: Amount;
  /** The order's public status page, "/track/<token>" on the shop's site. */
  trackingPath?: string;
  /** Bought through guest checkout: no account to open. */
  guest?: boolean;
  status?: string;
  fulfilment?: string;
  address?: string;
  zone?: string;
  subtotal?: Amount;
  deliveryFee?: Amount;
  discount?: Amount;
  pointsUsed?: number;
  promoCode?: string;
  paymentMethod?: string;
  paymentReference?: string;
  receiptNumber?: string;
  rider?: string;
  cancelReason?: string;
  holdEndsAt?: string;
  createdAt?: string;
  // adverts and messages
  headline?: string;
  body?: string;
  discountLabel?: string;
  ctaLabel?: string;
  landing?: string;
  link?: string;
  // inbox replies (20261223002)
  subject?: string;
  quoted?: string;
  quotedBy?: string;
  quotedAt?: string;
  inbox?: InboxRouting;
  image?: string;
  imageAlt?: string;
  endsAt?: string;
}

export interface DocLine {
  name?: string;
  unit?: string;
  quantity?: number | string;
  unitPrice?: number | string;
  total?: number | string;
  date?: string;
  balanceAfter?: number | string;
}

/** fn_email_doc's "doc": one document, read from its own record. */
export interface Doc {
  type: string;
  title: string;
  number: string;
  date?: string;
  party?: { label?: string; name?: string; phone?: string; email?: string };
  details?: ReadonlyArray<[string, string]>;
  lines?: ReadonlyArray<DocLine>;
  totals?: ReadonlyArray<{ label: string; amount: number | string }>;
  total?: number | string;
  paid?: number | string | null;
  balance?: number | string | null;
  status?: string;
  notes?: string;
  filename?: string;
  dueDate?: string;
  validUntil?: string;
  expectedDate?: string;
  period?: string;
  statement?: boolean;
  opening?: number | string;
  /** Subscription receipts. */
  planName?: string;
  periodFrom?: string;
  periodEnd?: string;
}

export interface Downloads {
  android: string;
  windows: string;
  linux: string;
  /** All releases, for anything else. */
  page: string;
}

export interface Links {
  /** The business's website (business emails), e.g. "https://shop.example". */
  site?: string;
  /** The web app, e.g. "https://app.example". */
  app?: string;
  downloads: Downloads;
  unsubscribe?: string;
}

export interface Ctx {
  kind: string;
  p: Payload;
  doc: Doc | null;
  brand: Brand;
  /** The business the email is about (or the platform name). */
  businessName: string;
  platformName: string;
  recipient: { name: string; first: string };
  links: Links;
}

/** The editable words of an email. intro may hold paragraphs separated by a blank line. */
export interface TemplateText {
  subject: string;
  preheader: string;
  heading: string;
  intro: string;
  button?: string;
  note?: string;
}

export interface Template {
  text: TemplateText;
  /** This kind's own {{variables}} (names must match email_kinds.variables). */
  vars?: (c: Ctx) => Record<string, string>;
  /** Fixed content after the intro: figures, tables, codes. Not editable. */
  body?: (c: Ctx) => Block[];
  /** Where the button goes; no link, no button. */
  link?: (c: Ctx) => string | undefined;
  /** Why they got it (footer). */
  why: string;
}

/** How an inbox reply is sent: from the conversation's mailbox, answers come back to its token. */
export interface InboxRouting {
  mailbox?: string;
  replyTo?: string;
  inReplyTo?: string;
  references?: string;
}
