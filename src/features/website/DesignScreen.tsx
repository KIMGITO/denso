// Website > Design: the look. A design approach (preset) sets fonts, shapes, spacing and picture
// treatment together; each can then be changed on its own. "Automatic" means: from the design.
// Fonts come only from the website's allow-list (engine/brand.ts FONTS = fn_website_fonts()).
import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { Segmented } from '../../components/shared/Choice';
import Checkbox from '../../components/shared/Checkbox';
import SearchableDropdown from '../../components/SearchableDropdown';
import { FONTS, fontStack, INDUSTRIES, INDUSTRY_FITS, PERSONALITIES, PresetId } from '../../../website/src/engine/brand';
import { PRESETS, type Preset } from '../../../website/src/engine/presets';
import { mix, readableOn } from '../../../website/src/engine/color';
import { presetFor } from '../../../website/src/engine/tokens';
import { toPublicBrand, type BrandRecord } from '../../services/websiteBrand';
import { useBusinessStore } from '../../stores/businessStore';
import { BrandPreview, cardClass, labelClass, ScreenHeading, useLocalPart, useSaveToDraft, SaveActions } from './ui';
import type { WebsiteDocument } from '../../services/websiteDraft';
import { useWebsiteDraft } from './useWebsiteDraft';
import { PreviewSwitcher } from '../../components/shared/PreviewSwitcher';

const AUTO = 'auto';

/** Every design's two fonts in one stylesheet, so each card is drawn in its own type (not a fallback). */
const CARD_FONTS_HREF = (() => {
  const families = new Map<string, Set<number>>();
  for (const p of Object.values(PRESETS)) {
    for (const [font, weights] of [[p.headingFont, [p.headingWeight]], [p.bodyFont, [400, 600]]] as const) {
      const set = families.get(font) ?? new Set<number>();
      weights.filter((w) => FONTS[font].weights.includes(w)).forEach((w) => set.add(w));
      if (set.size === 0) set.add(FONTS[font].weights[0]);
      families.set(font, set);
    }
  }
  const query = [...families].map(([f, w]) => `family=${f.replace(/ /g, '+')}:wght@${[...w].sort((a, b) => a - b).join(';')}`).join('&');
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
})();

function useCardFonts() {
  useEffect(() => {
    const id = 'website-design-card-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = CARD_FONTS_HREF;
    document.head.appendChild(link);
  }, []);
}

const CARD_RADIUS: Record<Preset['corners'], string> = { original: '8px', square: '2px', soft: '6px', round: '12px' };

/** One design drawn as it will look: its page colour, heading font, button shape and colours. */
function DesignSample({ preset }: { preset: Preset }) {
  const radius = preset.buttons === 'pill' ? '999px' : CARD_RADIUS[preset.corners];
  const outline = preset.buttons === 'outline';
  const on = readableOn(preset.primary, preset.ink, '#ffffff');
  return (
    <span className="block w-full overflow-hidden rounded-lg border" style={{ background: preset.page, borderColor: mix(preset.page, preset.ink, 0.12), color: preset.ink, fontFamily: fontStack(preset.bodyFont) }} aria-hidden>
      <span className="block px-3 pt-3">
        <span className="block text-lg leading-tight" style={{ fontFamily: fontStack(preset.headingFont), fontWeight: preset.headingWeight, letterSpacing: preset.headingTracking }}>
          Fresh arrivals
        </span>
        <span className="mt-0.5 block text-[11px]" style={{ color: preset.muted }}>{preset.headingFont} and {preset.bodyFont}</span>
      </span>
      <span className="flex items-center gap-2 px-3 pb-3 pt-2">
        <span
          className="inline-block px-3 py-1 text-[11px] font-semibold"
          style={{ background: outline ? 'transparent' : preset.primary, color: outline ? preset.primary : on, border: `1.5px solid ${preset.primary}`, borderRadius: radius }}
        >
          Add to cart
        </span>
        <span className="ml-auto flex gap-1">
          {[preset.page, preset.ink, preset.primary].map((c) => <span key={c} className="size-3.5 rounded-full border" style={{ background: c, borderColor: mix(preset.page, preset.ink, 0.25) }} />)}
        </span>
      </span>
    </span>
  );
}

/** A row of choices where "Automatic" stands for "from the design" (saved as empty). */
function Choice<K extends keyof BrandRecord>({ label, field, options, brand, onChange, current }: {
  label: string;
  field: K;
  options: { id: string; label: string }[];
  brand: BrandRecord;
  onChange: (field: K, value: BrandRecord[K]) => void;
  current: string;
}) {
  const value = brand[field] == null ? AUTO : String(brand[field]);
  return (
    <div className={labelClass}>
      {label}
      <Segmented
        className="mt-1"
        size="sm"
        ariaLabel={label}
        options={[{ id: AUTO, label: `Automatic (${current})` }, ...options]}
        value={value}
        onChange={(v) => onChange(field, (v === AUTO ? null : field === 'heading_weight' ? Number(v) : v) as BrandRecord[K])}
      />
    </div>
  );
}

export default function DesignScreen() {
  const name = useBusinessStore((s) => s.businesses.find((b) => b.id === s.activeBusinessId)?.name ?? 'Your shop');
  const part = useLocalPart('brand');
  const doc = useWebsiteDraft((s) => s.draft!.document);
  const busy = useWebsiteDraft((s) => s.busy);
  const save = useSaveToDraft();
  useCardFonts();
  // What picking a design also changes. Each stays a draft until Save to draft, and Undo changes brings it back.
  const [alsoLook, setAlsoLook] = useState(true);
  const [alsoHome, setAlsoHome] = useState(true);
  const [alsoColours, setAlsoColours] = useState(false);
  const [alsoReset, setAlsoReset] = useState(true);
  const [pending, setPending] = useState<{ look: boolean; home: boolean } | null>(null);
  const b = part.value;
  const set = <K extends keyof BrandRecord>(key: K, value: BrandRecord[K]) => part.setValue({ ...b, [key]: value });
  const preview = useMemo(() => ({ ...doc, brand: b }), [doc, b]);
  // What "Automatic" resolves to, from the chosen design with no single overrides.
  const base = PRESETS[presetFor(toPublicBrand({ ...b }))];
  const suggested = PERSONALITIES.find((p) => p.id === INDUSTRIES.find((i) => i.id === b.industry)?.personality);
  const fontItems = (current: string, forText = false) => [
    { id: AUTO, label: `Automatic (${current})` },
    ...Object.entries(FONTS)
      .filter(([, info]) => !(forText && info.headingOnly))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([font, info]) => ({ id: font, label: font, sublabel: info.headingOnly ? 'Display, for headings' : info.kind === 'serif' ? 'Serif' : 'Sans serif' })),
  ];
  const fits = INDUSTRY_FITS[(b.industry as keyof typeof INDUSTRY_FITS) in INDUSTRY_FITS ? (b.industry as keyof typeof INDUSTRY_FITS) : 'general_retail'];
  const rank = (id: string) => { const i = fits.indexOf(id as (typeof fits)[number]); return i < 0 ? 99 : i; };
  const presets: { id: string; label: string; hint: string; fit: boolean }[] = [
    { id: AUTO, label: 'Suggested', hint: `From your personality or industry: ${PRESETS[presetFor(toPublicBrand({ ...b, design_preset: null }))].label}`, fit: false },
    { id: 'original', label: 'Original', hint: 'The website\'s first look, before brand designs', fit: false },
    ...[...PERSONALITIES].sort((x, y) => rank(x.id) - rank(y.id)).map((p) => ({ id: p.id, label: p.label, hint: p.hint, fit: rank(p.id) < 99 })),
  ];

  /** Picking a design sets the whole site; single choices below can still be changed afterwards. */
  const choose = (id: string) => {
    const next: BrandRecord = { ...b, design_preset: id === AUTO ? null : id };
    if (alsoReset) Object.assign(next, { heading_font: null, body_font: null, heading_weight: null, corner_style: null, button_style: null, density: null, image_style: null, image_ratio: null });
    if (alsoColours && id !== AUTO) {
      const target = PRESETS[id as PresetId];
      Object.assign(next, { primary_color: target.primary, secondary_color: null, accent_color: null, background_color: null });
    }
    part.setValue(next);
    setPending({ look: alsoLook, home: alsoHome });
  };

  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const parts: Partial<Pick<WebsiteDocument, 'look' | 'home'>> = {};
      if (pending?.look) parts.look = null;
      if (pending?.home) parts.home = null;
      const ok = await save({ brand: b, ...parts } as Pick<WebsiteDocument, 'brand' | 'look' | 'home'>, 'Design');
      if (ok) setPending(null);
    }} className="space-y-4">
      <ScreenHeading
        title="Design"
      >
        Pick a design and the whole website follows it: fonts, buttons, header, footer and home page. Then change single details if you want. Colour sets are on the Brand screen.
      </ScreenHeading>
      {(part.dirty || pending) && <SaveActions auto onUndo={() => { part.reset(); setPending(null); }} disabled={busy !== null} />}

      <PreviewSwitcher
        id="website-design"
        breakpoint={1280}
        sideClassName="xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start"
        editor={(
        <div className="space-y-4">
          <section className={`${cardClass} space-y-3`}>
            <h3 className="font-bold text-app-text">Design approach</h3>
            {suggested && <p className="text-sm text-app-text-muted">For your industry we suggest {suggested.label}: {suggested.hint.toLowerCase()}.</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              <Checkbox checked={alsoReset} onChange={setAlsoReset} label="Start from the design's fonts, shapes and pictures" description="Clears the single changes below." />
              <Checkbox checked={alsoLook} onChange={setAlsoLook} label="Set header, footer and banner too" description="Replaces your footer links and banner style." />
              <Checkbox checked={alsoHome} onChange={setAlsoHome} label="Arrange the home page for it" description="Replaces your home page section order." />
              <Checkbox checked={alsoColours} onChange={setAlsoColours} label="Use the design's colours" description="Replaces your four brand colours." />
            </div>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {presets.map((p) => {
                const on = (b.design_preset ?? AUTO) === p.id;
                const sample = p.id === AUTO ? PRESETS[presetFor(toPublicBrand({ ...b, design_preset: null }))] : PRESETS[p.id as PresetId];
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => choose(p.id)}
                      className={`flex h-full w-full flex-col items-start gap-2 rounded-xl border p-3 text-left transition ${on ? 'border-brand-500 bg-brand-500/10' : 'border-app-border hover:bg-app-bg'}`}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-app-text">{p.label}</span>
                        <span className="flex items-center gap-1.5">
                          {p.fit && <span className="rounded-full bg-brand-500/15 px-1.5 py-0.5 text-[11px] font-medium text-brand-500">Fits your shop</span>}
                          {on && <Check size={16} className="text-brand-500" />}
                        </span>
                      </span>
                      <DesignSample preset={sample} />
                      <span className="text-xs text-app-text-muted">{p.hint}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={`${cardClass} space-y-3`}>
            <h3 className="font-bold text-app-text">Type</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={labelClass}>
                Headings
                <SearchableDropdown className="mt-1" placeholder="Font" selectedValue={b.heading_font ?? AUTO} onChange={(v) => set('heading_font', v === AUTO ? null : v)} items={fontItems(base.headingFont)} />
              </label>
              <label className={labelClass}>
                Text
                <SearchableDropdown className="mt-1" placeholder="Font" selectedValue={b.body_font ?? AUTO} onChange={(v) => set('body_font', v === AUTO ? null : v)} items={fontItems(base.bodyFont, true)} />
              </label>
            </div>
            <Choice label="Heading weight" field="heading_weight" brand={b} onChange={set} current={String(base.headingWeight)}
              options={[{ id: '400', label: 'Light' }, { id: '600', label: 'Medium' }, { id: '700', label: 'Bold' }, { id: '800', label: 'Heavy' }]} />
          </section>

          <section className={`${cardClass} space-y-3`}>
            <h3 className="font-bold text-app-text">Shapes and spacing</h3>
            <Choice label="Corners" field="corner_style" brand={b} onChange={set} current={base.corners === 'original' ? 'Original' : base.corners}
              options={[{ id: 'square', label: 'Square' }, { id: 'soft', label: 'Soft' }, { id: 'round', label: 'Round' }]} />
            <Choice label="Buttons" field="button_style" brand={b} onChange={set} current={base.buttons}
              options={[{ id: 'solid', label: 'Solid' }, { id: 'outline', label: 'Outline' }, { id: 'pill', label: 'Pill' }]} />
            <Choice label="Spacing" field="density" brand={b} onChange={set} current={base.density}
              options={[{ id: 'compact', label: 'Compact' }, { id: 'comfortable', label: 'Comfortable' }, { id: 'airy', label: 'Airy' }]} />
          </section>

          <section className={`${cardClass} space-y-3`}>
            <h3 className="font-bold text-app-text">Pictures</h3>
            <Choice label="Product pictures" field="image_style" brand={b} onChange={set} current="for your industry"
              options={[{ id: 'cutout', label: 'Whole product' }, { id: 'photo', label: 'Fill the frame' }]} />
            <Choice label="Picture shape" field="image_ratio" brand={b} onChange={set} current="for your industry"
              options={[{ id: 'square', label: 'Square' }, { id: 'portrait', label: 'Tall' }, { id: 'landscape', label: 'Wide' }]} />
          </section>
        </div>
        )}
        preview={(
        <aside className="space-y-2 xl:sticky xl:top-4">
          <h3 className="text-sm font-bold text-app-text">Preview</h3>
          <BrandPreview doc={preview} name={name} />
        </aside>
        )}
      />
    </form>
  );
}
