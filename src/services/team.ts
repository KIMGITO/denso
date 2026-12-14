// src/services/team.ts
// Workers and workspaces, through the database functions of 20261220001:
//   get_team(business)            the branch's workers, from the business's own records
//   save_team_member(b, user, {}) one save with every check; answers the saved worker
//   my_workspaces() / open_workspace(b) / leave_business(b)
// A missing function (an older database) is reported as null so callers can fall back.
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';
import { nameParts } from '../utils/personName';
import type { Employee, EmployeeRole, EmploymentStatus, PayPeriod, Workspace } from '../types';

/** PostgREST: "this function doesn't exist (yet) on the database". */
export const MISSING_FUNCTION = 'PGRST202';

export const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E";

/** What a save may change. Only the keys present are changed. */
export interface TeamMemberChanges {
  readonly name?: string;
  /** Take precedence over name on the server (20261231018). */
  readonly first_name?: string;
  readonly last_name?: string;
  readonly phone?: string;
  readonly avatar?: string;
  readonly role?: EmployeeRole;
  readonly employee_number?: string;
  readonly job_title?: string;
  readonly department?: string;
  readonly employment_status?: EmploymentStatus;
  readonly work_schedule?: string;
  readonly started_on?: string;
  readonly salary?: number | null;
  readonly pay_period?: PayPeriod;
}

interface TeamRow {
  readonly employee_id: string;
  readonly user_id: string;
  readonly business_id: string;
  readonly name: string | null;
  /** Not every database sends these; nameParts splits name when missing. */
  readonly first_name?: string | null;
  readonly last_name?: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly avatar: string | null;
  readonly role: EmployeeRole;
  readonly employee_number: string | null;
  readonly job_title: string | null;
  readonly department: string | null;
  readonly employment_status: EmploymentStatus | null;
  readonly work_schedule: string | null;
  readonly started_on: string | null;
  readonly pay?: { readonly salary: number | string | null; readonly pay_period: PayPeriod } | null;
}

interface WorkspaceRow {
  readonly business_id: string;
  readonly name: string;
  readonly logo_url: string | null;
  readonly tenant_id: string | null;
  readonly company: string | null;
  readonly role: EmployeeRole;
  readonly job_title: string | null;
  readonly billing?: { readonly status: string; readonly period_end: string | null } | null;
}

const salaryOf = (value: number | string | null): number | null => {
  if (value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** A database worker row as the app's Employee (id stays the person's id). */
export function mapTeamMember(row: TeamRow): Employee {
  return {
    id: row.user_id,
    employeeRecordId: row.employee_id,
    name: row.name || 'Team member',
    ...nameParts(row),
    role: row.role,
    email: row.email || '',
    phone: row.phone || '',
    pin: '',
    activeShiftId: null,
    tasks: [],
    avatar: row.avatar || DEFAULT_AVATAR,
    assignedBranches: [row.business_id],
    employeeNumber: row.employee_number || '',
    jobTitle: row.job_title || '',
    department: row.department || '',
    employmentStatus: row.employment_status || 'Active',
    workSchedule: row.work_schedule || '',
    startedOn: row.started_on || '',
    pay: row.pay === undefined ? undefined : row.pay && { salary: salaryOf(row.pay.salary), payPeriod: row.pay.pay_period },
  };
}

const mapWorkspace = (row: WorkspaceRow): Workspace => ({
  businessId: row.business_id,
  name: row.name,
  logoUrl: row.logo_url,
  tenantId: row.tenant_id,
  company: row.company,
  role: row.role,
  jobTitle: row.job_title,
  billing: row.billing ? { status: row.billing.status, periodEnd: row.billing.period_end } : null,
});

/** The branch's team, or null when the database is older than get_team. */
export async function fetchTeam(businessId: string): Promise<Employee[] | null> {
  const { data, error } = await getSupabase().rpc('get_team', { p_business_id: toUuid(businessId) });
  if (error?.code === MISSING_FUNCTION) return null;
  if (error) throw error;
  return ((data || []) as TeamRow[]).map(mapTeamMember);
}

/** Saves and answers the worker as saved. Errors carry the box (see utils/fieldErrors). */
export async function saveTeamMember(businessId: string, userId: string, changes: TeamMemberChanges): Promise<Employee | null> {
  const { data, error } = await getSupabase().rpc('save_team_member', {
    p_business_id: toUuid(businessId),
    p_user_id: toUuid(userId),
    p_profile: changes,
  });
  if (error?.code === MISSING_FUNCTION) return null;
  if (error) throw error;
  return mapTeamMember(data as TeamRow);
}

export interface WorkspaceList {
  readonly platformAdmin: boolean;
  readonly workspaces: readonly Workspace[];
}

export async function fetchWorkspaces(): Promise<WorkspaceList | null> {
  const { data, error } = await getSupabase().rpc('my_workspaces');
  if (error?.code === MISSING_FUNCTION) return null;
  if (error) throw error;
  const body = (data || {}) as { platform_admin?: boolean; workspaces?: WorkspaceRow[] };
  return { platformAdmin: body.platform_admin === true, workspaces: (body.workspaces || []).map(mapWorkspace) };
}

/** The server confirms the membership before a business opens. null = older database. */
export async function openWorkspace(businessId: string): Promise<Workspace | null> {
  const { data, error } = await getSupabase().rpc('open_workspace', { p_business_id: toUuid(businessId) });
  if (error?.code === MISSING_FUNCTION) return null;
  if (error) throw error;
  return mapWorkspace(data as WorkspaceRow);
}

export async function leaveBusiness(businessId: string): Promise<void> {
  const { error } = await getSupabase().rpc('leave_business', { p_business_id: toUuid(businessId) });
  if (error) throw error;
}
