// Website > Content: the site-wide style choices for the home banner and the advert cards
// (website/src/siteLook.ts). Each card is controlled by its editor, so the previews below follow
// the choices before they are saved. Saved into the draft with the rest of the look.
import React, { useId } from 'react';
import { Save } from 'lucide-react';
import { Segmented } from '../shared/Choice';
import { Field } from '../shared/Input';
import { LOOK_OPTIONS, type BannerLook, type CardLook, type SiteLook } from '../../../website/src/siteLook';

const primaryClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-brand-600 disabled:opacity-50';
const cardClass = 'rounded-xl border border-app-border bg-app-card p-4';

/** The look with the banner part changed. */
export const withBanner = (look: SiteLook, patch: Partial<BannerLook>): SiteLook => ({ ...look, banner: { ...look.banner, ...patch } });
/** The look with the advert card part changed. */
export const withCards = (look: SiteLook, patch: Partial<CardLook>): SiteLook => ({ ...look, cards: { ...look.cards, ...patch } });

/** One style choice: a label above, a row of options (each with a small drawing when `draw` is given). */
export function LookChoice<T extends string>({ label, value, options, onChange, draw, hint }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  draw?: (v: T) => React.ReactNode;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint} group>
      <Segmented<T>
        size="sm"
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={options.map((o) => ({ id: o.value, label: o.label, icon: draw?.(o.value) }))}
      />
    </Field>
  );
}

const box = 'inline-block size-3.5 border-2 border-current';
const arrowDraw = (v: BannerLook['arrows']) => {
  if (v === 'none') return <span className="text-[10px] leading-none">–</span>;
  const shape = v === 'round' ? 'rounded-full' : v === 'square' ? 'rounded-[3px]' : v === 'pill' ? 'rounded-full w-5' : 'rounded-[3px] w-2 h-5';
  return <span className={`${box} ${shape}`} />;
};
const markerDraw = (v: BannerLook['markers']) =>
  v === 'dots' ? <span className="text-[10px] leading-none tracking-tighter">●●●</span>
  : v === 'lines' ? <span className="text-[10px] leading-none">▬▬</span>
  : v === 'numbers' ? <span className="text-[10px] leading-none">1/3</span>
  : <span className="text-[10px] leading-none">–</span>;
const heightDraw = (v: CardLook['height']) => (
  <span className={`${box} w-4 rounded-[2px] ${v === 'short' ? 'h-2.5' : v === 'tall' ? 'h-5' : 'h-3.5'}`} />
);

/** The style card at the top of the Home banner editor. */
export function BannerStyleCard({ value, onChange, dirty, saving, onSave }: {
  value: BannerLook;
  onChange: (next: BannerLook) => void;
  /** Without these the card has no button of its own: the editor's Save to draft saves it. */
  dirty?: boolean;
  saving?: boolean;
  onSave?: () => void;
}) {
  const id = useId();
  const o = LOOK_OPTIONS.banner;
  const set = (patch: Partial<BannerLook>) => onChange({ ...value, ...patch });
  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby={id}>
      <div>
        <h3 id={id} className="font-bold text-app-text">Banner style</h3>
        <p className="text-sm text-app-text-muted">The banner look for your whole site.</p>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <LookChoice label="Arrows" value={value.arrows} options={o.arrows} onChange={(arrows) => set({ arrows })} draw={arrowDraw} hint="Swiping always works on phones." />
        <LookChoice label="Slide markers" value={value.markers} options={o.markers} onChange={(markers) => set({ markers })} draw={markerDraw} />
        <LookChoice label="Marker place" value={value.markerPlace} options={o.markerPlace} onChange={(markerPlace) => set({ markerPlace })} />
        <LookChoice label="Corners" value={value.corners} options={o.corners} onChange={(corners) => set({ corners })} />
        <LookChoice label="Slide change" value={value.motion} options={o.motion} onChange={(motion) => set({ motion })} hint="None also stops it moving by itself." />
        <LookChoice label="Jump button" value={value.jump} options={o.jump} onChange={(jump) => set({ jump })} />
        <LookChoice label="Width" value={value.width} options={o.width} onChange={(width) => set({ width })} />
      </div>
      {onSave && (
        <div className="flex justify-end"><button type="button" className={primaryClass} disabled={!dirty || saving} onClick={onSave}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save style to draft'}
        </button></div>
      )}
    </section>
  );
}

/** The style card at the top of the Adverts editor. */
export function CardStyleCard({ value, onChange, dirty, saving, onSave }: {
  value: CardLook;
  onChange: (next: CardLook) => void;
  /** Without these the card has no button of its own: the editor's Save to draft saves it. */
  dirty?: boolean;
  saving?: boolean;
  onSave?: () => void;
}) {
  const id = useId();
  const o = LOOK_OPTIONS.cards;
  const set = (patch: Partial<CardLook>) => onChange({ ...value, ...patch });
  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby={id}>
      <div>
        <h3 id={id} className="font-bold text-app-text">Card style</h3>
        <p className="text-sm text-app-text-muted">Same for every card, so rows line up.</p>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <LookChoice label="Card height" value={value.height} options={o.height} onChange={(height) => set({ height })} draw={heightDraw} />
        <LookChoice label="Corners" value={value.corners} options={o.corners} onChange={(corners) => set({ corners })} />
        <LookChoice label="Button" value={value.button} options={o.button} onChange={(button) => set({ button })} />
      </div>
      {onSave && (
        <div className="flex justify-end"><button type="button" className={primaryClass} disabled={!dirty || saving} onClick={onSave}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save style to draft'}
        </button></div>
      )}
    </section>
  );
}
