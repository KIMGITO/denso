// Customer page helpers (docs/superpowers/specs/2026-12-05-customer-detail-design.md):
// balances, which actions work, what the pay sheet refuses, and the one activity timeline.
import { balanceSummary, payBlockReason, quickActionState } from "../features/customers/customerSummary";
import { buildTimeline, filterTimeline } from "../features/customers/customerTimeline";
import { messageTemplates } from "../features/customers/sheets/messageTemplates";
import { NO_EMAIL_PLACEHOLDER } from "../services/customerMerge";
import type { Customer, CustomerLedgerEntry, DebtPayment, Transaction } from "../types";
import { readFileSync, readdirSync } from "node:fs";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const cust = (extra: Partial<Customer>): Customer =>
  ({ id: "c1", name: "Jane Doe", phone: "0712345678", email: "jane@example.com", loyaltyPoints: 0, joinDate: "", tier: "Bronze", purchasesCount: 0, ...extra }) as Customer;

const MS_PER_DAY = 86_400_000;
const OWES_HALF = 1250.5;
const WALLET_DUST = -0.004;
const POINTS = 12;
const OWED = 100;
const OVER_OWED = 150;
const SOME = 50;
const SMALL_WALLET = 20;
const SALE_TOTAL = 500;
const PAID = 200;
const TOPUP = 100;
const SALE_DAYS_AGO = 1;
const OTHER_SALE_DAYS_AGO = 2;
const PAYMENT_DAYS_AGO = 3;
const TOPUP_DAYS_AGO = 10;
const NEAR_MS = 2000;
const IN_7_DAYS = 2;
const ALL_EVENTS = 3;

export function runCustomerDetailTests(runTest: Run) {
  runTest("Customer page: balanceSummary rounds to 2 decimals and never shows -0.00", () => {
    const s = balanceSummary(cust({ debtBalance: OWES_HALF, walletBalance: WALLET_DUST, loyaltyPoints: POINTS }));
    eq(s.owes, OWES_HALF, "owes");
    eq(s.owesText, "KSh 1,250.50", "owes text");
    eq(s.wallet, 0, "wallet");
    eq(s.walletText, "KSh 0.00", "wallet text");
    eq(s.points, POINTS, "points");
  });

  runTest("Customer page: quickActionState needs a phone for call/WhatsApp and a real email", () => {
    eq(quickActionState(cust({ phone: "", email: NO_EMAIL_PLACEHOLDER })), { call: false, whatsapp: false, email: false }, "nothing saved");
    eq(quickActionState(cust({ email: NO_EMAIL_PLACEHOLDER })), { call: true, whatsapp: true, email: false }, "phone only");
    eq(quickActionState(cust({})), { call: true, whatsapp: true, email: true }, "both");
  });

  runTest("Customer page: payBlockReason refuses what the money calls would refuse", () => {
    eq(payBlockReason("pay", 0, OWED, 0), "Enter an amount.", "no amount");
    eq(payBlockReason("pay", OVER_OWED, OWED, 0), "That is more than they owe.", "over the debt");
    eq(payBlockReason("pay", SOME, 0, 0), "They owe nothing.", "no debt");
    eq(payBlockReason("use", SOME, 0, SMALL_WALLET), "The wallet has less than this.", "wallet too small");
    eq(payBlockReason("topup", SOME, 0, 0), null, "top up");
    eq(payBlockReason("add", SOME, 0, 0), null, "add to debt");
    eq(payBlockReason("pay", OWED, OWED, 0), null, "pay exactly what is owed");
  });

  const now = new Date("2026-12-05T12:00:00Z");
  const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * MS_PER_DAY).toISOString();
  const sale = (id: string, customerId: string, daysAgo: number) =>
    ({ id, customerId, timestamp: iso(daysAgo), finalTotal: SALE_TOTAL, total: SALE_TOTAL, paymentMethod: "Cash", items: [] }) as unknown as Transaction;
  const payment: DebtPayment = {
    id: "dp1", businessId: "b", customerId: "c1", amountPaid: PAID, remainingDebt: 0,
    paymentMethod: "M-Pesa" as DebtPayment["paymentMethod"], recordedBy: "Ann", created_at: iso(PAYMENT_DAYS_AGO),
  };
  const ledger = (extra: Partial<CustomerLedgerEntry>): CustomerLedgerEntry =>
    ({ id: "l1", businessId: "b", customerId: "c1", type: "wallet_topup", amount: TOPUP, walletBalance: TOPUP, debtBalance: 0, recordedBy: "Ann", created_at: iso(TOPUP_DAYS_AGO), ...extra }) as CustomerLedgerEntry;

  const events = buildTimeline({
    customerId: "c1",
    transactions: [sale("s1", "c1", SALE_DAYS_AGO), sale("s2", "other", OTHER_SALE_DAYS_AGO)],
    debtPayments: [payment],
    ledger: [ledger({}), ledger({ id: "l2", type: "debt_payment", amount: PAID, referenceId: "dp1", created_at: iso(PAYMENT_DAYS_AGO) })],
  });

  runTest("Customer page: buildTimeline merges sales, payments and wallet, newest first, each movement once", () => {
    eq(events.map((e) => e.kind), ["sale", "payment", "wallet"], "kinds in order");
    eq(events.filter((e) => e.kind === "payment").length, 1, "the payment shows once");
    eq(events.some((e) => e.sale?.id === "s2"), false, "another customer's sale is left out");
  });

  runTest("Customer page: buildTimeline drops a ledger payment with no reference that matches a payment", () => {
    const near = new Date(Date.parse(payment.created_at ?? "") + NEAR_MS).toISOString();
    const evs = buildTimeline({
      customerId: "c1", transactions: [], debtPayments: [payment],
      ledger: [ledger({ id: "l3", type: "debt_payment", amount: PAID, created_at: near })],
    });
    eq(evs.length, 1, "one event");
  });

  runTest("Customer page: messageTemplates offers only the texts that fit the customer", () => {
    const labels = (c: Customer, pointsOn: boolean) => messageTemplates(c, "Kay Kays", pointsOn, "").map((t) => t.label);
    eq(labels(cust({}), false), ["Thank you"], "nothing owed, no wallet, points off");
    eq(labels(cust({ debtBalance: SALE_TOTAL }), false).slice(0, ALL_EVENTS), ["Payment reminder", "What they owe, item by item", "Thank you"], "owes");
    const reminder = messageTemplates(cust({ debtBalance: SALE_TOTAL }), "Kay Kays", false, "")[0].text;
    eq(reminder.includes("KSh 500.00"), true, "reminder has the 2-decimal amount");
    eq(labels(cust({ walletBalance: TOPUP }), true), ["Thank you", "Points", "Wallet"], "points on and a wallet");
  });

  runTest("Customer page: screens use shared boxes, 2-decimal money and no text under 12px", () => {
    const dir = "src/features/customers";
    const files = [
      "src/features/CustomersView.tsx",
      ...readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx")).map((f) => `${dir}/${f}`),
    ];
    const banned = ["<select", "<input", "<textarea", "toLocaleString(", "toFixed(", "text-[10px]", "text-[11px]"];
    const found = files.flatMap((f) => banned.filter((b) => readFileSync(f, "utf8").includes(b)).map((b) => `${f}: ${b}`));
    eq(found, [], "rule breaks");
  });

  runTest("Customer page: filterTimeline by kind and by date range", () => {
    eq(filterTimeline(events, "sale", "7days", now).map((e) => e.id), [events[0].id], "sales in 7 days");
    eq(filterTimeline(events, "all", "7days", now).length, IN_7_DAYS, "the 10-day-old top-up is outside 7 days");
    eq(filterTimeline(events, "wallet", "all", now).length, 1, "wallet only");
    eq(filterTimeline(events, "all", "30days", now).length, ALL_EVENTS, "all in 30 days");
  });
}
