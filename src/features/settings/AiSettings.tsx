// src/features/settings/AiSettings.tsx
// Settings → AI assistant: the platform runs the AI; the business switches each use on or off (20261205001).

import { useEffect, useState } from 'react';
import { MessageSquareText, Save } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { SupabaseService } from '../../services/supabaseService';
import { toUserMessage } from '../../utils/userError';
import { Switch } from '../../components/shared/Switch';
import AiUsagePanel from '../../components/assistant/AiUsagePanel';
import { Loader } from '@/src/components/shared/Loader';

export default function AiSettings() {
  const { showToast, activeBusinessId } = useAppStore();
  const [aiConfig, setAiConfig] = useState<{ enabled: boolean; uses: Record<string, boolean>; system_prompt: string; own_key?: boolean }>({
    enabled: true,
    uses: {},
    system_prompt: '',
  });
  const [savingAi, setSavingAi] = useState(false);

  // ── AI settings (switches and instructions) ──
  useEffect(() => {
    if (!activeBusinessId) return;
    SupabaseService.callEdgeFunction('ai-config', { action: 'get', businessId: activeBusinessId })
      .then((data) => {
        if (data?.success && data.config) setAiConfig(data.config);
      })
      .catch((err) => console.error('Failed to load AI settings:', err));
  }, [activeBusinessId]);

  const handleSaveAiConfig = async () => {
    setSavingAi(true);
    try {
      const data = await SupabaseService.callEdgeFunction('ai-config', {
        action: 'save',
        businessId: activeBusinessId,
        config: aiConfig,
      });
      if (!data?.success) throw new Error(data?.error || 'Could not save.');
      setAiConfig(data.config);
      showToast('AI settings saved', 'Your AI switches are saved.', undefined, 'success');
    } catch (err: any) {
      showToast('Save failed', toUserMessage(err, 'Could not save. Try again.'), undefined, 'error');
    } finally {
      setSavingAi(false);
    }
  };

  return (
                <div className="bg-app-card border border-app-border rounded-3xl p-5 flex flex-col gap-4 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-app-border/40 pb-2.5">
                    <MessageSquareText size={16} className="text-amber-500 shrink-0" />
                    <h3 className="text-xs font-bold text-app-text font-display truncate">AI</h3>
                  </div>
                  <p className="text-[11px] text-app-text-muted leading-relaxed">
                    The AI is set up and kept running for you. Choose where your business uses it.
                  </p>

                  <Switch
                    checked={aiConfig.enabled}
                    onChange={(v) => setAiConfig({ ...aiConfig, enabled: v })}
                    label="Use AI in this business"
                    description="Off stops every use below."
                  />

                  <div className={`flex flex-col divide-y divide-app-border/50 rounded-2xl border border-app-border px-3 ${aiConfig.enabled ? '' : 'opacity-50 pointer-events-none'}`}>
                    {([
                      ['assistant', 'Assistant in the app', 'Staff ask questions and prepare tasks in chat.'],
                      ['insights', 'Insights on Home and screens', 'Short advice on sales, money and stock.'],
                      ['website', 'Shop assistant on your website', 'Answers customers about products and prices.'],
                      ['messages', 'Writing messages and replies', 'Drafts customer messages and feedback replies.'],
                    ] as const).map(([key, label, description]) => (
                      <div key={key} className="py-3">
                        <Switch
                          checked={aiConfig.uses?.[key] !== false}
                          onChange={(v) => setAiConfig({ ...aiConfig, uses: { ...aiConfig.uses, [key]: v } })}
                          label={label}
                          description={description}
                        />
                      </div>
                    ))}
                  </div>

                  <AiUsagePanel businessId={activeBusinessId} />

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-app-text-muted block">Assistant instructions</label>
                    <span className="text-[11px] text-app-text-muted leading-tight">Facts and tone for your business, e.g. opening hours.</span>
                    <textarea
                      rows={2}
                      maxLength={4000}
                      value={aiConfig.system_prompt || ''}
                      onChange={(e) => setAiConfig({ ...aiConfig, system_prompt: e.target.value })}
                      placeholder="e.g. Answer briefly and in simple English. Our shop opens at 7 am."
                      className="w-full bg-app-bg text-app-text px-3 py-2 rounded-xl border border-app-border focus:border-amber-500 focus:outline-none text-[11px] font-sans leading-relaxed"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveAiConfig}
                      disabled={savingAi}
                      className="py-2 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer text-xs font-bold disabled:opacity-50"
                    >
                      {savingAi ? <Loader size="inline" px={14} className="shrink-0" /> : <Save size={14} className="shrink-0" />}
                      {savingAi ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
  );
}
