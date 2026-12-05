// The customer list: search, Add, Duplicates, and one row per customer (swipe or hold for
// more). On phones it fills the screen until a customer is opened.
import React from 'react';
import { ChevronRight, FileText, Mail, PanelLeftClose, Search, Trash2, UserPlus } from 'lucide-react';
import { SwipeRow } from '../../components/shared/SwipeRow';
import { TextInput } from '../../components/shared/Input';
import { customerName } from '../../utils/stringUtils';
import { formatMoney } from '../../utils/money';
import type { Customer } from '../../types';
import { initials, tierTone } from './customerLook';

interface Props {
  customers: Customer[];
  selectedId: string | null;
  search: string;
  onSearch: (q: string) => void;
  pointsOn: boolean;
  duplicateCount: number;
  can: { create: boolean; delete: boolean; merge: boolean; invoice: boolean };
  busy: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onDuplicates: () => void;
  onHide: () => void;
  onInvoice: (c: Customer) => void;
  onStatement: (c: Customer) => void;
  onDelete: (c: Customer) => void;
}

const pointsText = (n: number) => new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 }).format(n);

export function CustomerList(p: Props) {
  return (
    <>
      <div className="px-4 pt-4 pb-3 shrink-0 space-y-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-app-text leading-tight">Customers</h2>
            <span className="text-xs text-app-text-muted">
              {p.customers.length} {p.customers.length === 1 ? 'customer' : 'customers'}
            </span>
          </div>
          {p.can.merge && (
            <button type="button" onClick={p.onDuplicates} className="relative px-3 min-h-10 rounded-xl bg-app-bg text-app-text text-sm font-medium cursor-pointer">
              Duplicates
              {p.duplicateCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-amber-500 text-slate-950 text-xs font-semibold grid place-items-center">
                  {p.duplicateCount}
                </span>
              )}
            </button>
          )}
          {p.can.create && (
            <button
              type="button"
              onClick={p.onAdd}
              data-shortcut="new"
              className="px-3.5 min-h-10 bg-amber-500 text-slate-950 font-semibold rounded-xl text-sm flex items-center gap-1.5 hover:bg-amber-600 cursor-pointer"
            >
              <UserPlus size={16} /> Add
            </button>
          )}
          <button
            type="button"
            onClick={p.onHide}
            aria-label="Hide the customer list"
            title="Hide the list for more room"
            className="hidden lg:grid place-items-center size-10 rounded-xl text-app-text-muted hover:bg-app-bg cursor-pointer"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>
        <TextInput type="search" icon={<Search size={16} />} placeholder="Name, phone or account no." value={p.search} onChange={(e) => p.onSearch(e.target.value)} />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pb-nav">
        {p.customers.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-app-text">No customers found</p>
            <p className="text-sm text-app-text-muted mt-1">{p.search ? 'Try another search.' : 'Add your first customer with the Add button.'}</p>
          </div>
        ) : (
          <div className="divide-y divide-app-border">
            {p.customers.map((c) => {
              const debt = c.debtBalance || 0;
              const offline = (c as Customer & { sync_status?: string }).sync_status;
              const deleteAction = { label: 'Delete', icon: <Trash2 size={18} />, tone: 'red' as const, hidden: !p.can.delete, disabled: p.busy, onClick: () => p.onDelete(c) };
              return (
                <SwipeRow
                  key={c.id}
                  searchId={`cust-${c.id}`}
                  title={customerName(c.name)}
                  subtitle={`${c.phone}${debt > 0 ? ` · owes ${formatMoney(debt)}` : ''}`}
                  actions={[deleteAction]}
                  more={[
                    { label: 'Open', icon: <ChevronRight size={16} />, onClick: () => p.onOpen(c.id) },
                    { label: 'Make invoice', icon: <FileText size={16} />, hidden: !p.can.invoice || debt <= 0, onClick: () => p.onInvoice(c) },
                    { label: 'Email statement', icon: <Mail size={16} />, hidden: !p.can.invoice, onClick: () => p.onStatement(c) },
                    { ...deleteAction, label: 'Delete customer', icon: <Trash2 size={16} /> },
                  ]}
                >
                  <button
                    type="button"
                    onClick={() => p.onOpen(c.id)}
                    className={`w-full text-left flex items-center gap-3 px-4 py-3 cursor-pointer ${p.selectedId === c.id ? 'bg-amber-500/10' : 'hover:bg-app-bg'}`}
                  >
                    <span className={`grid place-items-center size-10 rounded-full shrink-0 text-sm font-semibold ${tierTone(c.tier)}`}>{initials(c.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium text-app-text truncate">{customerName(c.name)}</span>
                        {offline && offline !== 'synced' && <span className="shrink-0 size-1.5 rounded-full bg-amber-500" title="Not synced yet" />}
                      </span>
                      <span className="block text-xs text-app-text-muted truncate">
                        {c.phone}
                        {c.tier ? ` · ${c.tier}` : ''}
                      </span>
                    </span>
                    {debt > 0 && (
                      <span className="text-right shrink-0">
                        <span className="block text-sm font-semibold text-red-600 dark:text-red-400 tabular-nums">{formatMoney(debt)}</span>
                        <span className="block text-xs text-app-text-muted">owes</span>
                      </span>
                    )}
                    {debt <= 0 && p.pointsOn && (
                      <span className="text-right shrink-0">
                        <span className="block text-sm font-semibold text-app-text tabular-nums">{pointsText(c.loyaltyPoints || 0)}</span>
                        <span className="block text-xs text-app-text-muted">points</span>
                      </span>
                    )}
                  </button>
                </SwipeRow>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export default CustomerList;
