// src/components/checkout/PayResultCard.tsx
// How a payment to Denso POS ended, the same in the checkout and on the result sheet: green paid,
// red not paid, grey cancelled or not checked yet. The text carries Paystack's own reason.
import type { ReactElement, ReactNode } from 'react';
import { Ban, CheckCircle2, WifiOff, XCircle } from 'lucide-react';
import { formatMoney } from '../../utils/money';

export type PayResultKind = 'paid' | 'failed' | 'cancelled' | 'offline';

const LOOK: Readonly<Record<PayResultKind, { title: string; box: string; icon: ReactElement }>> = {
  paid: { title: 'Payment received', box: 'ring-emerald-500/40 bg-emerald-500/5', icon: <CheckCircle2 size={40} className="text-emerald-500" aria-hidden /> },
  failed: { title: 'Not paid', box: 'ring-red-500/40 bg-red-500/5', icon: <XCircle size={40} className="text-red-500" aria-hidden /> },
  cancelled: { title: 'Payment cancelled', box: 'ring-app-border bg-app-bg', icon: <Ban size={36} className="text-app-text-muted" aria-hidden /> },
  offline: { title: "Can't check yet", box: 'ring-app-border bg-app-bg', icon: <WifiOff size={36} className="text-app-text-muted" aria-hidden /> },
};

export default function PayResultCard({ kind, amount, text, children }: {
  kind: PayResultKind;
  amount?: number | null;
  text?: string | null;
  children?: ReactNode;
}): ReactElement {
  const look = LOOK[kind];
  return (
    <section
      role={kind === 'failed' ? 'alert' : 'status'}
      className={`rounded-2xl ring-1 p-5 flex flex-col items-center text-center gap-2 text-app-text ${look.box}`}
    >
      {look.icon}
      <p className="text-base font-semibold">{look.title}</p>
      {amount != null ? <p className="text-lg font-bold tabular-nums">{formatMoney(amount)}</p> : null}
      {text ? <p className="text-xs text-app-text-muted max-w-sm">{text}</p> : null}
      {children}
    </section>
  );
}
