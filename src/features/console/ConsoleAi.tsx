// src/features/console/ConsoleAi.tsx
// Platform console, AI: any provider, model and key for every company (or one company on an
// own-key plan), a Test that really calls the AI, and today's use per company against its cap
// (a company over its cap is cut off by fn_ai_use; 20261222001).

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import SearchableDropdown from '../../components/SearchableDropdown';
import { Field, NumberInput, TextInput } from '../../components/shared/Input';
import { Switch } from '../../components/shared/Switch';
import { toUserMessage } from '../../utils/userError';
import { ActionBar, ConfirmButton, btnQuiet, card, useCall } from './common';

/** Same list as fn_ai_provider_ok (SQL) and AI_PROVIDERS (ai-runner.ts). */
export const AI_PROVIDERS: { id: string; label: string; sublabel: string; example: string }[] = [
  { id: 'gemini', label: 'Google Gemini', sublabel: 'aistudio.google.com', example: 'gemini-1.5-flash' },
  { id: 'openai', label: 'OpenAI', sublabel: 'platform.openai.com', example: 'gpt-4o-mini' },
  { id: 'anthropic', label: 'Anthropic Claude', sublabel: 'console.anthropic.com', example: 'claude-haiku-5-5' },
  { id: 'huggingface', label: 'Hugging Face', sublabel: 'huggingface.co', example: 'Qwen/Qwen2.5-72B-Instruct' },
  { id: 'deepseek', label: 'DeepSeek', sublabel: 'platform.deepseek.com', example: 'deepseek-chat' },
  { id: 'groq', label: 'Groq', sublabel: 'console.groq.com', example: 'openai/gpt-oss-120b' },
  { id: 'openrouter', label: 'OpenRouter', sublabel: 'openrouter.ai (many models)', example: 'meta-llama/llama-3.3-70b-instruct' },
  { id: 'mistral', label: 'Mistral', sublabel: 'console.mistral.ai', example: 'mistral-small-latest' },
  { id: 'xai', label: 'xAI Grok', sublabel: 'console.x.ai', example: 'grok-4' },
  { id: 'together', label: 'Together AI', sublabel: 'api.together.xyz', example: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { id: 'custom', label: 'Any other (OpenAI-compatible)', sublabel: 'Ollama, LM Studio, Azure, Fireworks...', example: 'model-name' },
];

/** Defaults when a box is emptied (same as the platform_ai_settings column defaults). */
const DEFAULTS = { temperature: 0.7, max_tokens: 2048, top_p: 0.95, top_k: 40 } as const;
const MS_PER_SECOND = 1000;

interface Setup {
  provider: string;
  model: string;
  base_url: string;
  has_key: boolean;
  key_end: string | null;
}

interface TestResult {
  success: boolean;
  text?: string;
  error?: string;
  provider?: string;
  model?: string;
  ms?: number;
}

/** Provider, model, address and key boxes, a model list from the provider, and a Test. */
function ProviderFields({ value, onChange, apiKey, onKey, saved, tenantId }: {
  value: Pick<Setup, 'provider' | 'model' | 'base_url'>;
  onChange: (p: Partial<Setup>) => void;
  apiKey: string;
  onKey: (v: string) => void;
  saved: Setup | null;
  tenantId?: string;
}) {
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsNote, setModelsNote] = useState('');
  const [prompt, setPrompt] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const info = AI_PROVIDERS.find((p) => p.id === value.provider);
  const sameProvider = saved?.provider === value.provider;
  const body = (action: string, extra: Record<string, unknown> = {}) => ({
    action,
    config: { ...value, api_key: apiKey.trim() || undefined, tenant_id: tenantId, ...extra },
  });

  const loadModels = async () => {
    setModelsNote('Loading...');
    try {
      const r = await SupabaseService.callEdgeFunction('ai-config', body('platform_models'));
      setModels(r?.models ?? []);
      setModelsNote(r?.success ? `${r.models.length} models` : r?.error || 'The provider did not list its models; type the name.');
    } catch (e) {
      setModels(null);
      setModelsNote(toUserMessage(e, 'Could not load the models.'));
    }
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult(await SupabaseService.callEdgeFunction('ai-config', body('platform_test', { prompt })));
    } catch (e) {
      setResult({ success: false, error: toUserMessage(e, 'The test could not run.') });
    }
    setTesting(false);
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider">
          <SearchableDropdown
            items={AI_PROVIDERS.map((p) => ({
              id: p.id,
              label: p.label,
              sublabel: p.sublabel,
            }))}
            selectedValue={value.provider}
            onChange={(id) => {
              onChange({ provider: id });
              setModels(null);
              setModelsNote('');
              setResult(null);
            }}
            placeholder="Choose a provider"
            searchPlaceholder="Search providers"
          />
        </Field>
        <Field label="Model" hint={info ? `e.g. ${info.example}` : undefined}>
          <div className="flex gap-1.5">
            <TextInput
              value={value.model}
              onChange={(e) => onChange({ model: e.target.value.trim() })}
              placeholder={info?.example}
            />
            <button
              type="button"
              className={`${btnQuiet} shrink-0`}
              onClick={loadModels}
            >
              List
            </button>
          </div>
        </Field>
      </div>
      {models && models.length > 0 && (
        <Field label="Models the provider has" hint={modelsNote}>
          <SearchableDropdown
            items={models.map((m) => ({ id: m, label: m }))}
            selectedValue={models.includes(value.model) ? value.model : ''}
            onChange={(m) => onChange({ model: m })}
            placeholder="Pick a model"
            searchPlaceholder="Search models"
          />
        </Field>
      )}
      {modelsNote && !(models && models.length) && (
        <p className="text-[11px] text-app-text-muted">{modelsNote}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="API key"
          hint={
            saved?.has_key && sameProvider
              ? `A key ending ${
                  saved.key_end ?? '...'
                } is saved; leave empty to keep it`
              : 'No key saved for this provider yet'
          }
        >
          <TextInput
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => onKey(e.target.value)}
            placeholder="Paste the key"
          />
        </Field>
        <Field
          label={
            value.provider === 'custom'
              ? 'Address (base URL)'
              : 'Address (optional)'
          }
          hint={
            value.provider === 'custom'
              ? 'e.g. https://my-server.com/v1'
              : "Leave empty for the provider's own"
          }
        >
          <TextInput
            value={value.base_url}
            onChange={(e) => onChange({ base_url: e.target.value.trim() })}
            placeholder="https://..."
          />
        </Field>
      </div>

      <div className="rounded-xl bg-app-bg p-3 space-y-2">
        <p className="text-xs font-semibold">Test the AI</p>
        <p className="text-[11px] text-app-text-muted">
          Sends one real question with what is on screen (saved or not). Not
          counted against any company.
        </p>
        <div className="flex flex-col sm:flex-row gap-1.5">
          <TextInput
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Question (optional): Say you are working"
          />
          <button
            type="button"
            className={`${btnQuiet} shrink-0`}
            disabled={testing || !value.model.trim()}
            onClick={test}
          >
            {testing ? 'Testing...' : 'Test'}
          </button>
        </div>
        {result && (
          <div
            className={`rounded-lg p-2.5 text-xs ring-1 ${
              result.success
                ? 'ring-emerald-500/40 bg-emerald-500/5'
                : 'ring-red-500/40 bg-red-500/5'
            }`}
          >
            <p className="flex items-center gap-1.5 font-semibold">
              {result.success ? (
                <CheckCircle2 size={14} className="text-emerald-500" />
              ) : (
                <XCircle size={14} className="text-red-500" />
              )}
              {result.success ? 'Working' : 'Not working'}
              {result.model && (
                <span className="font-normal text-app-text-muted">
                  {' '}
                  {result.provider} / {result.model}
                  {result.ms != null
                    ? `   ${(result.ms / MS_PER_SECOND).toFixed(1)} s`
                    : ''}
                </span>
              )}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words">
              {result.success ? result.text : result.error}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================================
// Platform AI (every company not on its own key)
// ============================================================================================
interface AiSettings extends Setup {
  temperature: number;
  max_tokens: number;
  top_p: number;
  top_k: number;
  enabled: boolean;
}

interface UsageRow {
  tenant_id: string;
  name: string;
  cap: number;
  own_key: boolean;
  has_ai: boolean;
  writable: boolean;
  calls: number;
  refused: number;
}

function usageState(r: UsageRow): { text: string; tone: string } {
  if (!r.has_ai) return { text: 'No AI in plan', tone: 'text-app-text-muted' };
  if (!r.writable) return { text: 'Paused (plan ended)', tone: 'text-red-500' };
  if (r.own_key && r.cap <= 0) return { text: 'Own key, no cap', tone: 'text-app-text-muted' };
  if (r.cap <= 0) return { text: 'Cut off (cap 0)', tone: 'text-red-500' };
  if (r.calls >= r.cap) return { text: 'Cut off for today', tone: 'text-red-500' };
  return { text: `${r.cap - r.calls} left`, tone: 'text-emerald-600' };
}

export function AiSection() {
  const { call, busy } = useCall();
  const [s, setS] = useState<AiSettings | null>(null);
  const [key, setKey] = useState('');
  const [usage, setUsage] = useState<UsageRow[] | null>(null);
  const load = useCallback(async () => {
    const r = await call<AiSettings>('platform_ai_settings_get');
    if (r) setS({ ...r, base_url: r.base_url ?? '' });
    const u = await getSupabase().rpc('platform_ai_usage_today');
    setUsage((u.data as UsageRow[]) ?? []);
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);
  if (!s) return <p className="text-sm text-app-text-muted">Loading...</p>;
  const put = (p: Partial<AiSettings>) => setS({ ...s, ...p });
  const save = async () => {
    const r = await call<AiSettings>('platform_update_ai_settings', {
      p_settings: {
        provider: s.provider, model: s.model, base_url: s.base_url, api_key: key.trim(),
        temperature: s.temperature, max_tokens: s.max_tokens, top_p: s.top_p, top_k: s.top_k, enabled: s.enabled,
      },
    }, 'AI settings saved.');
    if (r) {
      setS({ ...r, base_url: r.base_url ?? '' });
      setKey('');
    }
  };
  const removeKey = async () => {
    const r = await call<AiSettings>('platform_update_ai_settings', { p_settings: { clear_key: true } }, 'Key removed.');
    if (r) setS({ ...r, base_url: r.base_url ?? '' });
  };

  return (
    <div className="space-y-4">
      <div className={`${card} space-y-3`}>
        <Switch checked={s.enabled} onChange={(v) => put({ enabled: v })} label="AI on for every company" description="Off stops the assistant and insights everywhere (own-key plans too)." />
        <ProviderFields value={s} onChange={put} apiKey={key} onKey={setKey} saved={s} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Temperature"><NumberInput value={s.temperature} onChange={(v) => put({ temperature: v ?? DEFAULTS.temperature })} min={0} max={2} /></Field>
          <Field label="Longest answer (tokens)"><NumberInput value={s.max_tokens} onChange={(v) => put({ max_tokens: v ?? DEFAULTS.max_tokens })} decimals={0} min={64} max={32768} /></Field>
          <Field label="Top p"><NumberInput value={s.top_p} onChange={(v) => put({ top_p: v ?? DEFAULTS.top_p })} min={0.01} max={1} /></Field>
          <Field label="Top k"><NumberInput value={s.top_k} onChange={(v) => put({ top_k: v ?? DEFAULTS.top_k })} decimals={0} min={0} /></Field>
        </div>
        <p className="text-[11px] text-app-text-muted">One provider, one key, one model: nothing else is tried behind it. The key is kept on the server and never shown again.</p>
        <ActionBar left={s.has_key ? <button type="button" className={btnQuiet} disabled={busy} onClick={removeKey}>Remove saved key</button> : undefined}>
          <ConfirmButton tone={s.enabled ? 'save' : 'danger'} label="Save AI settings" disabled={busy || !s.model.trim()} question="Save AI settings?" details={s.enabled ? 'Applies to every company not on its own key.' : 'AI will be OFF for every company.'} onConfirm={save} />
        </ActionBar>
      </div>

      <div className={`${card} space-y-2`}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Use today and limits</p>
          <button type="button" className={btnQuiet} onClick={load}>Refresh</button>
        </div>
        <p className="text-[11px] text-app-text-muted">A company is cut off automatically when it reaches its daily cap (set per plan, or per company under Companies, Limits). It starts again at midnight, Nairobi time.</p>
        {!usage && <p className="text-sm text-app-text-muted">Loading...</p>}
        {usage && !usage.length && <p className="text-sm text-app-text-muted">No companies yet.</p>}
        {usage && usage.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-app-text-muted text-left">
                <tr><th className="py-1.5 pr-2 font-semibold">Company</th><th className="py-1.5 px-2 font-semibold text-right">Today</th><th className="py-1.5 px-2 font-semibold text-right">Cap</th><th className="py-1.5 px-2 font-semibold text-right">Refused</th><th className="py-1.5 pl-2 font-semibold">State</th></tr>
              </thead>
              <tbody>
                {usage.map((r) => {
                  const st = usageState(r);
                  return (
                    <tr
                      key={r.tenant_id}
                      className="border-t border-app-border"
                    >
                      <td className="py-1.5 pr-2 font-medium">
                        {r.name}
                        {r.own_key ? (
                          <span className="text-app-text-muted"> own key</span>
                        ) : null}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {r.calls}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {r.cap > 0 ? r.cap : '-'}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {r.refused}
                      </td>
                      <td className={`py-1.5 pl-2 font-semibold ${st.tone}`}>
                        {st.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================================
// A company's own AI account (own-key plans)
// ============================================================================================
export function CompanyAi({ tenantId }: { tenantId: string }) {
  const { call, busy } = useCall();
  const [saved, setSaved] = useState<Setup | null>(null);
  const [v, setV] = useState<Pick<Setup, 'provider' | 'model' | 'base_url'>>({ provider: 'gemini', model: '', base_url: '' });
  const [key, setKey] = useState('');
  const load = useCallback(async () => {
    const r = await call<Setup | true>('platform_company_ai', { p_tenant_id: tenantId });
    const row = r && typeof r === 'object' ? r : null;
    setSaved(row);
    if (row) setV({ provider: row.provider, model: row.model, base_url: row.base_url ?? '' });
  }, [call, tenantId]);
  useEffect(() => {
    load();
  }, [load]);
  const save = async () => {
    if (await call('platform_set_company_ai', {
      p_tenant_id: tenantId, p_provider: v.provider, p_model: v.model.trim(), p_api_key: key.trim() || null, p_base_url: v.base_url || null,
    }, 'AI set up for this company.')) {
      setKey('');
      load();
    }
  };
  return (
    <section className="space-y-3 border-t border-app-border pt-4">
      <h4 className="font-semibold">Their own AI account</h4>
      <p className="text-xs text-app-text-muted">This plan uses the company's own AI account. You set it up here; the company only switches uses on or off. A daily cap set under Limits still cuts them off.</p>
      <ProviderFields value={v} onChange={(p) => setV({ ...v, ...p })} apiKey={key} onKey={setKey} saved={saved} tenantId={tenantId} />
      <button type="button" disabled={busy || !v.model.trim()} className={btnQuiet} onClick={save}>Save AI set-up</button>
    </section>
  );
}
