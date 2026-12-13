// Asking a manager to approve a typed M-Pesa / Airtel code (design 2026-12-13), and marking a
// sale saved offline so the server can tell managers.
import { approvalState } from "../services/codeApproval";
import { tillSalePayload } from "../services/supabaseService";
import type { Transaction } from "../types";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runCodeApprovalTests(runTest: Run): void {
  runTest("Code approval: an unanswered request expires; a decided one keeps its answer", () => {
    const now = Date.parse("2026-12-13T10:00:00Z");
    const soon = "2026-12-13T10:05:00Z"; const past = "2026-12-13T09:55:00Z";
    eq(approvalState({ status: "pending", expires_at: soon }, now), "pending", "still open");
    eq(approvalState({ status: "pending", expires_at: past }, now), "expired", "too late");
    eq(approvalState({ status: "approved", expires_at: past }, now), "approved", "approved stays approved");
    for (const s of ["rejected", "cancelled", "used"] as const) eq(approvalState({ status: s, expires_at: soon }, now), s, s);
  });

  runTest("Offline sales reach the server marked offline; others don't", () => {
    const tx = {
      id: "6f1c8a40-0000-4000-8000-000000000001", businessId: "b1000000-0000-0000-0000-000000000000",
      total: 50, discount: 0, tax: 0, finalTotal: 50, paymentMethod: "M-Pesa", staffName: "Carl",
      timestamp: "2026-12-13T10:00:00Z", items: [], paymentRef: "QK12AB34CD",
    } as unknown as Transaction;
    eq(tillSalePayload({ ...tx, status: "Offline_Pending" } as unknown as Transaction, null).p_sale.offline, true, "queued on the device");
    eq(tillSalePayload({ ...tx, status: "Synced" } as unknown as Transaction, null).p_sale.offline, false, "saved online");
  });
}
