// src/services/problemReportService.ts
// Owners and admins report a problem to the developer. The ops-alert function saves the
// report (problem_reports, 20261224001) and sends it to the developer's Telegram; if the alert
// fails the report stays saved as "not sent" and can be sent again from the reports list. Personal details are scrubbed here
// first, the same way crash reports are.
import { networkService } from "./networkService";
import { Capacitor } from '@capacitor/core';
import { getSupabase } from './supabaseClient';
import { scrubPersonalData } from './crashReporter';
import { useUiStore } from '../stores/uiStore';

export type ProblemSeverity = 'blocking' | 'broken' | 'minor';

export const SEVERITY_LABEL: Record<ProblemSeverity, string> = {
  blocking: "We can't work",
  broken: 'Something is wrong',
  minor: 'Small issue or idea',
};

export interface ProblemReport {
  businessId: string;
  severity: ProblemSeverity;
  summary: string;
  details: string;
  /** The screen the problem happened on, as chosen in the form (null = not sure). */
  screen?: string | null;
}

export interface SentReport {
  reference: string;
  /** False when the report was saved but the alert to the developer did not go (it can be retried). */
  notified: boolean;
}

/** Reads the server's own message out of a functions.invoke error. */
async function serverMessage(error: unknown): Promise<string | null> {
  return (error as any)?.context?.json?.().then((d: any) => d?.error ?? null).catch(() => null) ?? null;
}

/**
 * Saves the report and alerts the developer. Resolves only when the server confirms it saved
 * the report (a reference came back); otherwise throws with a message the user can read.
 */
export async function sendProblemReport(report: ProblemReport): Promise<SentReport> {
  const { data, error } = await getSupabase().functions.invoke('ops-alert', {
    body: {
      action: 'report',
      businessId: report.businessId,
      severity: report.severity,
      summary: scrubPersonalData(report.summary.trim()).slice(0, 200),
      details: scrubPersonalData(report.details.trim()).slice(0, 4000),
      screen: report.screen === undefined ? useUiStore.getState().activeTab : report.screen,
      platform: Capacitor.getPlatform(),
      appVersion: __APP_VERSION__,
      appCommit: __APP_COMMIT__,
    },
  });
  if (error) {
    throw new Error(
      (await serverMessage(error))
        || (networkService.isOnline() ? "The report couldn't be sent. Please try again in a minute." : "You're offline. Connect and try again."),
    );
  }
  if (!data?.success || !data?.reference) {
    throw new Error("The report wasn't saved. Please try again.");
  }
  return { reference: String(data.reference), notified: data.notified === true };
}

export type ReportStatus = 'open' | 'in_progress' | 'resolved';
export type NotifyStatus = 'pending' | 'sent' | 'failed';

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: 'Open',
  in_progress: 'Being looked at',
  resolved: 'Fixed',
};

export interface SavedProblemReport {
  id: string;
  reference: string;
  businessId: string;
  businessName: string | null;
  reporter: string;
  severity: ProblemSeverity;
  summary: string;
  details: string | null;
  screen: string | null;
  platform: string | null;
  appVersion: string | null;
  status: ReportStatus;
  statusNote: string | null;
  statusBy: string | null;
  notifyStatus: NotifyStatus;
  notifyAttempts: number;
  notifyError: string | null;
  notifiedAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

/**
 * Reports for one business (needs support.report), or every business when businessId is
 * null (platform admins). filter: a status, 'unsent' (alert not delivered) or 'not_resolved'.
 */
export async function loadProblemReports(businessId: string | null, filter: string | null = null): Promise<SavedProblemReport[]> {
  const { data, error } = await getSupabase().rpc('get_problem_reports', { p_business_id: businessId, p_status: filter });
  if (error) throw error;
  return (data ?? []) as SavedProblemReport[];
}

/** Sends a saved report's alert to the developer again. Resolves with whether it went. */
export async function retryProblemReport(reportId: string): Promise<boolean> {
  const { data, error } = await getSupabase().functions.invoke('ops-alert', { body: { action: 'retry', reportId } });
  if (error) throw new Error((await serverMessage(error)) || "Couldn't send it again. Check your connection.");
  return data?.notified === true;
}

/** Platform admins: open / being looked at / fixed. */
export async function setProblemReportStatus(reportId: string, status: ReportStatus, note?: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_problem_report_status', { p_id: reportId, p_status: status, p_note: note ?? null });
  if (error) throw error;
}
