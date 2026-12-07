// src/features/console/ConsolePricingMaths.tsx
// Pricing maths (docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md):
// each add-on is a percentage of the plan that already includes it, and the screen proves, for
// every pair of plans, that one add-on is cheaper than upgrading while buying all of them is not.
// The database checks the same thing again on save (platform_set_addon_pct, fn_pricing_check).

import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { PlanModule, PlanRow } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import { addonPrice, checkUpgrade, isBreach, type PairCheck, type PricingModule, type PricingPlan } from '../../utils/addonPricing';
import { Field, NumberInput, TextInput } from '../../components/shared/Input';
import { ConfirmButton, Note, card, num, useCall } from './common';

const DEFAULT_MARGIN_PCT = 10;
const PERCENT = 100;
const MAX_PCT = 100;

function Mark({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className={`flex items-start gap-1.5 ${ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function breakEvenText(row: PairCheck, toName: string): string {
  if (row.extras.length === 0) return `${toName} adds nothing that can be bought on its own.`;
  if (row.breakEven === null) return `Even all ${row.extras.length} add-ons cost less than upgrading.`;
  return `Upgrading to ${toName} is cheaper after ${row.breakEven} add-on${row.breakEven === 1 ? '' : 's'}.`;
}

function PairCard({ row, names, margin }: { row: PairCheck; names: Record<string, string>; margin: number }) {
  const from = names[row.from] ?? row.from;
  const to = names[row.to] ?? row.to;
  const bad = !row.singleOk || !row.lotOk;
  return (
    <div className={`rounded-xl p-3 ring-1 space-y-1.5 ${bad ? 'ring-red-500/40 bg-red-500/5' : 'ring-app-border bg-app-bg'}`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-sm font-semibold">{from} to {to}</span>
        <span className="ml-auto text-xs text-app-text-muted tabular-nums">Upgrade costs {formatMoney(row.gap)} more a month</span>
      </div>
      <p className="text-xs">{breakEvenText(row, to)}</p>
      <ul className="text-xs space-y-1">
        <Mark ok={row.singleOk}>One add-on is cheaper than upgrading (dearest is {formatMoney(row.maxExtra)}).</Mark>
        <Mark ok={row.lotOk}>
          All {row.extras.length} add-ons cost {formatMoney(row.extrasTotal)} a month, so {from} with all of them is at least {margin}% dearer than {to}.
        </Mark>
      </ul>
    </div>
  );
}

export default function ConsolePricingMaths({ plans, modules, reload }: { plans: PlanRow[]; modules: PlanModule[]; reload: () => void }) {
  const { call, busy } = useCall();
  const [edit, setEdit] = useState<Record<string, number | null>>({});
  const [marginPct, setMarginPct] = useState<number | null>(DEFAULT_MARGIN_PCT);
  const [reason, setReason] = useState('');

  const paid = useMemo(
    () => plans.filter((p) => p.kind === 'subscription' && p.monthly_price != null).sort((a, b) => num(a.monthly_price) - num(b.monthly_price)),
    [plans],
  );
  const pricingPlans: PricingPlan[] = useMemo(
    () => paid.map((p) => ({ code: p.code, monthly: num(p.monthly_price), annual: num(p.annual_price), modules: p.modules })),
    [paid],
  );
  const names = useMemo(() => Object.fromEntries(plans.map((p) => [p.code, p.name])), [plans]);
  const pctOf = (m: PlanModule): number | null => (m.key in edit ? edit[m.key] : m.addon_pct ?? null);
  const validPct = (v: number | null) => v === null || (v >= 0 && v <= MAX_PCT);

  const pricingModules: PricingModule[] = modules.map((m) => {
    const v = pctOf(m);
    return { key: m.key, pct: validPct(v) ? v : null, basePlan: m.included_from ?? '' };
  });
  const margin = num(marginPct);
  const rows = checkUpgrade(pricingPlans, pricingModules, margin / PERCENT);
  const breach = isBreach(rows);

  const priceFor = (m: PlanModule) => {
    const base = pricingPlans.find((p) => p.code === m.included_from);
    const v = pctOf(m);
    if (!base || v === null || !validPct(v)) return null;
    return addonPrice(base, v);
  };

  const save = async (m: PlanModule) => {
    const done = await call(
      'platform_set_addon_pct',
      { p_module: m.key, p_pct: pctOf(m), p_override_reason: breach ? reason : null },
      `${m.name} price saved.`,
    );
    if (done) {
      setEdit((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== m.key)));
      reload();
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${card} space-y-3`}>
        <span className="font-semibold text-sm">Add-on prices by percentage</span>
        <p className="text-xs text-app-text-muted">
          Each add-on costs a share of the plan that already includes it. Change a plan price and its add-ons follow.
        </p>
        {modules.map((m) => {
          const v = pctOf(m);
          const price = priceFor(m);
          const changed = m.key in edit && edit[m.key] !== (m.addon_pct ?? null);
          return (
            <div key={m.key} className="flex flex-wrap items-end gap-3 border-t border-app-border pt-3">
              <div className="w-full sm:w-48 text-sm">
                <div className="font-medium">{m.name}</div>
                <div className="text-[11px] text-app-text-muted">Share of {names[m.included_from ?? ''] ?? 'no plan'}</div>
              </div>
              <Field label="Percentage" className="w-28" error={validPct(v) ? undefined : '0 to 100'}>
                <NumberInput suffix="%" value={v} min={0} max={MAX_PCT} onChange={(n) => setEdit((e) => ({ ...e, [m.key]: n }))} />
              </Field>
              <div className="text-xs tabular-nums">
                <div>{price ? `${formatMoney(price.monthly)} a month` : 'Not sold on its own'}</div>
                <div className="text-app-text-muted">{price ? `${formatMoney(price.annual)} a year` : ''}</div>
              </div>
              <div className="ml-auto">
                <ConfirmButton
                  tone="save"
                  label="Save"
                  disabled={busy || !changed || v === null || !validPct(v) || (breach && !reason.trim())}
                  question={`Set ${m.name} to ${v ?? 0}%?`}
                  details={price ? `${formatMoney(price.monthly)} a month on every paid plan that does not include it.` : undefined}
                  onConfirm={() => save(m)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-end gap-3">
          <span className="font-semibold text-sm flex-1">Does upgrading pay off?</span>
          <Field label="Safety margin" className="w-28">
            <NumberInput suffix="%" value={marginPct} min={0} max={MAX_PCT} onChange={setMarginPct} />
          </Field>
        </div>
        {breach ? (
          <Note tone="danger">
            These prices break the upgrade rule: piling on add-ons would be as cheap as a higher plan, or one add-on costs more than upgrading.
            Change a percentage, or give a reason to save anyway.
          </Note>
        ) : (
          <Note tone="success">Every plan pair passes: one add-on is cheaper than upgrading, and all of them cost more.</Note>
        )}
        {breach && (
          <Field label="Reason to save anyway (kept in the log)">
            <TextInput value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
        {rows.length === 0 && <p className="text-xs text-app-text-muted">Only one paid plan has a price, so there is nothing to compare.</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {rows.map((row) => (
            <PairCard key={`${row.from}-${row.to}`} row={row} names={names} margin={margin} />
          ))}
        </div>
        <p className="text-[11px] text-app-text-muted">The database checks these again when you save.</p>
      </div>
    </div>
  );
}
