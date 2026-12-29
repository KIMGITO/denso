// src/app/PayReturnPage.tsx
// <app address>/pay-return: where Paystack sends people who paid from the phone or computer app.
// It opens the phone app again, or says to go back to the computer app. It knows nothing about the
// payment: the app asks the server and shows the result.
import { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { isTestSystem } from '../config/system';
import { appLink } from '../utils/payReturn';

export default function PayReturnPage() {
  const search = window.location.search;
  const phone = new URLSearchParams(search).get('to') === 'android';
  const link = appLink(search, isTestSystem());
  useEffect(() => {
    if (phone) window.location.replace(link);
  }, [phone, link]);
  return (
    <main className="min-h-dvh grid place-items-center bg-white px-6 text-slate-900">
      <div className="flex flex-col items-center gap-4 text-center">
        <img src="/denso.svg" alt="Denso POS" className="size-16 rounded-2xl" />
        <h1 className="text-lg font-semibold">Go back to Denso POS</h1>
        <p className="text-sm text-slate-600">
          {phone ? 'Your payment result is in the app.' : 'Your payment result is there. Close this tab.'}
        </p>
        {phone ? (
          <a href={link} className="inline-flex h-12 items-center gap-2 rounded-2xl bg-amber-500 px-6 text-[15px] font-bold text-slate-950">
            Back to Denso POS <ArrowRight size={16} aria-hidden />
          </a>
        ) : null}
      </div>
    </main>
  );
}
