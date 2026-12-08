// First launch on a device: the short terms, accepted once and remembered here.
import { LegalLink } from '../components/legal/LegalLink';
import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../stores/appStore';
import { Checkbox } from '../components/shared/Checkbox';
import { TERMS_VERSION } from '../components/legal/legalDocs';

/** The device keeps the version it accepted. A new Terms version asks again. */
const ACCEPTED_VERSION_KEY = 'isms_terms_version';

/** True once this device has accepted the current version of the terms. */
export function termsAcceptedOnDevice(): boolean {
  try {
    return localStorage.getItem(ACCEPTED_VERSION_KEY) === TERMS_VERSION;
  } catch {
    return false; // storage blocked: ask again rather than let the app in unagreed
  }
}

/** Accepted some earlier version of the terms (older builds used a plain flag). */
function acceptedEarlierVersion(): boolean {
  try {
    return (
      localStorage.getItem(ACCEPTED_VERSION_KEY) !== null ||
      localStorage.getItem('isms_terms_accepted') === 'true' ||
      localStorage.getItem('kkm_terms_accepted') === 'true'
    );
  } catch {
    return false;
  }
}

export function TermsGate({ onAccepted }: { onAccepted: () => void }) {
  const { showToast } = useAppStore();
  const [agreeChecked, setAgreeChecked] = useState(true);
  const [isUpdate] = useState(acceptedEarlierVersion);

  const handleAcceptTerms = () => {
    // Remembered on this device with the version accepted. The legacy keys keep older builds happy.
    try {
      localStorage.setItem(ACCEPTED_VERSION_KEY, TERMS_VERSION);
      localStorage.setItem('isms_terms_accepted', 'true');
      localStorage.setItem('kkm_terms_accepted', 'true');
      localStorage.setItem('isms_terms_accepted_at', new Date().toISOString());
    } catch {
      // Storage blocked: the app still opens for this session.
    }
    onAccepted();
    showToast('Welcome', 'Thanks for accepting the terms.', undefined, 'success');
  };

  return (
    <motion.div
      key="terms-accept"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex-1 min-h-0 flex flex-col items-center px-4 md:px-8 pt-[calc(1rem+var(--inset-top))] pb-[calc(1rem+var(--inset-bottom))] md:pt-[calc(2rem+var(--inset-top))] md:pb-[calc(2rem+var(--inset-bottom))] bg-slate-100 text-slate-900 overflow-y-auto select-none"
    >
      <div className="my-auto shrink-0 w-full max-w-md bg-white border border-slate-200 rounded-3xl shadow-sm p-6 md:p-8 space-y-5 animate-fade-in">
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 bg-amber-500 rounded-2xl flex items-center justify-center text-slate-950 font-bold text-lg">
            <ShieldCheck size={22} />
          </div>
          <h1 className="text-xl font-bold font-display tracking-tight text-amber-600">
            Terms & Agreement
          </h1>
          <p className="text-[10px] text-slate-500 font-bold">
            {isUpdate ? 'We updated the terms. Please read and accept them again.' : 'Please read and accept to continue'}
          </p>
        </div>

        <div className="max-h-[220px] overflow-y-auto bg-slate-50 border border-slate-200 rounded-2xl p-4 text-[10px] text-slate-500 font-medium leading-relaxed space-y-3 text-left">
          <div>
            <p className="font-bold text-slate-800 mb-1">
              1. Who can use the app
            </p>
            <p>
              Only invited staff may use the app. Keep your password and sign-in codes to yourself. Every change is recorded with your name.
            </p>
          </div>

          <div>
            <p className="font-bold text-slate-800 mb-1">
              2. Customer information
            </p>
            <p>
              Customer details are used for sales, receipts and points. They are never sold or shared.
            </p>
          </div>

          <div>
            <p className="font-bold text-slate-800 mb-1">
              3. Checking sales
            </p>
            <p>
              Check items and the total before finishing a sale.
            </p>
          </div>

          <div>
            <p className="font-bold text-slate-800 mb-1">
              4. Working without internet
            </p>
            <p>
              Offline sales send when the internet is back. Check before ending your shift.
            </p>
          </div>

          <div>
            <p className="font-bold text-slate-800 mb-1">
              5. The AI assistant
            </p>
            <p>
              The assistant can make mistakes. Check figures before relying on them.
            </p>
          </div>
        </div>

        <Checkbox
          className="py-1 text-left"
          checked={agreeChecked}
          onChange={setAgreeChecked}
          label={
            <span className="text-[10.5px] text-slate-700 leading-normal font-semibold">
              I agree to these terms, the{' '}
              <LegalLink page="terms" className="text-amber-700 underline underline-offset-2">Terms of Use</LegalLink>,{' '}
              <LegalLink page="privacy" className="text-amber-700 underline underline-offset-2">Privacy Policy</LegalLink> and{' '}
              <LegalLink page="license" className="text-amber-700 underline underline-offset-2">License Agreement</LegalLink>.
            </span>
          }
        />

        <button
          type="button"
          onClick={handleAcceptTerms}
          disabled={!agreeChecked}
          className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 disabled:hover:bg-amber-500 text-slate-950 font-semibold rounded-xl text-xs cursor-pointer transition flex items-center justify-center gap-1.5"
        >
          <span>Continue </span>
          <ArrowRight size={12} />
        </button>
      </div>
    </motion.div>
  );
}
