// A manager approves a typed M-Pesa / Airtel code from their own phone (design 2026-12-13).
// The cashier asks when the money hasn't arrived; the database lets the sale through only with
// an approval for that code and amount, used once (20261231051_sale_code_proof.sql).
import { getSupabase } from "./supabaseClient";
import { listenTable } from "./realtimeHub";
import { toUuid } from "../utils/idUtils";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled" | "used";
export type ApprovalState = ApprovalStatus | "expired";

export interface CodeApproval {
  id: string;
  business_id: string;
  method: "M-Pesa" | "Airtel Money";
  code: string;
  amount: number;
  requested_by_name: string;
  status: ApprovalStatus;
  decided_by_name: string | null;
  expires_at: string;
  created_at: string;
}

/** What a request means now: a pending one past its time has expired. */
export function approvalState(row: Pick<CodeApproval, "status" | "expires_at">, now: number = Date.now()): ApprovalState {
  if (row.status === "pending" && Date.parse(row.expires_at) <= now) return "expired";
  return row.status;
}

export async function askApproval(businessId: string, method: string, code: string, amount: number): Promise<string> {
  const { data, error } = await getSupabase().rpc("request_sale_code_approval", {
    p_business_id: toUuid(businessId), p_method: method, p_code: code, p_amount: amount,
  });
  if (error) throw error;
  return data as string;
}

export async function decideApproval(id: string, approve: boolean): Promise<string> {
  const { data, error } = await getSupabase().rpc("decide_sale_code_approval", { p_id: id, p_approve: approve });
  if (error) throw error;
  return data as string;
}

export async function cancelApproval(id: string): Promise<void> {
  const { error } = await getSupabase().rpc("cancel_sale_code_approval", { p_id: id });
  if (error) throw error;
}

export async function getApproval(id: string): Promise<CodeApproval | null> {
  const { data, error } = await getSupabase().from("sale_code_approvals").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as CodeApproval | null) ?? null;
}

/** Requests still waiting for an answer in this branch (approvers only see them). */
export async function pendingApprovals(businessId: string): Promise<CodeApproval[]> {
  const { data, error } = await getSupabase().from("sale_code_approvals").select("*")
    .eq("business_id", toUuid(businessId)).eq("status", "pending")
    .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: true }).limit(20);
  if (error) throw error;
  return (data as CodeApproval[]) ?? [];
}

/** Calls back whenever the branch's requests change (realtime, plus a poll for weak lines). */
export function watchApprovals(businessId: string, onChange: () => void, pollMs = 5_000): () => void {
  const stop = listenTable("sale_code_approvals", `business_id=eq.${toUuid(businessId)}`, onChange);
  const timer = setInterval(onChange, pollMs);
  return () => { stop(); clearInterval(timer); };
}
