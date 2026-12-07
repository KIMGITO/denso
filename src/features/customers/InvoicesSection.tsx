// The customer's invoices: open and share, archive or delete (swipe or hold on phones,
// hover buttons on wide screens), plus the account statement by email.
import { useState } from 'react';
import { Archive, ArchiveRestore, ArrowLeft, FileText, Mail, RefreshCw, Trash2 } from 'lucide-react';
import { SwipeRow } from '../../components/shared/SwipeRow';
import { secondaryBtn } from '../../components/shared/FormSheet';
import { appDialog } from '../../components/AppDialog';
import { useAppStore } from '../../stores/appStore';
import { deleteInvoice, setInvoiceArchived, type IssuedInvoice } from '../../services/invoice/invoiceData';
import type { InvoiceDocument } from '../../services/invoice/types';
import { formatInvoiceDate } from '../../services/invoice/invoiceDraft';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { CARD } from './customerLook';
import type { LoadState } from './useCustomerDetail';
import { Loader } from '@/src/components/shared/Loader';

interface Props {
  invoices: IssuedInvoice[];
  setInvoices: (update: (list: IssuedInvoice[]) => IssuedInvoice[]) => void;
  state: LoadState;
  error: string;
  canInvoice: boolean;
  view: 'active' | 'archived';
  onViewChange: (v: 'active' | 'archived') => void;
  onOpen: (doc: InvoiceDocument) => void;
  onReload: () => void;
  onStatement: () => void;
}

export function InvoicesSection({ invoices, setInvoices, state, error, canInvoice, view, onViewChange, onOpen, onReload, onStatement }: Props) {
  const { showToast } = useAppStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const shown = invoices.filter((i) => (view === 'archived' ? !!i.archivedAt : !i.archivedAt));
  const archivedCount = invoices.filter((i) => i.archivedAt).length;

  const toggleArchived = async (inv: IssuedInvoice) => {
    const archive = !inv.archivedAt;
    const stamp = archive ? new Date().toISOString() : null;
    setInvoices((list) => list.map((i) => (i.id === inv.id ? { ...i, archivedAt: stamp } : i)));
    try {
      await setInvoiceArchived(inv.id, archive);
      showToast(archive ? 'Invoice archived' : 'Invoice restored', archive ? `${inv.invoiceNo} is under Archived.` : `${inv.invoiceNo} is back in the list.`, undefined, 'success');
    } catch (err) {
      setInvoices((list) => list.map((i) => (i.id === inv.id ? { ...i, archivedAt: inv.archivedAt } : i)));
      showToast('Invoices', toUserMessage(err, 'Could not change that invoice.'), undefined, 'error');
    }
  };

  const remove = async (inv: IssuedInvoice) => {
    const ok = await appDialog.confirm({ title: `Delete invoice ${inv.invoiceNo}?`, message: 'Deleted for good. The debt stays.', confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    setBusyId(inv.id);
    try {
      await deleteInvoice(inv.id);
      setInvoices((list) => list.filter((i) => i.id !== inv.id));
      showToast('Invoice deleted', `${inv.invoiceNo} was deleted.`, undefined, 'success');
    } catch (err) {
      showToast('Invoices', toUserMessage(err, 'Could not delete that invoice.'), undefined, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const emptyText = () => {
    if (view === 'archived') return 'No archived invoices.';
    return invoices.length > 0 ? 'Every invoice is archived.' : 'No invoices yet.';
  };

  return (
    <section id="customer-invoices" className={`${CARD} scroll-mt-20`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-app-text">{view === 'archived' ? 'Archived invoices' : 'Invoices'}</h3>
        <div className="flex items-center gap-2">
          {(view === 'archived' || archivedCount > 0) && (
            <button
              type="button"
              onClick={() => onViewChange(view === 'archived' ? 'active' : 'archived')}
              className="min-h-9 px-2 text-sm font-medium text-app-text-muted hover:text-app-text inline-flex items-center gap-1 cursor-pointer"
            >
              {view === 'archived' ? <ArrowLeft size={15} /> : <Archive size={15} />}
              {view === 'archived' ? 'Back' : `Archived (${archivedCount})`}
            </button>
          )}
          {canInvoice && (
            <button type="button" onClick={onStatement} className={`${secondaryBtn} !py-2`}>
              <Mail size={15} /> Email statement
            </button>
          )}
        </div>
      </div>

      {state === 'loading' && (
        <div className="py-6 flex justify-center text-app-text-muted">
          <Loader size="inline" px={16} />
        </div>
      )}
      {state === 'error' && (
        <p className="mt-3 text-sm text-app-text-muted">
          {error}{' '}
          <button type="button" onClick={onReload} className="font-medium text-amber-700 dark:text-amber-400 cursor-pointer">
            Try again
          </button>
        </p>
      )}
      {state === 'ready' && shown.length === 0 && <p className="mt-3 text-sm text-app-text-muted">{emptyText()}</p>}

      {state === 'ready' && shown.length > 0 && (
        <>
          <ul className="mt-2 -mx-4 divide-y divide-app-border/60">
            {shown.map((inv) => {
              const archived = !!inv.archivedAt;
              const archiveAction = {
                label: archived ? 'Restore' : 'Archive',
                icon: archived ? <ArchiveRestore size={18} /> : <Archive size={18} />,
                tone: 'sky' as const,
                hidden: !canInvoice,
                onClick: () => toggleArchived(inv),
              };
              const deleteAction = {
                label: 'Delete',
                icon: <Trash2 size={18} />,
                tone: 'red' as const,
                hidden: !canInvoice,
                disabled: busyId === inv.id,
                onClick: () => remove(inv),
              };
              return (
                <SwipeRow
                  key={inv.id}
                  as="li"
                  surfaceClassName="bg-app-card"
                  title={`Invoice ${inv.invoiceNo}`}
                  subtitle={`${formatInvoiceDate(inv.issuedAt)} · ${formatMoney(inv.balanceDue)}`}
                  actions={[archiveAction, deleteAction]}
                  more={[{ label: 'Open and share', icon: <FileText size={16} />, onClick: () => onOpen(inv.document) }, archiveAction, deleteAction]}
                >
                  <div className="flex items-center group">
                    <button type="button" onClick={() => onOpen(inv.document)} className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 text-left hover:bg-app-bg cursor-pointer">
                      <span className="size-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 grid place-items-center shrink-0">
                        <FileText size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{inv.invoiceNo}</span>
                        <span className="block text-xs text-app-text-muted truncate">
                          {formatInvoiceDate(inv.issuedAt)}
                          {inv.createdBy ? ` · by ${inv.createdBy}` : ''}
                        </span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums shrink-0">{formatMoney(inv.balanceDue)}</span>
                    </button>
                    {canInvoice && (
                      <div className="hidden md:flex items-center gap-0.5 pr-3 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button type="button" onClick={() => toggleArchived(inv)} aria-label={archived ? 'Restore invoice' : 'Archive invoice'} title={archived ? 'Restore' : 'Archive'} className="p-2 rounded-lg text-app-text-muted hover:text-sky-600 hover:bg-app-bg cursor-pointer">
                          {archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                        </button>
                        <button type="button" onClick={() => remove(inv)} aria-label="Delete invoice" title="Delete" className="p-2 rounded-lg text-app-text-muted hover:text-red-500 hover:bg-app-bg cursor-pointer">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                </SwipeRow>
              );
            })}
          </ul>
          {canInvoice && <p className="mt-2 text-center text-xs text-app-text-muted md:hidden">Swipe an invoice left to archive or delete, or hold for more.</p>}
        </>
      )}
    </section>
  );
}

export default InvoicesSection;
