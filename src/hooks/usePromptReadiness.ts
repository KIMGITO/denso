// Whether this person can send an M-Pesa or Airtel Money prompt right now, and if not, why in
// plain words. The phone box (MobileMoneyPhoneField) shows the reason read-only when the number
// it detected belongs to a network that can't be prompted. The server checks all of it again.
import { useEffect, useState } from 'react';
import { MpesaRepository, AirtelRepository, type PromptSender } from '../services/repositories';
import { useAppStore } from '../stores/appStore';
import { useBusinessStore } from '../stores/businessStore';
import { usePaymentMethods } from './usePaymentMethods';
import { hasRolePermission } from '../utils/permissions';
import type { PromptProvider } from '../types';

export type ProviderReadiness =
  | { readonly state: 'checking' }
  /** `viaPaystack`: no own keys for this network, so Paystack sends it. */
  | { readonly state: 'ready'; readonly viaPaystack: boolean }
  /** `notConnected`: connecting Daraja, Airtel or Paystack in Settings fixes it. */
  | { readonly state: 'blocked'; readonly reason: string; readonly notConnected?: true };

export type PromptReadiness = Readonly<Record<PromptProvider, ProviderReadiness>>;

const METHOD: Readonly<Record<PromptProvider, 'M-Pesa' | 'Airtel Money'>> = { mpesa: 'M-Pesa', airtel: 'Airtel Money' };
const PERMISSION: Readonly<Record<PromptProvider, 'payments.mpesa' | 'payments.airtel'>> = { mpesa: 'payments.mpesa', airtel: 'payments.airtel' };
/** Connection status is asked again after this long (keys are rarely changed). */
const STATUS_TTL_MS = 60_000;

/** 'unknown' = couldn't tell (offline); null = nobody can send it. */
type Connected = Readonly<Record<PromptProvider, PromptSender | 'unknown'>>;
const cache = new Map<string, { readonly at: number; readonly value: Promise<Connected> }>();

/** Who sends this branch's prompts for each network. */
function connectedFor(businessId: string): Promise<Connected> {
  const hit = cache.get(businessId);
  if (hit && Date.now() - hit.at < STATUS_TTL_MS) return hit.value;
  const ask = async (status: () => Promise<{ configured?: boolean; promptProvider?: PromptSender }>): Promise<PromptSender | 'unknown'> => {
    try {
      const s = await status();
      // A server from before Paystack prompts answers only `configured`.
      return s.promptProvider !== undefined ? s.promptProvider : s.configured ? 'own' : null;
    } catch {
      return 'unknown';
    }
  };
  const both = async (): Promise<Connected> => {
    const [mpesa, airtel] = await Promise.all([ask(() => MpesaRepository.status()), ask(() => AirtelRepository.status())]);
    return { mpesa, airtel };
  };
  const value = both();
  cache.set(businessId, { at: Date.now(), value });
  return value;
}

/** Forget the cached status, e.g. after keys are saved or removed. */
export function forgetPromptReadiness(): void {
  cache.clear();
}

export function usePromptReadiness(): PromptReadiness {
  const { currentEmployee } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const methods = usePaymentMethods();
  const [connected, setConnected] = useState<Connected | 'checking'>('checking');

  useEffect(() => {
    if (!businessId) return;
    let stale = false;
    setConnected('checking');
    void (async (): Promise<void> => {
      const c = await connectedFor(businessId);
      if (!stale) setConnected(c);
    })();
    return () => { stale = true; };
  }, [businessId]);

  const one = (p: PromptProvider): ProviderReadiness => {
    const name = METHOD[p];
    if (!methods.includes(name)) {
      return { state: 'blocked', reason: `${name} is switched off for this business, so this number can't be prompted.` };
    }
    if (!hasRolePermission(role, PERMISSION[p])) {
      return { state: 'blocked', reason: `Your role can't send ${name} prompts, so this number can't be prompted.` };
    }
    if (connected === 'checking') return { state: 'checking' };
    const sender = connected[p];
    if (sender === 'unknown') {
      return { state: 'blocked', reason: `Couldn't check whether ${name} is connected. Check the internet connection.` };
    }
    if (!sender) {
      return { state: 'blocked', notConnected: true, reason: `${name} isn't connected for this business yet, so this number can't be prompted.` };
    }
    return { state: 'ready', viaPaystack: sender === 'paystack' };
  };

  return { mpesa: one('mpesa'), airtel: one('airtel') };
}
