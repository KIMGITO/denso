// src/features/console/ConsoleTeam.tsx
// The console's "You and your team": My profile (works with no business open) and Platform admins
// (invite by email, remove, invitations). The database enforces everything: the owner can't be
// removed, only the owner or an admin they allowed invites or removes, and every change lands in
// Activity.

import { useCallback, useEffect, useState } from 'react';
import { Mail, Phone, Upload, UserMinus, UserPlus, X } from 'lucide-react';
import { Field, TextInput } from '../../components/shared/Input';
import UnifiedUploader from '../../components/shared/UnifiedUploader';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { Switch } from '../../components/shared/Switch';
import { formatName } from '../../utils/stringUtils';
import { joinName, nameError, nameParts, type PersonName } from '../../utils/personName';
import { PersonNameFields } from '../../components/shared/PersonNameFields';
import { ActionBar, ConfirmButton, Note, btnMain, btnQuiet, card, day, useCall } from './common';
import { Loader } from '@/src/components/shared/Loader';

const NO_PHOTO = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E";

// ============================================================================================
// My profile
// ============================================================================================
export function ConsoleProfile({ onOpenAdmins }: { onOpenAdmins: () => void }) {
  const user = useAuthStore((s) => s.currentUser);
  const logout = useAuthStore((s) => s.logout);
  const { call, busy } = useCall();
  const partsOfUser = (): PersonName => nameParts({ first_name: user?.firstName, last_name: user?.lastName, name: user?.name });
  const [person, setPerson] = useState<PersonName>(partsOfUser);
  const name = joinName(person.firstName, person.lastName);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [avatar, setAvatar] = useState(user?.avatar ?? '');
  useEffect(() => {
    setPerson(partsOfUser());
    setPhone(user?.phone ?? '');
    setAvatar(user?.avatar ?? '');
  }, [user?.name, user?.firstName, user?.lastName, user?.phone, user?.avatar]);

  const was = partsOfUser();
  const changed = name !== (user?.name ?? '') || person.firstName.trim() !== was.firstName || person.lastName.trim() !== was.lastName || phone.trim() !== (user?.phone ?? '') || avatar !== (user?.avatar ?? '');
  const save = async () => {
    const first = formatName(person.firstName);
    const last = formatName(person.lastName);
    const saved = await call<{ name: string; firstName?: string; lastName?: string; phone: string; avatar: string | null }>(
      'platform_my_profile_save',
      { p_name: joinName(first, last), p_phone: phone, p_avatar: avatar || null, p_first_name: first, p_last_name: last },
      'Your details are saved.',
    );
    if (saved && user) {
      useAuthStore.setState({ currentUser: { ...user, name: saved.name, ...nameParts({ first_name: saved.firstName, last_name: saved.lastName, name: saved.name }), phone: saved.phone, avatar: saved.avatar ?? undefined } });
    }
  };

  return (
    <div className="space-y-3 max-w-xl">
      <section className={`${card} space-y-4`}>
        <div className="flex items-center gap-4">
          <UnifiedUploader
            onUploadSuccess={(url) => setAvatar(url)}
            allowedTypes={['image']}
            cropAspect={1}
            cropRequired
            bucketName="employee-avatars"
            triggerElement={
              <div className="relative group cursor-pointer shrink-0">
                <img src={avatar || NO_PHOTO} alt={name} referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover border-2 border-amber-500/25 group-hover:border-amber-500 transition" />
                <span className="absolute inset-0 bg-black/60 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                  <Upload size={18} className="text-amber-500" />
                </span>
              </div>
            }
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{user?.name || 'Your name'}</p>
            <p className="text-xs text-app-text-muted truncate">Platform admin</p>
            <p className="text-[11px] text-app-text-muted mt-1">Tap the picture to change it.</p>
          </div>
        </div>
        <PersonNameFields value={person} onChange={setPerson} />
        <Field label="Phone number" hint="Like 0712 345 678."><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} icon={<Phone size={14} />} inputMode="tel" autoComplete="tel" /></Field>
        <Field label="Email" hint="This is your sign-in and can't be changed here."><TextInput value={user?.email ?? ''} disabled icon={<Mail size={14} />} /></Field>
        <ActionBar left={changed ? 'You have changes to save.' : undefined}>
          <button type="button" className={btnMain} disabled={busy || !changed || !!nameError(person)} onClick={save}>{busy ? 'Saving...' : 'Save'}</button>
        </ActionBar>
      </section>
      <section className={`${card} space-y-2`}>
        <p className="text-sm font-semibold">Your sign-in and your team</p>
        <p className="text-xs text-app-text-muted">The platform owner decides who else may invite or remove admins. Business roles are set inside each business.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnQuiet} onClick={onOpenAdmins}><UserPlus size={14} /> Platform admins</button>
          <button type="button" className={btnQuiet} onClick={() => void logout()}>Sign out</button>
        </div>
      </section>
    </div>
  );
}

// ============================================================================================
// Platform admins
// ============================================================================================
interface AdminRow { auth_user_id: string; name: string | null; email: string | null; avatar: string | null; added_at: string; added_by_name: string | null; is_me: boolean; is_owner: boolean; can_manage: boolean }
interface InviteRow { email: string; created_at: string; expires_at: string; status: 'pending' | 'declined' | 'expired' }
interface Team { is_owner: boolean; can_manage: boolean; admins: AdminRow[]; invites: InviteRow[] }

export function AdminsSection() {
  const { call, busy } = useCall();
  const toast = useNotificationStore((st) => st.showToast);
  const [data, setData] = useState<Team | null>(null);
  const [email, setEmail] = useState('');
  const load = useCallback(async () => {
    const d = await call<Team>('platform_admins_list');
    if (d) setData(d);
  }, [call]);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    const r = await call<string>('platform_admin_add', { p_email: email });
    if (!r) return;
    toast('Platform', 'Invitation emailed. They become an admin when they accept.', undefined, 'success');
    setEmail('');
    await load();
  };

  return (
    <div className="space-y-3 max-w-2xl">
      {data && !data.can_manage && <Note tone="info">Only the platform owner, or an admin they allowed, can invite or remove admins.</Note>}
      {data?.can_manage && (
        <section className={`${card} space-y-3`}>
          <div>
            <p className="text-sm font-semibold">Invite a platform admin</p>
            <p className="text-xs text-app-text-muted">They can see and change everything in this console. Inviting or removing admins is a separate right the owner gives.</p>
          </div>
          <Field label="Their email">
            <TextInput value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" icon={<Mail size={14} />} placeholder="name@example.com" />
          </Field>
          <ActionBar left="We email them. They sign in with this address and accept or decline within 7 days.">
            <ConfirmButton
              tone="save"
              label="Send invitation"
              icon={<UserPlus size={14} />}
              disabled={busy || !email.trim()}
              question={`Invite ${email.trim().toLowerCase() || 'this person'} to be a platform admin?`}
              details="If they accept, they get full access to the platform console."
              confirmLabel="Yes, invite them"
              onConfirm={add}
            />
          </ActionBar>
        </section>
      )}

      <section className="space-y-2">
        <p className="text-sm font-semibold">Platform admins{data ? ` (${data.admins.length})` : ''}</p>
        {!data && <Loader />}
        {data?.admins.map((a) => (
          <div key={a.auth_user_id} className={`${card} space-y-3`}>
            <div className="flex items-center gap-3">
            <img src={a.avatar || NO_PHOTO} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-xl object-cover shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{a.name || a.email || 'Admin'}{a.is_me ? ' (you)' : ''}{a.is_owner ? ' · Owner' : ''}</p>
              <p className="text-xs text-app-text-muted truncate">{a.email}</p>
              <p className="text-[11px] text-app-text-muted">Since {day(a.added_at)}{a.added_by_name ? `, added by ${a.added_by_name}` : ''}</p>
            </div>
            {data.can_manage && !a.is_me && !a.is_owner && (
              <ConfirmButton
                tone="danger"
                label="Remove"
                icon={<UserMinus size={14} />}
                question={`Remove ${a.name || a.email} as a platform admin?`}
                details="They keep their account and any business they own, but can no longer open this console."
                confirmLabel="Yes, remove"
                onConfirm={async () => { await call('platform_admin_remove', { p_auth_user_id: a.auth_user_id }, 'Admin removed.'); await load(); }}
              />
            )}
            </div>
            {data.is_owner && !a.is_owner && (
              <Switch
                checked={a.can_manage}
                disabled={busy}
                label="Can invite and remove admins"
                onChange={async (on) => { await call('platform_admin_set_manage', { p_auth_user_id: a.auth_user_id, p_allow: on }, 'Saved.'); await load(); }}
              />
            )}
          </div>
        ))}
        {data && data.can_manage && data.admins.length === 1 && <Note tone="info">You are the only admin. Invite a second person so the platform is never locked if you lose your sign-in.</Note>}
      </section>

      {!!data?.invites.length && (
        <section className="space-y-2">
          <p className="text-sm font-semibold">Invitations</p>
          {data.invites.map((i) => (
            <div key={i.email} className={`${card} flex items-center gap-3`}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{i.email}</p>
                <p className="text-[11px] text-app-text-muted">
                  {i.status === 'declined' ? 'Declined.' : i.status === 'expired' ? 'Expired without an answer.' : `Waiting for them to accept. Ends ${day(i.expires_at)}.`}
                </p>
              </div>
              {data.can_manage && (
                <button type="button" className={btnQuiet} disabled={busy} onClick={async () => { await call('platform_admin_invite_cancel', { p_email: i.email }, 'Invitation removed.'); await load(); }}>
                  <X size={14} /> {i.status === 'pending' ? 'Cancel' : 'Clear'}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
