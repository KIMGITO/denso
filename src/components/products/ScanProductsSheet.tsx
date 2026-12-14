// src/components/products/ScanProductsSheet.tsx
// Scan to sell. Phones use the camera; on a computer a USB or Bluetooth scanner types the code
// into the box and presses Enter. Everything found is listed first, so a misread quantity is
// put right before it reaches the cart.
import { useEffect, useRef, useState } from 'react';
import { Camera, Pencil, ScanLine, ShoppingCart, X } from 'lucide-react';
import type { Product } from '../../types';
import { canReadPaper, printedCodes, writtenLines } from '../../services/codeCamera';
import { openCamera, stopStream, toCameraError } from '../../utils/camera';
import { codeWithQuantity, looksLikeCode, readCode, readWrittenLine, type CodeHit } from '../../utils/productCode';
import { QTY_DECIMALS, formatMoney, roundMoney, roundQty } from '../../utils/money';
import { titleCase } from '../../utils/stringUtils';
import FormSheet, { primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { NumberInput, TextInput } from '../shared/Input';

interface Line { product: Product; quantity: number; edited?: boolean }
type Seen = (hits: CodeHit<Product>[]) => void;

/** Live camera view. Calls onSeen with what it reads; the same item in view is sent again. */
function CodeCamera({ products, onSeen, onUnknown, onProblem }: {
  products: Product[];
  onSeen: Seen;
  /** Writing that looks like a code but matches no product. */
  onUnknown: (text: string) => void;
  onProblem: (text: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef({ products, onSeen, onUnknown, onProblem });
  latest.current = { products, onSeen, onUnknown, onProblem };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let before = new Set<string>();
    const canvas = document.createElement('canvas');

    const look = async () => {
      const v = video.current;
      if (stopped || !v) return;
      try {
        const printed = (await printedCodes(v, canvas)).map((text) => readCode(text, latest.current.products)).filter((hits) => hits.length === 1).flat();
        // Writing counts only when two looks in a row agree, so half a line isn't taken.
        const read = (printed.length ? [] : await writtenLines(v, canvas))
          .map((line) => ({ line: line.trim().toUpperCase(), hit: readWrittenLine(line, latest.current.products) }));
        const written = read.flatMap((x) => (x.hit ? [x.hit] : []));
        const unknown = read.filter((x) => !x.hit && looksLikeCode(x.line)).map((x) => x.line);
        const keys = new Set([...written.map((h) => `${h.product.id} ${h.quantity}`), ...unknown]);
        const sureUnknown = unknown.find((line) => before.has(line));
        const sure = written.filter((h) => before.has(`${h.product.id} ${h.quantity}`));
        before = keys;
        if (!stopped && (printed.length || sure.length)) latest.current.onSeen([...printed, ...sure]);
        if (!stopped && sureUnknown) latest.current.onUnknown(sureUnknown);
      } finally {
        if (!stopped) timer = setTimeout(() => void look(), 200);
      }
    };

    (async () => {
      try {
        const opened = await openCamera({ prefer: 'environment', ideal: { width: 1280, height: 720 } });
        if (stopped) return stopStream(opened);
        stream = opened;
        const v = video.current;
        if (!v) return;
        v.srcObject = opened;
        await v.play().catch(() => {});
        void look();
      } catch (err) {
        const { problem } = toCameraError(err);
        latest.current.onProblem(problem === 'denied' ? 'Camera blocked. Allow it in settings, or type the code.' : 'The camera did not open. Type the code.');
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stopStream(stream);
    };
  }, []);

  return (
    <div className="relative w-full h-[32dvh] rounded-2xl overflow-hidden bg-black">
      <video ref={video} playsInline muted className="w-full h-full object-cover" />
      <div className="pointer-events-none absolute inset-x-[8%] inset-y-[18%] rounded-2xl border-2 border-amber-400/90" aria-hidden />
    </div>
  );
}

export default function ScanProductsSheet({ products, onAdd, onClose }: {
  products: Product[];
  onAdd: (lines: { product: Product; quantity: number }[]) => void;
  onClose: () => void;
}) {
  // A phone opens on the camera; a computer waits for its scanner, with the camera one tap away.
  const [camera, setCamera] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [choices, setChoices] = useState<CodeHit<Product>[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  // The line whose code is being put right in the box.
  const [fixing, setFixing] = useState<string | null>(null);
  const removed = useRef(new Set<string>());
  const offered = useRef(new Set<string>());
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!camera) box.current?.focus(); }, [camera]);

  /** From the camera: the item is still in view, so its quantity is set, not added again. */
  const seen: Seen = (hits) => {
    const fresh = hits.filter((h) => !removed.current.has(h.product.id));
    if (!fresh.length) return;
    setNote('');
    setLines((now) => fresh.reduce((list, hit) => {
      const had = list.find((l) => l.product.id === hit.product.id);
      if (!had) return [...list, { ...hit }];
      if (had.edited || had.quantity === hit.quantity) return list;
      return list.map((l) => (l === had ? { ...l, quantity: hit.quantity } : l));
    }, now));
  };

  /** From the scanner or the keyboard: each scan is one more. */
  const put = (hit: CodeHit<Product>) => {
    if (fixing) {
      // The corrected code replaces what was read; the camera must not bring the wrong one back.
      if (fixing !== hit.product.id) removed.current.add(fixing);
      removed.current.delete(hit.product.id);
      setNote('');
      setChoices([]);
      setFixing(null);
      setLines((now) => [
        ...now.filter((l) => l.product.id !== hit.product.id).flatMap((l) => (l.product.id === fixing ? [{ ...hit, edited: true }] : [l])),
        ...(fixing === hit.product.id ? [{ ...hit, edited: true }] : []),
      ]);
      return;
    }
    removed.current.delete(hit.product.id);
    setNote('');
    setChoices([]);
    setLines((now) => (now.some((l) => l.product.id === hit.product.id)
      ? now.map((l) => (l.product.id === hit.product.id ? { ...l, quantity: roundQty(l.quantity + hit.quantity), edited: true } : l))
      : [...now, { ...hit, edited: true }]));
  };

  /** Puts a code in the box to be put right by hand. */
  const fix = (text: string, productId: string | null) => {
    setFixing(productId);
    setCode(text);
    setTimeout(() => box.current?.focus(), 0);
  };

  /** The camera read a code no product has: offered once, and never over what is being typed. */
  const unknown = (text: string) => {
    if (code || fixing || offered.current.has(text)) return;
    offered.current.add(text);
    setCode(text);
    setNote(`Read ${text}, but no product has it. Correct it and press Add.`);
  };

  const enter = () => {
    const text = code.trim();
    if (!text) {
      if (ready) finish();
      return;
    }
    const hits = readCode(text, products);
    // A computer's scanner starts afresh; a code being corrected stays to be tried again.
    if (hits.length || !fixing) setCode('');
    setChoices(hits.length > 1 ? hits : []);
    if (hits.length === 1) put(hits[0]);
    else setNote(hits.length ? 'Two products have this code. Choose one.' : `No product has the code ${text.toUpperCase()}.`);
  };

  const tooMany = (l: Line) => l.quantity > l.product.stock;
  const ready = lines.length > 0 && lines.every((l) => l.quantity > 0 && !tooMany(l));
  const total = roundMoney(lines.reduce((sum, l) => sum + roundMoney(l.product.price * l.quantity), 0));
  const finish = () => onAdd(lines.map(({ product, quantity }) => ({ product, quantity })));

  return (
    <FormSheet
      title="Scan products"
      subtitle={camera ? (canReadPaper() ? 'Point at a QR code, bar code or written code.' : 'Point at a QR code, or type the code.') : 'Use your scanner, or type a code and press Enter.'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={() => { setNote(''); setCamera((on) => !on); }}>
            {camera ? <ScanLine size={15} aria-hidden /> : <Camera size={15} aria-hidden />} {camera ? 'Use scanner' : 'Use camera'}
          </button>
          <button type="button" className={`${primaryBtn} flex-1`} disabled={!ready} onClick={finish}>
            <ShoppingCart size={15} aria-hidden /> Add to cart   {formatMoney(total)}
          </button>
        </>
      }
    >
      {camera && <CodeCamera products={products} onSeen={seen} onUnknown={unknown} onProblem={(text) => { setNote(text); setCamera(false); }} />}
      <TextInput
        ref={box}
        icon={<ScanLine />}
        aria-label="Product code"
        placeholder="FISH-123, FISH-123.5 or FISH-12310"
        value={code}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => { setCode(e.target.value); if (!e.target.value) setFixing(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter(); } }}
        suffix={code.trim() ? (
          <button type="button" onClick={enter} className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold cursor-pointer">{fixing ? 'Replace' : 'Add'}</button>
        ) : undefined}
      />
      <p className="text-xs text-app-text-muted">
        {lines.length ? 'Wrong? Change the quantity, or tap the code to correct it.' : 'Write the quantity after the code: FISH-1230.5 is half, FISH-12310 is 10.'}
      </p>
      {note && <p role="status" className="text-xs font-semibold text-red-600">{note}</p>}
      {choices.map((hit) => (
        <button key={hit.product.id} type="button" className={`${secondaryBtn} w-full justify-between`} onClick={() => put(hit)}>
          <span>{titleCase(hit.product.name)}</span><span>{formatMoney(hit.product.price)}</span>
        </button>
      ))}
      {lines.map((l) => (
        <div key={l.product.id} className="flex items-center gap-3 border-b border-app-border/60 pb-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{titleCase(l.product.name)}</p>
            <button
              type="button"
              title="Correct the code"
              className={`inline-flex items-center gap-1 text-xs cursor-pointer ${fixing === l.product.id ? 'font-semibold text-amber-600' : 'text-app-text-muted hover:text-app-text'}`}
              onClick={() => fix(codeWithQuantity(l), l.product.id)}
            >
              {codeWithQuantity(l)} <Pencil size={11} aria-hidden />
            </button>
            {tooMany(l) && <p className="text-xs font-semibold text-red-600">Only {l.product.stock} in stock</p>}
          </div>
          <NumberInput
            size="sm"
            className="w-28"
            min={0}
            decimals={QTY_DECIMALS}
            aria-label={`Quantity of ${titleCase(l.product.name)}`}
            suffix={titleCase(l.product.unit).slice(0, 8)}
            value={l.quantity || ''}
            onChange={(v) => setLines((now) => now.map((x) => (x.product.id === l.product.id ? { ...x, quantity: v ?? 0, edited: true } : x)))}
          />
          <button
            type="button"
            aria-label={`Remove ${titleCase(l.product.name)}`}
            className="p-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer"
            onClick={() => { if (fixing === l.product.id) { setFixing(null); setCode(''); } removed.current.add(l.product.id); setLines((now) => now.filter((x) => x.product.id !== l.product.id)); }}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
    </FormSheet>
  );
}
