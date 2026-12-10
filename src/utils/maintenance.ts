// src/utils/maintenance.ts
// What the app shows about maintenance windows (20261231026). The database is the rule; this only
// turns its state, or the copy on Cloudflare (/status.json on the platform address), into one notice.
// Platform admins are never blocked: they see a slim "you can still work" line instead.

export type MaintenanceMode = 'open' | 'read_only' | 'closed';

export interface MaintenanceUpcoming {
  startsAt: string;
  endsAt: string;
  reason: string;
  mode: MaintenanceMode;
}

export interface MaintenanceView {
  mode: MaintenanceMode;
  reason?: string;
  until?: string;
  upcoming?: MaintenanceUpcoming | null;
  endedAt?: string | null;
  incident?: string | null;
}

export interface MaintenanceNotice {
  tone: 'upcoming' | 'read_only' | 'closed' | 'back' | 'incident' | 'admin';
  text: string;
}

/** The reminder and the "we're back" line each last this long. */
const ONE_HOUR_MS = 3_600_000;

const MODES: MaintenanceMode[] = ['open', 'read_only', 'closed'];
const asMode = (m: unknown): MaintenanceMode => (MODES.includes(m as MaintenanceMode) ? (m as MaintenanceMode) : 'open');
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

// The guard's refusal: "MAINTENANCE|2026-12-14T20:30:00Z|Database upgrade".
// https://regex101.com/?regex=MAINTENANCE%5C%7C%28%5B%5E%7C%5D*%29%5C%7C%28.*%29&testString=MAINTENANCE%7C2026-12-14T20%3A30%3A00Z%7CDatabase%20upgrade
const REFUSAL = /MAINTENANCE\|([^|]*)\|(.*)/s;

/** The time and reason inside a maintenance refusal, or null for any other error. */
export function parseMaintenanceError(message: string | null | undefined): { until: string; reason: string } | null {
  const m = REFUSAL.exec(message ?? '');
  return m ? { until: m[1], reason: m[2].trim() } : null;
}

/** "23:30" today, "Sat 14 Dec, 22:00" another day. */
export function whenText(iso: string | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (d.toDateString() === now.toDateString()) return time;
  return `${d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** The text a refused save shows instead of the raw error. */
export function refusalText(message: string | null | undefined, now = new Date()): string | null {
  const r = parseMaintenanceError(message);
  if (!r) return null;
  const until = whenText(r.until, now);
  return `Read-only${until ? ` until ${until}` : ' for maintenance'}: ${r.reason || 'maintenance'}. Nothing can be saved until it ends.`;
}

/** From the database's maintenance_state(). */
export function fromDbState(s: Record<string, unknown> | null | undefined): MaintenanceView | null {
  if (!s) return null;
  const up = s.upcoming as Record<string, unknown> | null | undefined;
  return {
    mode: asMode(s.mode),
    reason: str(s.reason),
    until: str(s.until),
    upcoming: up && str(up.starts_at)
      ? { startsAt: up.starts_at as string, endsAt: (up.ends_at as string) ?? '', reason: (up.reason as string) ?? '', mode: asMode(up.mode) }
      : null,
    endedAt: str(s.ended_at) ?? null,
    incident: str(s.incident) ?? null,
  };
}

/** From the Cloudflare copy, for one company (null tenant = platform windows only). */
export function fromCloudStatus(s: Record<string, unknown> | null | undefined, tenantId: string | null | undefined): MaintenanceView | null {
  if (!s || typeof s !== 'object') return null;
  const platform = (s.platform ?? {}) as Record<string, unknown>;
  const companies = (s.companies ?? {}) as Record<string, Record<string, unknown>>;
  const mine = tenantId ? companies[tenantId] : undefined;
  // The stricter of the platform's and the company's window.
  const pick = [mine, platform].filter(Boolean).sort((a, b) => MODES.indexOf(asMode(b!.mode)) - MODES.indexOf(asMode(a!.mode)))[0] ?? platform;
  const applies = (x: Record<string, unknown>) => x.scope === 'platform' || (!!tenantId && x.tenant_id === tenantId);
  const up = (Array.isArray(s.upcoming) ? (s.upcoming as Record<string, unknown>[]) : []).find(applies);
  const ended = (Array.isArray(s.ended) ? (s.ended as Record<string, unknown>[]) : []).filter(applies)
    .map((e) => e.ended_at as string).sort().pop();
  const incident = s.incident as { message?: string } | null | undefined;
  const mode = asMode(pick.mode);
  return {
    mode,
    reason: str(pick.reason),
    until: str(pick.until),
    upcoming: up ? { startsAt: up.starts_at as string, endsAt: up.ends_at as string, reason: (up.reason as string) ?? '', mode: asMode(up.mode) } : null,
    endedAt: mode === 'open' ? ended ?? null : null,
    incident: str(incident?.message) ?? null,
  };
}

/**
 * One notice for the top of the app, or null. The 1-hour reminder comes back even if the person
 * hid the banner (`hiddenUpcoming` is the start time they hid).
 */
export function noticeFor(view: MaintenanceView | null, isAdmin: boolean, now = new Date(), hiddenUpcoming?: string | null): MaintenanceNotice | null {
  if (!view) return null;
  if (view.mode !== 'open') {
    const until = whenText(view.until, now);
    const reason = view.reason ? `: ${view.reason}` : '';
    if (isAdmin) return { tone: 'admin', text: `Maintenance is on${reason}. You can still work; everyone else is ${view.mode === 'closed' ? 'locked out' : 'read-only'}${until ? ` until ${until}` : ''}.` };
    const late = view.until && new Date(view.until).getTime() < now.getTime();
    if (view.mode === 'closed') {
      return { tone: 'closed', text: late ? `Maintenance is taking longer than planned${reason}. Please check back soon.` : `Under maintenance${until ? ` until ${until}` : ''}${reason}.` };
    }
    return { tone: 'read_only', text: late
      ? `Maintenance is taking longer than planned${reason}. You can look at everything, but nothing can be saved yet.`
      : `Read-only${until ? ` until ${until}` : ''}${reason}. You can look at everything, but nothing can be saved.` };
  }
  if (view.incident) return { tone: 'incident', text: view.incident };
  if (view.upcoming) {
    const start = new Date(view.upcoming.startsAt).getTime();
    const soon = start - now.getTime() <= ONE_HOUR_MS;
    if (soon || hiddenUpcoming !== view.upcoming.startsAt) {
      const what = view.upcoming.mode === 'closed' ? 'closed' : 'read-only';
      const ends = whenText(view.upcoming.endsAt, now);
      return { tone: 'upcoming', text: `Planned maintenance ${whenText(view.upcoming.startsAt, now)}${ends ? ` to ${ends}` : ''}: the app will be ${what}. ${view.upcoming.reason}`.trim() };
    }
  }
  if (view.endedAt && now.getTime() - new Date(view.endedAt).getTime() < ONE_HOUR_MS) {
    return { tone: 'back', text: "Maintenance is over. Everything is working again." };
  }
  return null;
}
