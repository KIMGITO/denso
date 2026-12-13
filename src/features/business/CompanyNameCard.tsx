// Business > Settings: the company this branch belongs to. Every branch is named
// "company + place"; the Owner can rename the company twice a year (support any time), and
// can start another company. The database enforces all of it (20261230001).
import { useState } from 'react';
import { Building2, Pencil, Plus } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { useBusinessStore } from '../../stores/businessStore';
import { SupabaseService } from '../../services/supabaseService';
import { toUserMessage } from '../../utils/userError';
import { FormSheet } from '../../components/shared/FormSheet';
import { Field, TextInput } from '../../components/shared/Input';
import { btnMain, btnQuiet } from '../console/common';
import type { BranchNaming } from './useBranchNaming';
import StartCompanySheet from './StartCompanySheet';

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function CompanyNameCard({ businessId, naming, onChanged }: {
  businessId: string;
  naming: BranchNaming;
  onChanged: () => void;
}) {
  const toast = useNotificationStore((s) => s.showToast);
  const [renaming, setRenaming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState(naming.company_name);
  const [busy, setBusy] = useState(false);
  const owner = naming.is_company_owner;

  const rename = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc('rename_company', { p_business_id: businessId, p_name: name });
    setBusy(false);
    if (error) {
      toast('Not renamed', toUserMessage(error, 'Could not rename the company.'), undefined, 'error');
      return;
    }
    // Every branch's name changed with it.
    const fresh = await SupabaseService.fetchBusinesses();
    if (fresh?.length) useBusinessStore.setState({ businesses: fresh });
    toast('Company renamed', `Your branches are now named ${name.trim()} + place.`, undefined, 'success');
    setRenaming(false);
    onChanged();
  };

  return (
    <section className="rounded-2xl bg-app-card ring-1 ring-app-border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Building2 size={18} className="text-amber-500 shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-app-text-muted">Company</p>
          <p className="text-sm font-semibold truncate">{naming.company_name}</p>
          <p className="text-xs text-app-text-muted mt-0.5">
            {naming.is_main ? 'This is the main branch.' : 'Branches are named company + place.'}
          </p>
        </div>
        {owner && (
          <button type="button" className={btnQuiet} onClick={() => { setName(naming.company_name); setRenaming(true); }}>
            <Pencil size={13} aria-hidden /> Rename
          </button>
        )}
      </div>
      {owner && (
        <div className="flex justify-end">
          <button type="button" className={btnQuiet} onClick={() => setStarting(true)}>
            <Plus size={13} aria-hidden /> Start another company
          </button>
        </div>
      )}

      {renaming && (
        <FormSheet
          title="Rename the company"
          subtitle="Every branch takes the new name."
          onClose={() => setRenaming(false)}
          footer={
            <button type="button" className={btnMain} disabled={busy || !name.trim() || naming.renames_left === 0} onClick={rename}>
              {busy ? 'Saving...' : 'Rename'}
            </button>
          }
        >
          <Field
            label="Company name"
            hint={naming.renames_left > 0
              ? `You can rename ${naming.renames_left === 1 ? 'once more' : 'twice'} more this year.`
              : `You can rename it again on ${naming.next_rename_at ? day(naming.next_rename_at) : 'a later date'}. Support can help sooner.`}
          >
            <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          </Field>
        </FormSheet>
      )}
      {starting && <StartCompanySheet onClose={() => setStarting(false)} />}
    </section>
  );
}
