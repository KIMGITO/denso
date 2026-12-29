// src/components/products/ScanProductsSheet.tsx
// Scan to sell. The camera fills the screen with a clear box to hold the code in and shows what it
// found (QR code, bar code or handwriting) in a panel below; Add puts it on the list and the
// camera looks for the next one, Scan again looks once more, Done opens the checkout. Closing the
// camera shows the list and the code box. A USB or Bluetooth scanner types into the box.
import { useEffect, useRef, useState } from 'react';
import { Barcode, Camera, Check, Keyboard, Plus, QrCode, RotateCcw, ScanLine, X } from 'lucide-react';
import type { Product } from '../../types';
import type { Found } from '../../services/codeReader/found';
import { readCode, readNumber, showCode, type CodeHit } from '../../utils/productCode';
import { QTY_DECIMALS, formatMoney, roundMoney, roundQty } from '../../utils/money';
import { titleCase } from '../../utils/stringUtils';
import { Segmented } from '../shared/Choice';
import FormSheet, { primaryBtn, secondaryBtn } from '../shared/FormSheet';
import SheetLayer from '../shared/SheetLayer';
import { useOverlay } from '../../hooks/useOverlay';
import { NumberInput, TextInput } from '../shared/Input';
import CodeCamera, { type ScanShape } from './CodeCamera';
import { isSoldAtTill, sellLimit } from '../../utils/sellable';

/** The space used last on this device; the low strip until someone switches. */
const SHAPE_KEY = 'isms-scan-shape';
const lastShape = (): ScanShape => {
  try { return localStorage.getItem(SHAPE_KEY) === 'qr' ? 'qr' : 'line'; } catch { return 'line'; }
};

type Line = CodeHit<Product>;
interface Ask { text: string; options: Line[] }

const btn = 'flex-1 whitespace-nowrap';
const tooMany = (l: Line) => l.quantity > sellLimit(l.product);
const fine = (l: Line) => l.quantity > 0 && !tooMany(l);
const worth = (lines: Line[]) => roundMoney(lines.reduce((sum, l) => sum + roundMoney(l.product.price * l.quantity), 0));
const withQuantity = (id: string, quantity: number) => (now: Line[]) => now.map((l) => (l.product.id === id ? { ...l, quantity } : l));
const without = (id: string) => (now: Line[]) => now.filter((l) => l.product.id !== id);

/** The lines with these added; a product already there gets more of it. */
const plus = (now: Line[], more: Line[]): Line[] => more.reduce((list, hit) => (
  list.some((l) => l.product.id === hit.product.id)
    ? list.map((l) => (l.product.id === hit.product.id ? { ...l, quantity: roundQty(l.quantity + hit.quantity) } : l))
    : [...list, { product: hit.product, quantity: hit.quantity }]), now);

function LineRow({ line, onQuantity, onRemove }: { line: Line; onQuantity: (quantity: number) => void; onRemove: () => void }) {
  const { product, quantity } = line;
  const name = titleCase(product.name);
  return (
    <div className="flex items-center gap-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold truncate">{name}</p>
        <p className="text-xs text-app-text-muted truncate"><span className="font-mono">{showCode(product.sku)}</span>   {formatMoney(product.price)}</p>
        {tooMany(line) && <p className="text-xs font-semibold text-red-600">{product.stock > 0 ? `Only ${product.stock} in stock` : 'Out of stock'}</p>}
      </div>
      <NumberInput
        size="sm"
        className="w-28"
        min={0}
        decimals={QTY_DECIMALS}
        invalid={!fine(line)}
        aria-label={`Quantity of ${name}`}
        suffix={titleCase(product.unit).slice(0, 8)}
        value={quantity || ''}
        onChange={(v) => onQuantity(v ?? 0)}
      />
      <button type="button" aria-label={`Remove ${name}`} className="p-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer" onClick={onRemove}>
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

export default function ScanProductsSheet({ products, onDone, onClose }: {
  products: Product[];
  onDone: (lines: { product: Product; quantity: number }[]) => void;
  onClose: () => void;
}) {
  // A phone opens on the camera; a computer waits for its scanner, with the camera one tap away.
  const [camera, setCamera] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [shape, setShape] = useState(lastShape);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  /** Found, not added yet. Null while looking. */
  const [found, setFound] = useState<Line[] | null>(null);
  const [asks, setAsks] = useState<Ask[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [justAdded, setJustAdded] = useState(false);
  const skip = useRef(new Set<string>());
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!camera) box.current?.focus(); }, [camera]);
  // The phone's back button closes the camera first, then the sheet.
  useOverlay(camera, () => setCamera(false), 'screen');

  const lookAgain = (added: Line[]) => {
    skip.current = new Set(added.map((l) => l.product.id));
    setJustAdded(added.length > 0);
    setFound(null);
    setAsks([]);
    setNote('');
  };

  const show = ({ hits, questions }: Found<Product>) => {
    setNote('');
    setFound(hits.map(({ product, quantity }) => ({ product, quantity })));
    setAsks(questions);
  };

  const addFound = () => {
    if (!found?.length || !found.every(fine)) return;
    setLines((now) => plus(now, found));
    lookAgain(found);
    if (!camera) box.current?.focus();
  };

  const switchShape = (next: ScanShape) => {
    setShape(next);
    try { localStorage.setItem(SHAPE_KEY, next); } catch { /* the choice just isn't remembered */ }
  };

  const openCamera = () => {
    setCode('');
    setNote('');
    setCamera(true);
  };

  const choose = (ask: Ask, hit: Line) => {
    setFound((now) => plus(now ?? [], [hit]));
    setAsks((now) => now.filter((a) => a !== ask));
  };

  const canFinish = lines.length > 0 && lines.every(fine);

  /** The box: a scanner or a person typed a code and pressed Enter. */
  const enter = () => {
    const text = code.trim();
    if (!text) {
      if (found) addFound();
      else if (canFinish) onDone(lines);
      return;
    }
    const exact = readCode(text, products);
    const hits = exact.length ? exact : readNumber(text, products);
    if (hits.length === 1) {
      setCode('');
      setNote('');
      setLines((now) => plus(now, hits));
      setJustAdded(true);
    } else if (hits.length) {
      setCode('');
      setNote('');
      setFound((now) => now ?? []);
      setAsks((now) => [...now, { text: text.toUpperCase(), options: hits }]);
    } else {
      // Selected, so the next scan types over it.
      box.current?.select();
      setNote(`No product has the code ${text.toUpperCase()}.`);
    }
  };

  const nothingSure = found !== null && !found.length;

  const foundButtons = (
    <>
      <button type="button" className={`${secondaryBtn} ${btn}`} onClick={() => lookAgain([])}>
        <RotateCcw size={15} aria-hidden /> Scan again
      </button>
      <button type="button" className={`${primaryBtn} ${btn}`} disabled={!found?.length || !found.every(fine)} onClick={addFound}>
        <Plus size={16} aria-hidden /> {found && found.length > 1 ? `Add ${found.length}` : 'Add'}
      </button>
    </>
  );
  const doneButton = (
    <button type="button" className={`${primaryBtn} ${btn}`} disabled={!canFinish} onClick={() => onDone(lines)}>
      <Check size={16} aria-hidden /> Done{lines.length ? `   ${formatMoney(worth(lines))}` : ''}
    </button>
  );
  const foundSection = found && (
    <section aria-label="Found" className="rounded-2xl border-2 border-amber-500 px-3 py-1 divide-y divide-app-border/60">
      {found.map((l) => (
        <LineRow
          key={l.product.id}
          line={l}
          onQuantity={(q) => setFound((now) => now && withQuantity(l.product.id, q)(now))}
          onRemove={() => setFound((now) => now && without(l.product.id)(now))}
        />
      ))}
      {asks.map((ask, i) => (
        <div key={`${ask.text} ${i}`} className="py-2 space-y-2">
          <p className="text-xs font-semibold">
            {ask.options.length ? `Read ${ask.text}. Which product is it?` : `Read ${ask.text}. No product has it.`}
          </p>
          {ask.options.map((hit) => (
            <button key={hit.product.id} type="button" className={`${secondaryBtn} w-full`} onClick={() => choose(ask, hit)}>
              <span className="min-w-0 flex-1 text-left truncate">{titleCase(hit.product.name)}</span>
              <span className="shrink-0 font-mono text-xs">{showCode(hit.product.sku)}</span>
            </button>
          ))}
          {!ask.options.length && (
            <button type="button" className={`${secondaryBtn} whitespace-nowrap`} onClick={() => { setCamera(false); setCode(ask.text); setTimeout(() => box.current?.focus()); }}>Correct the code</button>
          )}
        </div>
      ))}
      {nothingSure && !asks.length && <p className="py-2 text-xs text-app-text-muted">Nothing left. Scan again.</p>}
    </section>
  );

  return (
    <FormSheet
      title="Scan products"
      subtitle="QR code, bar code or written code"
      onClose={onClose}
      footer={found ? foundButtons : doneButton}
    >
      {camera && (
        <SheetLayer top>
          <div role="dialog" aria-modal="true" aria-label="Scan with the camera" className="fixed inset-0 bg-black text-app-text">
            <CodeCamera products={products} shape={shape} paused={found !== null} added={justAdded} skip={skip} onFound={show} onProblem={setNote} />
            <div className="absolute inset-x-0 top-0 pt-[calc(0.75rem+var(--inset-top))] px-3 flex items-center gap-2">
              <button type="button" aria-label="Close the camera" onClick={() => setCamera(false)} className="shrink-0 p-2.5 rounded-full bg-black/60 text-white cursor-pointer">
                <X size={20} aria-hidden />
              </button>
              <div className="min-w-0 flex-1 rounded-xl bg-app-card/95 p-0.5">
                <Segmented<ScanShape>
                  ariaLabel="What to scan"
                  value={shape}
                  onChange={switchShape}
                  options={[
                    { id: 'line', label: 'Code or bar code', icon: <Barcode aria-hidden />, disabled: found !== null },
                    { id: 'qr', label: 'QR code', icon: <QrCode aria-hidden />, disabled: found !== null },
                  ]}
                />
              </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 max-h-[50dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-app-card px-4 pt-3 pb-[calc(0.75rem+var(--inset-bottom))] space-y-3">
              {foundSection}
              {note && <p role="alert" className="text-xs font-semibold text-red-600">{note}</p>}
              {!found && (
                <p className="text-xs text-app-text-muted">
                  {lines.length ? `Added ${lines.length} ${lines.length === 1 ? 'product' : 'products'}.` : 'Quantity goes after the code: TRFR53310 is 10.'}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {found ? foundButtons : (
                  <>
                    <button type="button" className={`${secondaryBtn} ${btn}`} onClick={() => setCamera(false)}>
                      <Keyboard size={15} aria-hidden /> Type a code
                    </button>
                    {doneButton}
                  </>
                )}
              </div>
            </div>
          </div>
        </SheetLayer>
      )}
      {!camera && (
        <div className="relative h-40 rounded-2xl border-2 border-dashed border-amber-500/60 bg-app-bg overflow-hidden flex flex-col items-center justify-center gap-2.5 text-center">
          {!found && <span className="scan-sweep" aria-hidden />}
          <Barcode size={30} className="relative text-amber-600" aria-hidden />
          <p role="status" className="relative text-sm font-semibold">{justAdded ? 'Added. Scan the next one' : 'Ready. Scan with your scanner'}</p>
          <button type="button" className={`${secondaryBtn} relative whitespace-nowrap`} onClick={openCamera}>
            <Camera size={15} aria-hidden /> Open camera
          </button>
        </div>
      )}

      {!camera && foundSection}

      <TextInput
        ref={box}
        icon={<ScanLine />}
        aria-label="Product code"
        placeholder="Or type a code, like TRFR533"
        value={code}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter(); } }}
        suffix={code.trim() ? (
          <button type="button" onClick={enter} className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold cursor-pointer">Add</button>
        ) : undefined}
      />
      {note && <p role="alert" className="text-xs font-semibold text-red-600">{note}</p>}

      {lines.length > 0 ? (
        <section aria-label="Added">
          <p className="text-xs font-semibold text-app-text-muted">Added ({lines.length})</p>
          <div className="divide-y divide-app-border/60">
            {lines.map((l) => (
              <LineRow
                key={l.product.id}
                line={l}
                onQuantity={(q) => setLines(withQuantity(l.product.id, q))}
                onRemove={() => setLines(without(l.product.id))}
              />
            ))}
          </div>
        </section>
      ) : !found && (
        <p className="text-xs text-app-text-muted">Quantity goes after the code: TRFR53310 is 10.</p>
      )}
    </FormSheet>
  );
}
