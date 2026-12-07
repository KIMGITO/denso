// Start another company from inside the app. Same rules as the first one (the database decides):
// support picks any plan, an approved request is used, else the one free trial per person, else
// the owner asks for a plan and comes back here once it is approved.
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { useAppStore } from '../../stores/appStore';
import { usePlanStore } from '../../stores/planStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { FormSheet } from '../../components/shared/FormSheet';
import { Field, TextInput } from '../../components/shared/Input';
import PlanChooser from '../../components/plan/PlanChooser';
import { btnMain } from '../console/common';
import { Loader } from '@/src/components/shared/Loader';

interface StartState {
  can_start_trial: boolean;
  trial_days: number;
  trial_enabled: boolean;
  is_platform_admin: boolean;
  request: { status: 'pending' | 'approved' | 'rejected'; business_name: string; plan_code: string } | null;
}

type Step = { kind: 'plans' } | { kind: 'form'; planCode?: string };

export default function StartCompanySheet({ onClose }: { onClose: () => void }) {
  const toast = useNotificationStore((s) => s.showToast);
  const { createBusinessWithOwner, businesses, activeBusinessId } = useAppStore();
  const here = businesses.find((b) => b.id === activeBusinessId);
  const [state, setState] = useState<StartState | null>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'plans' });
  const [name, setName] = useState('');
  const [type, setType] = useState(here?.businessType ?? '');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error: err } = await getSupabase().rpc('my_signup_state');
    if (err) {
      setError(toUserMessage(err, 'Could not load your account. Try again.'));
      return;
    }
    const s = data as StartState;
    setState(s);
    if (s.request?.status === 'approved') {
      setName(s.request.business_name);
      setStep({ kind: 'form' });
    }
  }, []);
  useEffect(() => {
    void load();
    void (async () => {
      try {
        await usePlanStore.getState().loadCatalogue();
      } catch {
        // The plan list shows its own retry.
      }
    })();
  }, [load]);

  const create = async () => {
    setBusy(true);
    const res = await createBusinessWithOwner(
      name, type.trim() || 'Retail', here?.country || 'Kenya', here?.currency || 'Ksh',
      undefined, undefined, undefined, step.kind === 'form' ? step.planCode : undefined, true,
    );
    setBusy(false);
    if (res.success) {
      onClose();
      return;
    }
    if (res.hint === 'plan_required') {
      setStep({ kind: 'plans' });
      await load();
    }
    toast('Company not started', res.error || 'Could not start the company.', undefined, 'error');
  };

  const pending = state?.request?.status === 'pending';
  return (
    <FormSheet
      title="Start another company"
      subtitle="A separate business with its own name, plan, branches and website."
      onClose={onClose}
      wide={step.kind === 'plans'}
      footer={step.kind === 'form' ? (
        <button type="button" className={btnMain} disabled={busy || !name.trim()} onClick={create}>
          {busy ? 'Starting...' : 'Start company'}
        </button>
      ) : undefined}
    >
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!state && !error && <Loader />}
      {state && pending && (
        <p className="text-sm text-app-text-muted">
          Your request for {state.request?.business_name} is being checked. Come back here once it is approved.
        </p>
      )}
      {state && !pending && step.kind === 'plans' && (
        <div className="space-y-3 text-xs">
          <PlanChooser
            mode="new"
            canStartTrial={state.can_start_trial}
            trialDays={state.trial_days}
            isPlatformAdmin={state.is_platform_admin}
            onStartTrial={() => setStep({ kind: 'form' })}
            onAdminCreate={(planCode) => setStep({ kind: 'form', planCode })}
            onSent={() => {
              toast('Request sent', 'We will let you know when it is approved. Then start the company here.', undefined, 'success');
              onClose();
            }}
            onBack={onClose}
          />
          {!state.can_start_trial && !state.is_platform_admin && (
            <p className="text-sm text-app-text-muted text-center">
              {state.trial_enabled ? 'You have already used your free trial, so choose a plan.' : 'Choose a plan.'}
            </p>
          )}
        </div>
      )}
      {state && step.kind === 'form' && (
        <div className="space-y-3">
          <Field label="Company name" hint="Its first branch is the main branch and carries this name.">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          </Field>
          <Field label="Type of business">
            <TextInput value={type} onChange={(e) => setType(e.target.value)} placeholder="e.g. Shop, Butchery" maxLength={60} />
          </Field>
        </div>
      )}
    </FormSheet>
  );
}
