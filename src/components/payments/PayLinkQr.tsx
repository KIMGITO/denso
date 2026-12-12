// A Paystack payment page the customer opens on their own phone: the QR code, "Open here" and
// "Copy link". Used for card payments (CardChargeSheet) and, as PayWithLink, for "No prompt? Pay
// with a link" after an M-Pesa or Airtel prompt through Paystack failed or ran out of time
// (TillPromptPanel, PaymentPromptView). Paystack is asked about the old prompt once more before
// the link is made, so one thing isn't paid twice.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Copy, ExternalLink, Link2, XCircle } from 'lucide-react';
import { CardRepository, type CardPayment } from '../../services/repositories';
import { ReceiptShareService } from '../../services/receipt/ReceiptShareService';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { Loader } from '@/src/components/shared/Loader';

const POLL_MS = 4_000;
const button = 'py-2.5 rounded-xl ring-1 ring-app-border text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:bg-app-bg';

export default function PayLinkQr({ url, alt }: { readonly url: string; readonly alt: string }): ReactElement {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    let stale = false;
    QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 320 })
      .then((d) => { if (!stale) setQr(d); })
      .catch(() => { if (!stale) setQr(''); });
    return () => { stale = true; };
  }, [url]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <>
      {qr && <img src={qr} alt={alt} className="mx-auto w-48 h-48 rounded-xl bg-white p-2" />}
      <p className="text-xs text-center text-app-text-muted">Scan with the phone camera to pay on that phone</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void ReceiptShareService.openExternalUrl(url)} className={button}>
          <ExternalLink size={15} /> Open here
        </button>
        <button type="button" onClick={() => void copy()} className={button}>
          <Copy size={15} /> {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {copyError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400 break-all select-all">Couldn't copy. Select it here: {url}</p>
      )}
    </>
  );
}

/** "No prompt? Pay with a link", then the QR and link, until Paystack says it is paid. */
export function PayWithLink({ purpose, amount, afterPrompt, phone, customerId, description, onPaid, onPromptPaid, className = '' }: {
  /** sale: the till saves the sale with the link's code. payment: the server records it. */
  readonly purpose: 'sale' | 'payment';
  readonly amount: number;
  /** The prompt this replaces (its row id), when one was saved. */
  readonly afterPrompt?: string;
  readonly phone?: string;
  readonly customerId?: string;
  readonly description?: string;
  readonly onPaid: (payment: CardPayment) => void;
  /** The old prompt turned out to be paid: look at it again. */
  readonly onPromptPaid?: () => void;
  readonly className?: string;
}): ReactElement {
  const [payment, setPayment] = useState<CardPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const pending = payment?.status === 'pending' ? payment.reference : null;

  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    const timer = setInterval(() => {
      void CardRepository.check(pending).then((next) => {
        if (stopped || next.status === 'pending') return;
        stopped = true;
        setPayment(next);
        if (next.status === 'success') onPaidRef.current(next);
        else setError(next.failureReason ? `Not paid: ${next.failureReason}` : 'The payment did not go through.');
      }).catch(() => undefined); // a weak connection; the next one tries again
    }, POLL_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [pending]);

  const start = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      setPayment(await CardRepository.charge({
        channel: 'online', purpose, amount, customerId, payerPhone: phone, description, allowPhone: true, afterPrompt,
      }));
    } catch (err) {
      setError(toUserMessage(err, "The link couldn't be made. Try again."));
      // Refused because the prompt was paid after all, perhaps: the screen looks again.
      onPromptPaid?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {payment?.status === 'success' ? (
        <p role="status" className="flex items-center justify-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={16} aria-hidden="true" /> {payment.paidMethod} paid {formatCurrency(payment.amountPaid ?? payment.amount)} by link
        </p>
      ) : pending && payment?.authorizationUrl ? (
        <>
          <p role="status" className="flex items-center justify-center gap-1.5 text-xs text-app-text-muted">
            <Loader size="inline" px={14} /> Waiting for {formatCurrency(payment.amount)} by link
          </p>
          <PayLinkQr url={payment.authorizationUrl} alt="Scan to pay on your phone" />
        </>
      ) : (
        <button type="button" onClick={() => void start()} disabled={busy} className="flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl ring-1 ring-app-border text-xs font-semibold text-app-text hover:bg-app-bg cursor-pointer disabled:opacity-50">
          {busy ? <Loader size="inline" px={14} /> : <Link2 size={14} aria-hidden="true" />} No prompt? Pay with a link
        </button>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-left text-red-600 dark:text-red-400">
          <XCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}
