// src/features/console/ConsolePricingMaths.tsx
// Pricing maths (docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md):
// each add-on is a percentage of the plan that already includes it, and the screen shows, for
// each step up between plans, that one add-on is cheaper than upgrading while buying all of them
// is not. The database checks the same thing again on save (platform_set_addon_pct, fn_pricing_check).
//
// Laid out to be read top to bottom on a phone: the verdict, the prices (one Save), then the
// check for each step up. Pairs that skip a plan are hidden unless they fail.

import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, XCircle } from 'lucide-react';
import type { PlanModule, PlanRow } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import { addonPrice, checkUpgrade, isBreach, type PairCheck, type PricingModule, type PricingPlan } from '../../utils/addonPricing';
import { Field, NumberInput, TextInput } from '../../components/shared/Input';
import { ConfirmButton, Note, card, num, useCall } from './common';

const DEFAULT_MARGIN_PCT = 10;
const PERCENT = 100;
const MAX_PCT = 100;

/** The line under an add-on's name: what its percentage works out to. */
function priceLine(pct: number | null, base: string | undefined, monthly: number | null): string {
  if (!base) return 'No plan includes it';
  if (monthly === null) return 'Not sold on its own';
  return `${pct}% of ${base} = ${formatMoney(monthly)} a month`;
}

/** The verdict at the top of the screen. */
function Verdict({ pairs, failing }: { pairs: number; failing: number }) {
  if (pairs === 0) return <Note tone="info">Only one paid plan has a price, so there is nothing to compare yet.</Note>;
  if (failing === 0) return <Note tone="success">Prices are fair: one add-on is always cheaper than upgrading, and buying them all costs more.</Note>;
  return (
    <Note tone="danger">
      {failing} plan {failing === 1 ? 'pair breaks' : 'pairs break'} the rule. Change a percentage below until every step says Fair.
    </Note>
  );
}

function Line({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-start gap-2">
      <Icon size={15} className={`mt-0.5 shrink-0 ${ok ? 'text-emerald-600' : 'text-red-600'}`} aria-hidden />
      <span>{children}</span>
    </li>
  );
}

/** One step up, in plain words: what upgrading costs, what add-ons cost instead, and the verdict. */
function StepCard({ row, names }: { row: PairCheck; names: Record<string, string> }) {
  const from = names[row.from] ?? row.from;
  const to = names[row.to] ?? row.to;
  const ok = row.singleOk && row.lotOk;
  const count = row.extras.length;
  const cheapest = row.extras.reduce((min, e) => Math.min(min, e.monthly), Infinity);
  let verdict = `${to} adds nothing that is sold on its own.`;
  if (count > 0 && row.breakEven === null) verdict = `Even all ${count} add-ons cost less than upgrading. Upgrading never pays.`;
  else if (count > 0) verdict = `Upgrading is the better deal once a company would buy ${row.breakEven} ${row.breakEven === 1 ? 'add-on' : 'add-ons'}.`;
  return (
    <div className={`rounded-xl p-3 ring-1 text-sm space-y-2 ${ok ? 'ring-app-border bg-app-bg' : 'ring-red-500/50 bg-red-500/5'}`}>
      <div className="flex items-center gap-2">
        <span className="font-semibold">{from} to {to}</span>
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${ok ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-red-500/15 text-red-700 dark:text-red-400'}`}>
          {ok ? 'Fair' : 'Fix'}
        </span>
      </div>
      <p className="text-xs text-app-text-muted">
        Upgrading costs <span className="font-semibold text-app-text tabular-nums">{formatMoney(row.gap)}</span> more a month.
      </p>
      {count > 0 && (
        <ul className="text-xs space-y-1">
          <Line ok={row.singleOk}>
            One add-on instead: {formatMoney(cheapest)}{row.maxExtra !== cheapest ? ` to ${formatMoney(row.maxExtra)}` : ''} a month.
            {row.singleOk ? ' Cheaper, good.' : ' Too dear: one add-on should cost less than upgrading.'}
          </Line>
          <Line ok={row.lotOk}>
            All {count} instead: {formatMoney(row.extrasTotal)} a month.
            {row.lotOk ? ' Dearer than upgrading, good.' : ' Too cheap: buying them all should cost more than upgrading.'}
          </Line>
        </ul>
      )}
      <p className="text-xs font-semibold">{verdict}</p>
    </div>
  );
}

export default function ConsolePricingMaths({ plans, modules, reload }: { plans: PlanRow[]; modules: PlanModule[]; reload: () => void }) {
  const { call, busy } = useCall();
  const [edit, setEdit] = useState<Record<string, number | null>>({});
  const [marginPct, setMarginPct] = useState<number | null>(DEFAULT_MARGIN_PCT);
  const [reason, setReason] = useState('');
  const [showAll, setShowAll] = useState(false);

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
  const failing = rows.filter((r) => !r.singleOk || !r.lotOk).length;

  // A "step" is one plan to the next one up. Pairs that skip a plan only show when they fail.
  const rank = (code: string) => pricingPlans.findIndex((p) => p.code === code);
  const isStep = (r: PairCheck) => rank(r.to) === rank(r.from) + 1;
  const shownRows = showAll ? rows : rows.filter((r) => isStep(r) || !r.singleOk || !r.lotOk);
  const hiddenCount = rows.length - rows.filter((r) => isStep(r) || !r.singleOk || !r.lotOk).length;

  const priceFor = (m: PlanModule) => {
    const base = pricingPlans.find((p) => p.code === m.included_from);
    const v = pctOf(m);
    if (!base || v === null || !validPct(v)) return null;
    return addonPrice(base, v);
  };

  const changed = modules.filter((m) => m.key in edit && edit[m.key] !== (m.addon_pct ?? null));
  const anyInvalid = changed.some((m) => pctOf(m) === null || !validPct(pctOf(m)));

  const saveAll = async () => {
    const saved = await changed.reduce<Promise<string[]>>(async (soFar, m, i) => {
      const done = await soFar;
      const last = i === changed.length - 1;
      const ok = await call(
        'platform_set_addon_pct',
        { p_module: m.key, p_pct: pctOf(m), p_override_reason: breach ? reason : null },
        last ? 'Add-on prices saved.' : undefined,
      );
      return ok ? [...done, m.key] : done;
    }, Promise.resolve([]));
    setEdit((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !saved.includes(k))));
    if (saved.length) reload();
  };

  return (
    <div className="space-y-4">
      <Verdict pairs={rows.length} failing={failing} />

      <section className={`${card} space-y-1`}>
        <h4 className="font-semibold text-sm">Add-on prices</h4>
        <p className="text-xs text-app-text-muted pb-1">Each add-on costs a share of the first plan that includes it. Change a plan price and its add-ons follow.</p>
        <ul className="divide-y divide-app-border/60">
          {modules.map((m) => {
            const v = pctOf(m);
            const price = priceFor(m);
            const base = names[m.included_from ?? ''];
            return (
              <li key={m.key} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{m.name}</p>
                  <p className="text-[11px] text-app-text-muted tabular-nums">
                    {priceLine(v, base, price ? price.monthly : null)}
                  </p>
                </div>
                <div className="w-24 shrink-0">
                  <NumberInput
                    suffix="%"
                    value={v}
                    min={0}
                    max={MAX_PCT}
                    aria-label={`${m.name} percentage`}
                    onChange={(n) => setEdit((e) => ({ ...e, [m.key]: n }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {changed.length > 0 && (
          <div className="space-y-3 border-t border-app-border pt-3">
            {breach && (
              <Field label="Reason to save although a pair fails (kept in the log)">
                <TextInput value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
            <div className="flex gap-2">
              <button type="button" className="rounded-xl px-4 py-2.5 text-sm font-semibold ring-1 ring-app-border cursor-pointer" onClick={() => setEdit({})}>
                Undo
              </button>
              <ConfirmButton
                tone="save"
                className="flex-1"
                label={`Save ${changed.length} ${changed.length === 1 ? 'price' : 'prices'}`}
                disabled={busy || anyInvalid || (breach && !reason.trim())}
                question={`Save ${changed.length} add-on ${changed.length === 1 ? 'price' : 'prices'}?`}
                details="New add-on prices show on the plans page at once. Companies already paying keep their agreed price."
                onConfirm={saveAll}
              />
            </div>
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <section className={`${card} space-y-3`}>
          <div>
            <h4 className="font-semibold text-sm">Does upgrading pay off?</h4>
            <p className="text-xs text-app-text-muted">For each step up: one add-on should cost less than upgrading, and all of them should cost more.</p>
          </div>
          <div className="grid gap-2 lg:grid-cols-2">
            {shownRows.map((row) => <StepCard key={`${row.from}-${row.to}`} row={row} names={names} />)}
          </div>
          {(hiddenCount > 0 || showAll) && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 cursor-pointer">
              <ChevronDown size={14} className={showAll ? 'rotate-180' : ''} aria-hidden />
              {showAll ? 'Show only each step up' : `Show pairs that skip a plan (${hiddenCount})`}
            </button>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-app-text-muted">Safety margin: {margin}%</summary>
            <div className="mt-2 space-y-2">
              <p className="text-app-text-muted">Buying every add-on must cost at least this much more than the higher plan, so upgrading is clearly the better deal.</p>
              <div className="w-28">
                <NumberInput suffix="%" value={marginPct} min={0} max={MAX_PCT} onChange={setMarginPct} aria-label="Safety margin" />
              </div>
            </div>
          </details>
          <p className="text-[11px] text-app-text-muted">The database checks these again when you save.</p>
        </section>
      )}
    </div>
  );
}
