// src/components/staff/JoinCodePanel.tsx
// Workers -> Join code: a code people type, scan or read from its picture (before or after making
// an account). They don't get in by the code alone: their request shows here and someone who may
// invite staff lets them in with a role, or turns them away (decide_join_request).
// Each code works once (20261219001): after one person uses it the QR is hidden here and nobody
// else can use it; when that person is let in, turned away or cancels, the code is revoked.

import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  Share2,
  UserCheck,
  X,
} from 'lucide-react';
import { joinCodeImage, sharePicture } from '../../utils/joinCodeImage';
import { useBusinessStore } from '../../stores/businessStore';
import { getSupabase } from '../../services/supabaseClient';
import { useAuthStore } from '../../stores/authStore';
import { getDynamicRoles } from '../../utils/permissions';
import { toUserMessage } from '../../utils/userError';
import { useNotificationStore } from '../../stores/notificationStore';
import { Segmented } from '../shared/Choice';
import SearchableDropdown from '../SearchableDropdown';

interface JoinCode {
  code: string;
  expires_at: string;
  /** Someone used it: waiting for an answer, no QR shown. */
  used?: boolean;
  used_by_name?: string | null;
}

interface JoinRequest {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
}

/** "ABCDEFGH" -> "ABCD-EFGH" (easier to read out). */
export const showJoinCode = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;

/** The web address that opens the join screen with the code filled in, when the app runs on the web. */
function joinLink(code: string): string | null {
  if (typeof window === 'undefined') return null;
  const origin = window.location.origin;
  if (!origin.startsWith('https://')) return null;
  return `${origin}/?join=${code}`;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });

export default function JoinCodePanel({ businessId }: { businessId: string }) {
  const myRole = useAuthStore((s) => s.currentEmployee?.role);
  const businessName = useBusinessStore(
    (s) => s.businesses.find((b) => b.id === businessId)?.name ?? '',
  );
  const [code, setCode] = useState<JoinCode | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const [c, r] = await Promise.all([
      supabase.rpc('get_join_code', { p_business_id: businessId }),
      supabase
        .from('join_requests')
        .select('id, name, email, phone, created_at')
        .eq('business_id', businessId)
        .eq('status', 'pending')
        .order('created_at'),
    ]);
    if (!c.error) setCode((c.data as JoinCode) ?? null);
    if (!r.error) setRequests((r.data as JoinRequest[]) ?? []);
  }, [businessId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!code || code.used) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(joinLink(code.code) ?? showJoinCode(code.code), {
      margin: 1,
      width: 160,
    })
      .then(setQr)
      .catch(() => setQr(null));
  }, [code]);

  // Only the Owner makes admins (the database refuses it for anyone else).
  const roleOptions = Object.values(getDynamicRoles())
    .filter((r) => !['Owner', 'Supplier'].includes(r.name))
    .filter(
      (r) => myRole === 'Owner' || !['Admin', 'Administrator'].includes(r.name),
    )
    .map((r) => ({ id: r.name, label: r.name }));

  const call = async (fn: () => PromiseLike<{ error: any }>, ok?: string) => {
    setBusy(true);
    setError('');
    const { error: err } = await fn();
    setBusy(false);
    if (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
      return false;
    }
    if (ok)
      useNotificationStore.getState().showToast(ok, '', undefined, 'success');
    await load();
    return true;
  };

  const supabase = getSupabase();

  /** The code + QR as one picture, to save or send on WhatsApp. */
  const picture = async (mode: 'share' | 'save') => {
    if (!code) return;
    try {
      const blob = await joinCodeImage({
        code: code.code,
        qrText: joinLink(code.code) ?? showJoinCode(code.code),
        businessName,
        until: day(code.expires_at),
      });
      const res = await sharePicture(
        blob,
        `join-code-${code.code}.png`,
        mode,
        `Join ${
          businessName || 'us'
        }: open the app, tap Join and scan this picture or type ${showJoinCode(
          code.code,
        )}. The code works for one person.`,
      );
      if (res.status === 'saved')
        useNotificationStore
          .getState()
          .showToast('Download complete', `Saved to ${res.where}`, undefined, 'success');
    } catch (err) {
      setError(
        toUserMessage(err, 'Could not make the picture. Please try again.'),
      );
    }
  };

  return (
    <div className="bg-app-card border border-app-border rounded-2xl p-4 shadow-sm flex flex-col gap-3">
      <div className="border-b border-app-border/40 pb-2.5">
        <h3 className="text-xs font-bold text-app-text flex items-center gap-1.5">
          <KeyRound size={14} className="text-amber-500" aria-hidden /> Join
          code
        </h3>
        <p className="text-[11px] text-app-text-muted mt-0.5">
          One code lets one person ask to join. You let them in and choose their
          role; then the code stops.
        </p>
      </div>

      {code?.used ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-app-text leading-relaxed">
          <span className="font-semibold">
            Code {showJoinCode(code.code)} was used by{' '}
            {code.used_by_name || 'someone'}.
          </span>{' '}
          <span className="text-app-text-muted">
            Nobody else can use it. Answer their request below; make a new code
            for the next person.
          </span>
        </div>
      ) : code ? (
        <div className="flex flex-col items-center w-full gap-4 py-2">
          {/* QR Code */}
          {qr && (
            <div className="flex items-center justify-center bg-white p-2 rounded-xl">
              <img
                src={qr}
                alt="QR code of the join code"
                className="w-36 h-36 sm:w-40 sm:h-40 object-contain"
              />
            </div>
          )}

          {/* Join Code */}
          <div className="flex flex-col items-center gap-1.5 w-full text-center">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(joinLink(code.code) ?? showJoinCode(code.code))
                  .then(
                    () =>
                      useNotificationStore
                        .getState()
                        .showToast('Copied', '', undefined, 'success'),
                    () => {},
                  );
              }}
              className="max-w-full text-xl sm:text-2xl font-bold tracking-[0.18em] text-app-text font-mono hover:text-app-primary active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-app-primary"
              title="Click to copy join code"
            >
              {showJoinCode(code.code)}
            </button>

            <span className="text-xs text-app-text-muted">
              Works until {day(code.expires_at)}
            </span>
            <span className="text-[10px] text-app-text-muted">
              Tap the code to copy
            </span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full">
            <button
              type="button"
              className="flex items-center justify-center gap-2 min-h-11 px-3 py-2.5 text-xs font-semibold text-app-text bg-app-bg border border-app-border rounded-lg hover:bg-app-bg/80 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-app-primary"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(joinLink(code.code) ?? showJoinCode(code.code))
                  .then(
                    () =>
                      useNotificationStore
                        .getState()
                        .showToast('Copied', '', undefined, 'success'),
                    () => {},
                  );
              }}
            >
              <Copy size={15} aria-hidden />
              Copy
            </button>

            <button
              type="button"
              className="flex items-center justify-center gap-2 min-h-11 px-3 py-2.5 text-xs font-semibold text-app-text bg-app-bg border border-app-border rounded-lg hover:bg-app-bg/80 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-app-primary"
              onClick={() => picture('share')}
            >
              <Share2 size={15} aria-hidden />
              Share picture
            </button>

            <button
              type="button"
              className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 min-h-11 px-3 py-2.5 text-xs font-semibold text-app-text bg-app-bg border border-app-border rounded-lg hover:bg-app-bg/80 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-app-primary"
              onClick={() => picture('save')}
            >
              <Download size={15} aria-hidden />
              Save picture
            </button>
          </div>

          {/* Destructive Action */}
          <div className="w-full pt-2 border-t border-app-border">
            <button
              type="button"
              disabled={busy}
              className="flex items-center justify-center gap-2 w-full min-h-12 px-4 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 active:scale-[0.99] rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              onClick={() => {
                if (busy) return;

                if (
                  !window.confirm(
                    'Stop this join code? Anyone using it will no longer be able to join. This action cannot be undone.',
                  )
                )
                  return;

                call(
                  () =>
                    supabase.rpc('revoke_join_code', {
                      p_business_id: businessId,
                    }),
                  'Join code stopped',
                );
              }}
            >
              <X size={17} aria-hidden />
              {busy ? 'Stopping code...' : 'Stop join code'}
            </button>

            <p className="text-[10px] text-app-text-muted text-center mt-2">
              Revoking this code prevents anyone from using it again.
            </p>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-app-text-muted">No join code now.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Segmented<'1' | '7' | '30'>
          size="sm"
          ariaLabel="How long the code works"
          value={days}
          onChange={setDays}
          options={[
            { id: '1', label: '1 day' },
            { id: '7', label: '7 days' },
            { id: '30', label: '30 days' },
          ]}
        />
        <button
          type="button"
          disabled={busy}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-semibold disabled:opacity-60"
          onClick={() =>
            call(() =>
              supabase.rpc('create_join_code', {
                p_business_id: businessId,
                p_days: Number(days),
              }),
            )
          }
        >
          <RefreshCw size={12} aria-hidden />{' '}
          {code ? 'New code' : 'Make a code'}
        </button>
        {code && !code.used && (
          <span className="text-[11px] text-app-text-muted">
            A new code stops the old one.
          </span>
        )}
      </div>

      {error && (
        <p className="text-[11px] font-semibold text-red-500">{error}</p>
      )}

      {requests.length > 0 && (
        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[11px] font-bold text-app-text">
            Asking to join ({requests.length})
          </span>
          {requests.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-app-border bg-app-bg p-3 flex flex-col gap-2"
            >
              <div className="min-w-0 text-[11px]">
                <span className="font-semibold text-app-text block">
                  {r.name}
                </span>
                <span className="text-app-text-muted break-all">
                  {[r.email, r.phone].filter(Boolean).join('   ')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[10rem]">
                  <SearchableDropdown
                    items={roleOptions}
                    selectedValue={roles[r.id] ?? 'Cashier'}
                    onChange={(v: string) => setRoles({ ...roles, [r.id]: v })}
                    placeholder="Choose a role"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-60"
                  onClick={() =>
                    call(
                      () =>
                        supabase.rpc('decide_join_request', {
                          p_request_id: r.id,
                          p_approve: true,
                          p_role: roles[r.id] ?? 'Cashier',
                        }),
                      `${r.name} can now open the business`,
                    ).then((ok) => {
                      if (ok) void useAuthStore.getState().refreshSession();
                    })
                  }
                >
                  <UserCheck size={12} aria-hidden /> Let in
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-app-border text-app-text text-[11px] font-semibold hover:bg-app-card"
                  onClick={() =>
                    call(() =>
                      supabase.rpc('decide_join_request', {
                        p_request_id: r.id,
                        p_approve: false,
                      }),
                    )
                  }
                >
                  <X size={12} aria-hidden /> Turn away
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {requests.length === 0 && code && (
        <p className="text-[11px] text-app-text-muted inline-flex items-center gap-1">
          <Check size={12} aria-hidden /> Nobody is waiting.
        </p>
      )}
    </div>
  );
}
