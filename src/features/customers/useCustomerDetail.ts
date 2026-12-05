// Everything the customer page reads about one customer: the customer, one activity
// timeline (sales, debt payments, wallet/ledger) and their invoices.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../stores/appStore';
import { SupabaseService } from '../../services/supabaseService';
import { listInvoices, type IssuedInvoice } from '../../services/invoice/invoiceData';
import { toUserMessage } from '../../utils/userError';
import type { Customer, CustomerLedgerEntry, DebtPayment } from '../../types';
import { buildTimeline, type TimelineEvent } from './customerTimeline';

export type LoadState = 'loading' | 'ready' | 'error';

export interface CustomerDetailData {
  customer: Customer | undefined;
  timeline: TimelineEvent[];
  timelineState: LoadState;
  invoices: IssuedInvoice[];
  setInvoices: (update: (list: IssuedInvoice[]) => IssuedInvoice[]) => void;
  invoicesState: LoadState;
  invoicesError: string;
  reload: () => Promise<void>;
  reloadInvoices: () => Promise<void>;
}

/** A failed read shows as an empty list rather than breaking the page (as before). */
async function orEmpty<T>(load: Promise<T[] | null | undefined>): Promise<T[]> {
  try {
    return (await load) || [];
  } catch (err) {
    console.warn('Customer page: a list did not load', err);
    return [];
  }
}

export function useCustomerDetail(customerId: string | null): CustomerDetailData {
  const { customers, transactions, debtPayments: storePayments } = useAppStore();
  const customer = customers.find((c) => c.id === customerId);

  const [ledger, setLedger] = useState<CustomerLedgerEntry[]>([]);
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [timelineState, setTimelineState] = useState<LoadState>('loading');
  const [invoices, setInvoiceList] = useState<IssuedInvoice[]>([]);
  const [invoicesState, setInvoicesState] = useState<LoadState>('loading');
  const [invoicesError, setInvoicesError] = useState('');
  // Answers that arrive after another customer was opened are dropped.
  const current = useRef(customerId);
  current.current = customerId;

  const reload = useCallback(async () => {
    const id = customerId;
    if (!id) return;
    setTimelineState('loading');
    const [entries, paid] = await Promise.all([orEmpty(SupabaseService.fetchCustomerLedger(id)), orEmpty(SupabaseService.fetchDebtPayments(id))]);
    if (current.current !== id) return;
    setLedger(entries);
    setPayments(paid);
    setTimelineState('ready');
  }, [customerId]);

  const reloadInvoices = useCallback(async () => {
    const id = customerId;
    if (!id) return;
    setInvoicesState('loading');
    try {
      const rows = await listInvoices(id);
      if (current.current !== id) return;
      setInvoiceList(rows);
      setInvoicesState('ready');
    } catch (err) {
      if (current.current !== id) return;
      setInvoicesError(toUserMessage(err, 'Could not load invoices.'));
      setInvoicesState('error');
    }
  }, [customerId]);

  useEffect(() => {
    setLedger([]);
    setPayments([]);
    setInvoiceList([]);
    void reload();
    void reloadInvoices();
  }, [reload, reloadInvoices]);

  const timeline = useMemo(
    () =>
      customerId
        ? buildTimeline({ customerId, transactions, debtPayments: [...storePayments, ...payments], ledger })
        : [],
    [customerId, transactions, storePayments, payments, ledger],
  );

  return {
    customer,
    timeline,
    timelineState,
    invoices,
    setInvoices: setInvoiceList,
    invoicesState,
    invoicesError,
    reload,
    reloadInvoices,
  };
}
