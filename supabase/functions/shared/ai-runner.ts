// supabase/edge_functions/shared/ai-runner.ts
// Provider-agnostic AI runner. The platform admin picks ONE provider, model and key in the
// console (any provider, or any OpenAI-compatible service by base URL). No key rotation and no
// hidden fallback to another provider: what is set is what answers, so a test shows the truth.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export interface AISettings {
  provider: string;
  api_key: string;
  /** OpenAI-compatible address; required for "custom", optional override for the others. */
  base_url?: string;
  model: string;
  temperature: number;
  max_tokens: number;
  top_p: number;
  top_k: number;
  system_prompt?: string;
  /** Per-use switches the business set ({"website": false} = off). */
  uses?: Record<string, boolean>;
  enabled: boolean;
  /** The plan has the business bring its own AI key (Perpetual): never use the platform's keys. */
  own_key?: boolean;
  /** Set when the plan refuses this request (no AI in the plan, read-only, today's cap used). */
  blocked?: "not_in_plan" | "read_only" | "cap_reached";
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AIRunnerOptions {
  systemInstruction: string;
  messages: ChatMessage[];
  responseMimeType?: string;
  responseSchema?: unknown;
}

/** Why the AI didn't answer, in a form the app can turn into a plain message. */
export type AIFailureCode =
  | "out_of_credit"   // the provider says the account has no credit left
  | "invalid_key"     // the key was refused
  | "no_key"          // no key set at all
  | "busy"            // rate limits, timeouts, models not answering
  | "disabled"        // the Owner turned the AI off
  | "not_in_plan"     // the plan has no AI
  | "read_only"       // the plan has ended (read-only or suspended)
  | "cap_reached";    // today's AI requests for the plan are used up

export interface AIRunnerResult {
  success: boolean;
  text: string;
  /** Technical reason, for logs and the Owner's hint. Never shown as-is to staff. */
  error?: string;
  code?: AIFailureCode;
}

/** What anyone using the app sees when the AI can't answer. */
export function friendlyAIMessage(code?: AIFailureCode): string {
  switch (code) {
    case "disabled":
      return "This part of the assistant is switched off for this business. The owner can turn it on in Settings, AI.";
    case "not_in_plan":
      return "The assistant isn't part of this business's plan.";
    case "read_only":
      return "The assistant is paused until the plan is renewed.";
    case "cap_reached":
      return "Today's assistant questions for this plan are used up. They start again at midnight.";
    case "out_of_credit":
    case "invalid_key":
    case "no_key":
      return "The assistant is resting for now. Everything else in the app works as normal. Please try again later.";
    default:
      return "The assistant is busy right now. Please try again in a minute.";
  }
}

/** One plain line for Owners and Admins saying what to fix. Names secrets, never their values. */
export function ownerAIHint(code?: AIFailureCode): string {
  switch (code) {
    case "out_of_credit":
      return "The AI account has no credit left. Top it up, or set another provider or key in the platform console, AI.";
    case "invalid_key":
      return "The AI key was refused. Check it in the platform console, AI, and press Test.";
    case "no_key":
      return "No AI key is set. Add one in the platform console, AI.";
    case "disabled":
      return "This use of the AI is switched off in Settings, AI.";
    case "not_in_plan":
      return "AI and insights is not in this plan. Upgrade, or on Pro buy it as an add-on.";
    case "read_only":
      return "The plan has ended, so the assistant is paused. Renew the plan to use it again.";
    case "cap_reached":
      return "Today's AI limit for the plan is used up. It resets at midnight (Nairobi time).";
    default:
      return "The AI service is busy or slow right now. If this keeps happening, check the AI settings.";
  }
}

/** What a business can switch on or off (ai_settings.uses; missing = on). */
export type AIUse = "assistant" | "insights" | "website" | "messages";

/**
 * The AI settings for one request of a business, and its place in today's plan allowance.
 * The platform runs the AI (provider, model, keys): a business only adds its "Assistant
 * instructions" and can switch the assistant off. A plan with own_ai_key (Perpetual) uses the
 * business's own provider and key instead, and never the platform's.
 * Each call counts as one AI request for the company (fn_ai_use); call it once per request.
 */
export async function loadAISettings(businessId: string, purpose?: AIUse): Promise<AISettings> {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const own = await loadBusinessAISettings(supabase, businessId);
  // Switched off by the business (all AI, or this use): no request is made or counted.
  if (own.enabled === false || (purpose && own.uses?.[purpose] === false)) {
    return { ...own, api_key: "", enabled: false };
  }

  const { data: plan, error: planErr } = await supabase.rpc("fn_ai_plan", { p_business_id: businessId });
  if (planErr || !plan) {
    // A server without plans (before 20261204002): the business's own settings, as before.
    if (planErr) console.warn("[ai-runner] no plan info, using the business settings:", planErr.message);
    return own;
  }

  const { data: use } = await supabase.rpc("fn_ai_use", { p_business_id: businessId });
  const blocked = use && use.allowed === false ? (use.reason as AISettings["blocked"]) ?? "not_in_plan" : undefined;

  if (plan.own_key) {
    return { ...own, own_key: true, blocked };
  }
  const p = plan.platform || {};
  return {
    provider: p.provider || "huggingface",
    model: p.model || "",
    api_key: p.api_key || "",
    base_url: p.base_url || "",
    temperature: Number(p.temperature ?? 0.7),
    max_tokens: Number(p.max_tokens ?? 2048),
    top_p: Number(p.top_p ?? 0.95),
    top_k: Number(p.top_k ?? 40),
    system_prompt: own.system_prompt || "",
    enabled: p.enabled !== false,
    own_key: false,
    blocked,
  };
}

/** The business's own row (its instructions and switch; provider and key only matter on own-key plans). */
async function loadBusinessAISettings(supabase: any, businessId: string): Promise<AISettings> {

  const { data: aiData } = await supabase
    .from("ai_settings")
    .select("provider, api_key, base_url, model, temperature, max_tokens, top_p, top_k, system_prompt, enabled, uses")
    .eq("business_id", businessId)
    .maybeSingle();

  if (aiData) return aiData as AISettings;

  // A branch with no settings of its own uses the AI the owner set on another branch.
  const { data: sourceId } = await supabase.rpc("fn_ai_settings_business", { p_business_id: businessId });
  if (sourceId && sourceId !== businessId) {
    const { data: shared } = await supabase
      .from("ai_settings")
      .select("provider, api_key, base_url, model, temperature, max_tokens, top_p, top_k, system_prompt, enabled, uses")
      .eq("business_id", sourceId)
      .maybeSingle();
    if (shared) return shared as AISettings;
  }

  const { data: intData } = await supabase
    .from("integration_configurations")
    .select("payload")
    .eq("business_id", businessId)
    .eq("section", "ai_settings")
    .maybeSingle();

  if (intData?.payload) return intData.payload as AISettings;

  return {
    provider: "huggingface",
    model: "Qwen/Qwen2.5-72B-Instruct",
    api_key: "",
    temperature: 0.7,
    max_tokens: 2048,
    top_p: 0.95,
    top_k: 40,
    enabled: true,
  };
}

/** Providers the runner can call. "custom" is any OpenAI-compatible service, by base URL. */
export const AI_PROVIDERS = [
  "huggingface", "gemini", "openai", "anthropic", "deepseek", "groq", "openrouter", "mistral", "xai", "together", "custom",
] as const;
export type AIProvider = typeof AI_PROVIDERS[number];

export function normalizeProvider(p?: string | null): AIProvider {
  const v = String(p || "").trim().toLowerCase();
  return (AI_PROVIDERS as readonly string[]).includes(v) ? (v as AIProvider) : "huggingface";
}

/** OpenAI-compatible addresses (everything but Gemini and Anthropic speaks this). */
export const OPENAI_COMPAT_URLS: Partial<Record<AIProvider, string>> = {
  huggingface: "https://router.huggingface.co/v1",
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com",
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  mistral: "https://api.mistral.ai/v1",
  xai: "https://api.x.ai/v1",
  together: "https://api.together.xyz/v1",
};

/** The model each provider uses when none is chosen. */
export const DEFAULT_MODELS: Record<AIProvider, string> = {
  huggingface: "Qwen/Qwen2.5-72B-Instruct",
  gemini: "gemini-3.8-flash",
  openai: "gpt-6-luna",
  anthropic: "claude-haiku-5-5",
  deepseek: "deepseek-flash",
  groq: "openai/gpt-oss-120b",
  openrouter: "meta-llama/llama-3.3-70b-instruct",
  mistral: "mistral-small-latest",
  xai: "grok-4",
  together: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
  custom: "",
};

/** The model to call: exactly the one set, or the provider's default when none is set. */
export function currentModel(provider: AIProvider, model?: string | null): string {
  const m = String(model ?? "").trim();
  return m || DEFAULT_MODELS[provider];
}

/**
 * A key fit to go in an HTTP header, or "" if it isn't one. The settings screen shows
 * keys masked as "abcd••••••••wxyz"; sending that back as a key made fetch fail with
 * "headers of RequestInit is not a valid ByteString".
 */
export function cleanKey(key?: string | null): string {
  const k = String(key ?? "").trim();
  // Printable ASCII only, no spaces: matches "sk-abc123", rejects "sk abc" and "abcd••••wxyz".
  if (!k || k.includes("•") || !/^[\x21-\x7e]+$/.test(k)) return "";
  return k;
}

/** True when the value is the masked display form of a stored key. */
export function isMaskedKey(key?: string | null): boolean {
  return String(key ?? "").includes("•");
}

export async function runAI(settings: AISettings | null | undefined, options: AIRunnerOptions): Promise<AIRunnerResult> {
  const s: AISettings = settings || { provider: "huggingface", model: "", api_key: "", temperature: 0.7, max_tokens: 2048, top_p: 0.95, top_k: 40, enabled: true };

  if (s.blocked) {
    return { success: false, text: "", error: `Plan: ${s.blocked}`, code: s.blocked };
  }
  if (s.enabled === false) {
    return { success: false, text: "", error: "AI is switched off.", code: "disabled" };
  }

  const provider = normalizeProvider(s.provider);
  // Own key (Perpetual): only their key. Platform: the key set in the console, else the
  // provider's Supabase secret (kept so a server set up the old way keeps working).
  const apiKey = s.own_key ? cleanKey(s.api_key) : providerKey(provider, s.api_key);
  console.log(`[ai-runner] ${provider} / ${currentModel(provider, s.model) || "(no model)"}`);
  const res = await executeProvider(provider, apiKey, s, options);
  return res.success ? res : { ...res, code: res.code || "busy" };
}

/** The key to use: the one in the settings, else the provider's Supabase secret. */
export function providerKey(provider: AIProvider, settingsKey?: string | null): string {
  const secretName: Partial<Record<AIProvider, string>> = {
    huggingface: "HF_TOKEN",
    openai: "OPENAI_API_KEY",
    gemini: "GEMINI_API_KEY",
    deepseek: "DEEPSEEK_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    groq: "GROQ_API_KEY",
    openrouter: "OPENROUTER_API_KEY",
    mistral: "MISTRAL_API_KEY",
    xai: "XAI_API_KEY",
    together: "TOGETHER_API_KEY",
  };
  const name = secretName[provider];
  return cleanKey(settingsKey) || (name ? cleanKey(Deno.env.get(name)) : "");
}

export interface AITestResult extends AIRunnerResult {
  provider: string;
  model: string;
  ms: number;
}

/** Calls the given provider once, exactly as set, and says how long it took. */
export async function testProvider(settings: AISettings, options: AIRunnerOptions): Promise<AITestResult> {
  const provider = normalizeProvider(settings.provider);
  const model = currentModel(provider, settings.model);
  const started = Date.now();
  const res = await executeProvider(provider, providerKey(provider, settings.api_key), settings, options);
  return { ...res, provider, model, ms: Date.now() - started };
}

// Provider errors about money: matches "insufficient_quota", "Payment Required"; rejects "model not found".
const CREDIT_WORDS = /credit|quota|billing|payment required|insufficient|balance|exceeded your current/i;
// Provider errors about the key: matches "Invalid API key", "HTTP 401"; rejects "HTTP 429".
const KEY_WORDS = /api[ _-]?key|unauthori[sz]ed|authenticat|invalid.*(key|token)|permission|forbidden|HTTP 40[13]/i;

function classify(res: AIRunnerResult): AIRunnerResult {
  if (res.success || res.code) return res;
  const e = res.error || "";
  if (CREDIT_WORDS.test(e)) return { ...res, code: "out_of_credit" };
  if (KEY_WORDS.test(e)) return { ...res, code: "invalid_key" };
  return { ...res, code: "busy" };
}

async function executeProvider(provider: AIProvider, apiKey: string, settings: AISettings, options: AIRunnerOptions): Promise<AIRunnerResult> {
  if (!apiKey) {
    return { success: false, text: "", code: "no_key", error: `No ${provider} key is set.` };
  }
  const model = currentModel(provider, settings.model);
  if (!model) {
    return { success: false, text: "", code: "busy", error: "No model is set." };
  }
  const set: AISettings = { ...settings, model };
  // Trailing slashes off: "https://x.ai/v1/" becomes "https://x.ai/v1".
  const baseUrl = String(set.base_url || "").trim().replace(/\/+$/, "") || OPENAI_COMPAT_URLS[provider] || "";
  try {
    if (provider === "gemini") return classify(await runGemini(apiKey, set, options));
    if (provider === "anthropic") return classify(await runAnthropic(apiKey, set, options));
    if (!baseUrl) return { success: false, text: "", code: "busy", error: "No address (base URL) is set for this provider." };
    return classify(await runOpenAICompat(baseUrl, apiKey, set, options));
  } catch (err: unknown) {
    return classify({ success: false, text: "", error: err instanceof Error ? err.message : "Provider error" });
  }
}

/**
 * Chat models a provider serves right now, read from its own model list. Hugging Face
 * and OpenRouter lists are public; the others need the key.
 */
export async function listProviderModels(provider: AIProvider, apiKey: string, baseUrl?: string): Promise<string[]> {
  const get = async (url: string, headers: Record<string, string> = {}) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    const body = await res.json().catch(() => ({} as any));
    if (!res.ok) throw new Error(String(body?.error?.message || body?.error || `HTTP ${res.status}`).slice(0, 200));
    return body;
  };
  const bearer = { Authorization: `Bearer ${apiKey}` };
  // Skip models the provider marks as switched off (Groq keeps retired ones in its
  // list with active: false, e.g. gemma2-9b-it).
  const ids = (body: any) =>
    (Array.isArray(body?.data) ? body.data.filter((m: any) => m?.active !== false).map((m: any) => String(m.id)) : []) as string[];
  const notChat = /embed|whisper|tts|audio|realtime|transcribe|image|dall-e|moderation|search|guard|vision-exp|davinci|babbage/i;

  let list: string[] = [];
  switch (provider) {
    case "huggingface":
      list = ids(await get("https://router.huggingface.co/v1/models"));
      break;
    case "mistral":
    case "xai":
    case "together":
    case "custom": {
      const base = String(baseUrl || "").trim().replace(/\/+$/, "") || OPENAI_COMPAT_URLS[provider] || "";
      if (!base) throw new Error("No address (base URL) is set.");
      const body = await get(`${base}/models`, bearer);
      list = Array.isArray(body) ? body.map((m: any) => String(m?.id || "")) : ids(body);
      break;
    }
    case "openrouter":
      list = ids(await get("https://openrouter.ai/api/v1/models"));
      break;
    case "gemini": {
      const body = await get(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(apiKey)}`);
      list = (body?.models || [])
        .filter((m: any) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m: any) => String(m.name).replace(/^models\//, ""));
      break;
    }
    case "openai":
      list = ids(await get("https://api.openai.com/v1/models", bearer)).filter((id) => /^(gpt|o\d|chatgpt)/.test(id));
      break;
    case "groq":
      list = ids(await get("https://api.groq.com/openai/v1/models", bearer));
      break;
    case "deepseek":
      list = ids(await get("https://api.deepseek.com/models", bearer));
      break;
    case "anthropic":
      list = ids(await get("https://api.anthropic.com/v1/models?limit=100", { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }));
      break;
  }
  return Array.from(new Set(list.filter((id) => id && !notChat.test(id)))).sort();
}

async function runGemini(apiKey: string, settings: AISettings, options: AIRunnerOptions): Promise<AIRunnerResult> {
  const contents = options.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const generationConfig: Record<string, unknown> = {
    temperature: settings.temperature ?? 0.4,
    topK: settings.top_k ?? 40,
    topP: settings.top_p ?? 0.95,
    maxOutputTokens: settings.max_tokens ?? 2048,
  };

  if (options.responseMimeType) generationConfig.responseMimeType = options.responseMimeType;
  if (options.responseSchema) generationConfig.responseSchema = options.responseSchema;

  const payload: Record<string, unknown> = { contents, generationConfig };

  if (options.systemInstruction) {
    payload.systemInstruction = { parts: [{ text: options.systemInstruction }] };
  }

  const baseModel = String(settings.model || DEFAULT_MODELS.gemini).replace(/^models\//, "");
  
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(baseModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await resp.json();
    if (!resp.ok) return { success: false, text: "", error: result.error?.message || `HTTP ${resp.status}` };

    const parts: any[] = result.candidates?.[0]?.content?.parts || [];
    const text = parts.filter((p) => !p?.thought && typeof p?.text === "string").map((p) => p.text).join("");
    if (text) return { success: true, text };

    return { success: false, text: "", error: "Gemini returned empty response" };
  } catch (err: any) {
    return { success: false, text: "", error: err.message || "Network error calling Gemini" };
  }
}

async function runOpenAICompat(baseUrl: string, apiKey: string, settings: AISettings, options: AIRunnerOptions): Promise<AIRunnerResult> {
  const messages = [
    { role: "system", content: options.systemInstruction },
    ...options.messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content })),
  ];

  const model = settings.model || DEFAULT_MODELS.openai;
  // OpenAI's GPT-5/6 and o-series models refuse `max_tokens` and any temperature but
  // the default; they take `max_completion_tokens` instead.
  const reasoningModel = baseUrl.includes("api.openai.com") && /^(gpt-[5-9]|o\d)/.test(model);
  const payload: Record<string, unknown> = { model, messages };
  if (reasoningModel) {
    payload.max_completion_tokens = Math.max(settings.max_tokens ?? 2048, 4096);
  } else {
    payload.temperature = settings.temperature ?? 0.5;
    payload.max_tokens = settings.max_tokens ?? 2048;
  }

  if (options.responseMimeType === "application/json") {
    payload.response_format = { type: "json_object" };
  }

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) return { success: false, text: "", error: data.error?.message || `HTTP ${res.status}` };

    return { success: true, text: data.choices?.[0]?.message?.content || "" };
  } catch (err: any) {
    return { success: false, text: "", error: err.message || "Network error" };
  }
}

async function runAnthropic(apiKey: string, settings: AISettings, options: AIRunnerOptions): Promise<AIRunnerResult> {
  const messages = options.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));

  const payload: Record<string, unknown> = {
    model: settings.model || DEFAULT_MODELS.anthropic,
    system: options.systemInstruction,
    messages,
    max_tokens: Math.max(settings.max_tokens ?? 2048, 4096),
  };
  // Claude 4.7 and later (all 5.x) return a 400 for temperature; older ones accept it.
  const m = String(payload.model);
  if (!/claude-(opus|sonnet|haiku|fable|mythos)-(5|4-[78])/.test(m)) {
    payload.temperature = settings.temperature ?? 0.5;
  }

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) return { success: false, text: "", error: data.error?.message || `HTTP ${res.status}` };

    // Thinking is on by default on current models, so the reply can start with a
    // thinking block; take the text blocks.
    const text = (data.content || []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("");
    if (!text) return { success: false, text: "", error: data.stop_reason === "refusal" ? "Claude declined this request." : "Claude returned an empty reply." };
    return { success: true, text };
  } catch (err: any) {
    return { success: false, text: "", error: err.message || "Network error calling Anthropic" };
  }
}

