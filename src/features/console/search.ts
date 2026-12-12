// "Search all" for the console: screens, companies, payments, requests, problem reports and
// support messages. Pure: ConsoleSearch.tsx loads the records and opens what is picked.
import { PAGES, type Section } from './pages';
import { formatMoney } from '../../utils/money';

export interface SearchData {
  companies: Array<{ tenant_id: string; name: string; owner_name?: string | null; owner_email?: string | null; plan_name?: string | null; status?: string | null }>;
  payments: Array<{ id: string; tenant_id: string | null; company?: string | null; amount: number; method?: string | null; reference?: string | null; paid_on?: string | null }>;
  requests: Array<{ id: string; business_name: string; person?: string | null; email?: string | null; phone?: string | null; payment_reference?: string | null; plan_name?: string | null; status?: string | null }>;
  problems: Array<{ id: string; reference: string; summary: string; businessName?: string | null; reporter?: string | null; status?: string | null }>;
  messages: Array<{ id: string; tenant_id?: string | null; body: string; sender_name?: string | null }>;
}

export const EMPTY_SEARCH_DATA: SearchData = { companies: [], payments: [], requests: [], problems: [], messages: [] };

export interface SearchHit {
  key: string;
  group: 'Screens' | 'Companies' | 'Requests' | 'Payments' | 'Problem reports' | 'Messages';
  title: string;
  subtitle: string;
  /** The tab that opens. */
  section: Section;
  /** Opens this company's sheet. */
  companyId?: string;
}

/** Most rows shown per group, so one group never buries the others. */
export const PER_GROUP = 8;

const join = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join('   ');

/** Every word typed must be somewhere in the text, in any order. */
const matcher = (query: string) => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (...parts: Array<string | number | null | undefined>) => {
    const text = parts.filter((p) => p !== null && p !== undefined).join(' ').toLowerCase();
    return words.length > 0 && words.every((w) => text.includes(w));
  };
};

export function searchConsole(query: string, data: SearchData): SearchHit[] {
  const has = matcher(query);
  const names = new Map(data.companies.map((c) => [c.tenant_id, c.name]));

  const screens: SearchHit[] = PAGES.flatMap((p) =>
    p.tabs
      .filter((t) => has(p.label, t.label, t.keywords, p.tabs.length === 1 ? p.description : ''))
      .map((t) => ({ key: `screen-${t.id}`, group: 'Screens' as const, title: t.label, subtitle: p.tabs.length > 1 ? p.label : p.description, section: t.id })),
  );
  const companies: SearchHit[] = data.companies
    .filter((c) => has(c.name, c.owner_name, c.owner_email, c.plan_name, c.status))
    .map((c) => ({ key: `company-${c.tenant_id}`, group: 'Companies', title: c.name, subtitle: join(c.plan_name, c.owner_name, c.owner_email), section: 'companies', companyId: c.tenant_id }));
  const requests: SearchHit[] = data.requests
    .filter((r) => has(r.business_name, r.person, r.email, r.phone, r.payment_reference, r.plan_name))
    .map((r) => ({ key: `request-${r.id}`, group: 'Requests', title: r.business_name, subtitle: join(r.plan_name, r.person, r.email, r.status), section: 'requests' }));
  const payments: SearchHit[] = data.payments
    .map((p) => ({ p, company: p.company || (p.tenant_id ? names.get(p.tenant_id) : undefined) }))
    .filter(({ p, company }) => has(p.reference, company, p.method, p.amount, formatMoney(p.amount)))
    .map(({ p, company }) => ({
      key: `payment-${p.id}`, group: 'Payments', title: `${formatMoney(p.amount)}   ${company ?? 'No company yet'}`,
      subtitle: join(p.method, p.reference, p.paid_on), section: 'money', ...(p.tenant_id ? { section: 'companies' as const, companyId: p.tenant_id } : {}),
    }));
  const problems: SearchHit[] = data.problems
    .filter((r) => has(r.reference, r.summary, r.businessName, r.reporter))
    .map((r) => ({ key: `problem-${r.id}`, group: 'Problem reports', title: r.summary, subtitle: join(r.reference, r.businessName, r.status), section: 'problems' }));
  const messages: SearchHit[] = data.messages
    .filter((m) => has(m.body, m.sender_name, m.tenant_id ? names.get(m.tenant_id) : undefined))
    .map((m) => ({ key: `message-${m.id}`, group: 'Messages', title: m.body, subtitle: join(m.tenant_id ? names.get(m.tenant_id) : undefined, m.sender_name), section: 'messages' }));

  return [screens, companies, requests, payments, problems, messages].flatMap((g) => g.slice(0, PER_GROUP));
}
