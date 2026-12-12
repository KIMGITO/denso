// The phone box for a mobile money prompt. The network comes from the number as it is typed
// (shared/kenyaPhone.ts): the M-Pesa or Airtel Money logo shows beside it, and nobody picks the
// provider by hand. When that network can't be prompted (switched off, not connected, or no
// prompt for it at all) the reason shows read-only and no prompt can be sent. Numbers can be
// ported, so "Number moved network?" lets staff send with the other network once; the server
// re-checks and keeps that choice on the prompt.
import type { ReactElement, Ref } from 'react';
import { AlertTriangle, Loader2, Smartphone } from 'lucide-react';
import TextInput from '../shared/Input';
import ProviderLogo from './ProviderLogo';
import {
  detectProvider, NETWORK_NAMES, normalizeKenyanPhone, PROVIDER_NAMES, providerByPrefix, type Detection,
} from '../../../supabase/functions/shared/kenyaPhone';
import type { PromptReadiness, ProviderReadiness } from '../../hooks/usePromptReadiness';
import type { PromptProvider } from '../../types';
import { Loader } from '@/src/components/shared/Loader';
import { openSettings } from '../../features/settings/openSettings';
import { useAppStore } from '../../stores/appStore';
import { hasRolePermission } from '../../utils/permissions';

const ALL: readonly PromptProvider[] = ['mpesa', 'airtel'];
const MANUAL_HINT = 'Take the payment manually (the customer pays to the till and you type the code) or use another phone number.';

/** Where a prompt can go, or null with nothing sendable. */
export interface PromptTarget {
  readonly provider: PromptProvider;
  /** 254XXXXXXXXX */
  readonly msisdn: string;
  readonly ported: boolean;
}

/** The prompt a typed number can get right now, or null (invalid, unknown network, or blocked). */
export function promptTarget(phone: string, movedTo: PromptProvider | null, readiness: PromptReadiness): PromptTarget | null {
  const d = detectProvider(phone, movedTo);
  if (d.kind !== 'provider' || readiness[d.provider].state !== 'ready') return null;
  return { provider: d.provider, msisdn: d.msisdn, ported: d.ported };
}

function networkName(d: Detection): string {
  if (d.kind !== 'provider' && d.kind !== 'no-provider') return '';
  return d.network ? NETWORK_NAMES[d.network] : 'unknown network';
}

/** Why this number can't be prompted, before the "pay manually" hint. */
function blockedReason(d: Detection, ready: ProviderReadiness | null): string {
  if (d.kind === 'no-provider') {
    return `This is ${d.network ? `a ${NETWORK_NAMES[d.network]}` : 'an unknown'} number, and there is no mobile money prompt for it here. `;
  }
  return ready?.state === 'blocked' ? `${ready.reason} ` : '';
}

export default function MobileMoneyPhoneField({
  phone, onPhoneChange, movedTo, onMovedToChange, readiness, label = 'Customer\'s phone number',
  disabled = false, autoFocus = false, inputRef, id, large = false,
}: {
  readonly phone: string;
  readonly onPhoneChange: (phone: string) => void;
  /** The network chosen because the number moved (ported); null = from the number. */
  readonly movedTo: PromptProvider | null;
  readonly onMovedToChange: (p: PromptProvider | null) => void;
  readonly readiness: PromptReadiness;
  readonly label?: string;
  readonly disabled?: boolean;
  readonly autoFocus?: boolean;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly id?: string;
  readonly large?: boolean;
}): ReactElement {
  const { currentEmployee } = useAppStore();
  const canConnect = hasRolePermission(currentEmployee?.role || 'Guest', 'settings.integrations');
  const d = detectProvider(phone, movedTo);
  const byPrefix = providerByPrefix(phone);
  const shown = d.kind === 'provider' ? d.provider : null;
  const ready = shown ? readiness[shown] : null;
  const blocked = d.kind === 'no-provider' || ready?.state === 'blocked';
  // Other networks the number may have moved to, that can actually be prompted.
  const moveOptions = d.kind === 'provider' || d.kind === 'no-provider'
    ? ALL.filter((p) => p !== byPrefix && p !== movedTo && readiness[p].state === 'ready')
    : [];

  const change = (value: string): void => {
    // A different number: the "moved network" choice was for the old one.
    if (movedTo && normalizeKenyanPhone(value) !== normalizeKenyanPhone(phone)) onMovedToChange(null);
    onPhoneChange(value);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-app-text-muted">
        {label}
      </label>
      <TextInput
        id={id}
        ref={inputRef}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        autoFocus={autoFocus}
        disabled={disabled}
        value={phone}
        onChange={(e) => change(e.target.value)}
        placeholder="0712 345 678"
        icon={<Smartphone />}
        invalid={d.kind === 'invalid' || blocked}
        suffix={
          shown ? (
            <ProviderLogo
              provider={shown}
              size="sm"
              muted={ready?.state !== 'ready'}
            />
          ) : undefined
        }
        className={large ? '!h-14' : ''}
        inputClassName={
          large ? '!text-lg font-semibold tracking-wide' : 'tracking-wide'
        }
        aria-describedby={id ? `${id}-network` : undefined}
      />

      <div
        id={id ? `${id}-network` : undefined}
        aria-live="polite"
        className="flex flex-col gap-1"
      >
        {d.kind === 'invalid' && (
          <p className="text-xs text-red-600 dark:text-red-400">
            That isn't a Kenyan mobile number. Type it as 07…, 01…, 254… or
            +254….
          </p>
        )}

        {d.kind === 'provider' && ready?.state === 'checking' && (
          <p className="text-xs text-app-text-muted flex items-center gap-1.5">
            <Loader size="inline" px={12} />{' '}
            {PROVIDER_NAMES[d.provider]} checking it is connected…
          </p>
        )}

        {d.kind === 'provider' && ready?.state === 'ready' && (
          <p className="text-xs text-app-text-muted">
            <span className="font-semibold text-app-text">
              {PROVIDER_NAMES[d.provider]}
            </span>
            {d.ported
              ? `   number moved from ${networkName(d)}`
              : `   ${networkName(d)} number`}
          </p>
        )}

        {blocked && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            {shown ? (
              <ProviderLogo
                provider={shown}
                size="sm"
                muted
                className="mt-0.5"
              />
            ) : (
              <AlertTriangle
                size={14}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <span>
              {blockedReason(d, ready)}
              {MANUAL_HINT}
              {ready?.state === 'blocked' && ready.notConnected && canConnect && (
                <button type="button" onClick={() => openSettings('paystack')} className="block mt-1 font-semibold underline cursor-pointer">
                  Open payment settings
                </button>
              )}
            </span>
          </div>
        )}

        {movedTo ? (
          <button
            type="button"
            onClick={() => onMovedToChange(null)}
            className="self-start text-xs font-semibold text-amber-600 hover:underline cursor-pointer"
          >
            Use the network from the number
          </button>
        ) : (
          moveOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="text-app-text-muted">Number moved network?</span>
              {moveOptions.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onMovedToChange(p)}
                  className="font-semibold text-amber-600 hover:underline cursor-pointer"
                >
                  It's on {PROVIDER_NAMES[p]} now
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}
