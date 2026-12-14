// src/components/products/CodeCamera.tsx
// The scanner's camera: a marked place to hold the code, a line sweeping over it while it looks,
// and, once something is found, the still picture with the found writing lit up.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, ScanLine, ScanText } from 'lucide-react';
import type { Product } from '../../types';
import { closeReader, look, openReader } from '../../services/codeCamera';
import { understand, type Found } from '../../services/codeReader/found';
import type { TextBox } from '../../services/codeReader/textLines';
import { openCamera, stopStream, toCameraError } from '../../utils/camera';

const PICTURE_WIDTH = 960;
const PAUSE_MS = 60;
/** Looks without a product before it is treated as gone from view. */
const GONE_AFTER = 2;
/** Writing must read the same twice; after this many looks whatever is there is shown. */
const SETTLE_AFTER = 4;

/** The space to scan in: a low strip for a written code or a bar code, a square for a QR code. */
export type ScanShape = 'line' | 'qr';
const SPACE: Record<ScanShape, { box: string; frame: string; ask: string }> = {
  line: { box: 'h-40', frame: 'inset-x-[4%]', ask: 'Scanning… put the code in the frame' },
  qr: { box: 'h-[max(17rem,40dvh)]', frame: 'left-1/2 -translate-x-1/2 aspect-square', ask: 'Scanning… put the QR code in the frame' },
};

type Stage = 'opening' | 'looking' | 'reading' | 'found';

const keysOf = (found: Found<Product>) => [
  ...found.hits.map((h) => `${h.product.id} ${h.quantity}`),
  ...found.questions.map((q) => `? ${q.options[0]?.product.id ?? q.text}`),
];

/** The part of the video inside `frame`, drawn on the canvas. */
function grab(video: HTMLVideoElement, frame: HTMLElement, canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.readyState < 2 || !video.videoWidth) return false;
  const shown = video.getBoundingClientRect();
  const wanted = frame.getBoundingClientRect();
  if (!shown.width || !wanted.width) return false;
  // object-cover: the video fills the box and hangs over on two sides.
  const scale = Math.max(shown.width / video.videoWidth, shown.height / video.videoHeight);
  const x = (wanted.left - shown.left - (shown.width - video.videoWidth * scale) / 2) / scale;
  const y = (wanted.top - shown.top - (shown.height - video.videoHeight * scale) / 2) / scale;
  const w = wanted.width / scale;
  const h = wanted.height / scale;
  const size = Math.min(1, PICTURE_WIDTH / w);
  canvas.width = Math.round(w * size);
  canvas.height = Math.round(h * size);
  ctx.drawImage(video, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return true;
}

export default function CodeCamera({ products, shape, paused, added, skip, onFound, onProblem }: {
  products: Product[];
  shape: ScanShape;
  /** Something was found and is being looked at: the picture stands still. */
  paused: boolean;
  /** The last thing found was just added, so the next code is awaited. */
  added: boolean;
  /** Products just added that are still in front of the camera; emptied once they leave. */
  skip: React.RefObject<Set<string>>;
  onFound: (found: Found<Product>) => void;
  onProblem: (text: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage>('opening');
  const [boxes, setBoxes] = useState<{ box: TextBox; found: boolean }[]>([]);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const latest = useRef({ products, shape, paused, onFound, onProblem });
  latest.current = { products, shape, paused, onFound, onProblem };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let before: string[] = [];
    let looks = 0;
    let gone = 0;

    const step = async () => {
      const [v, f, c] = [video.current, frame.current, still.current];
      if (!latest.current.paused && v && f && c && grab(v, f, c)) {
        const { shape: lookedIn } = latest.current;
        // A QR code needs no handwriting reader, so each look is quicker.
        const result = await look(c, { writing: lookedIn === 'line' });
        if (stopped) return;
        if (lookedIn !== latest.current.shape) {
          // The space was switched meanwhile: this picture no longer fits it.
          timer = setTimeout(() => void step(), PAUSE_MS);
          return;
        }
        const all = understand(result, latest.current.products);
        const skipping = skip.current;
        const inView = all.hits.some((h) => skipping.has(h.product.id));
        gone = inView ? 0 : gone + 1;
        if (skipping.size && gone >= GONE_AFTER) skipping.clear();
        const found = { ...all, hits: all.hits.filter((h) => !skipping.has(h.product.id)) };
        const keys = keysOf(found);
        const same = keys.filter((k) => before.includes(k));
        looks = same.length ? looks + 1 : 0;
        before = keys;
        // A QR or bar code can't be half read; writing must read the same twice.
        const settled = keys.length > 0 && (result.printed.length > 0 || same.length === keys.length || looks >= SETTLE_AFTER);
        const lit = [...found.hits.map((h) => h.box), ...found.questions.map((q) => q.box)];
        setSize({ width: c.width, height: c.height });
        if (settled && !latest.current.paused) {
          before = [];
          looks = 0;
          gone = 0;
          setBoxes(lit.map((box) => ({ box, found: true })));
          setStage('found');
          navigator.vibrate?.(40);
          latest.current.onFound(found);
        } else {
          setBoxes([...result.printed, ...result.written].map(({ box }) => ({ box, found: lit.includes(box) })));
          setStage(keys.length ? 'reading' : 'looking');
        }
      }
      if (!stopped) timer = setTimeout(() => void step(), PAUSE_MS);
    };

    (async () => {
      try {
        const reader = openReader(latest.current.products);
        const opened = await openCamera({ prefer: 'environment', ideal: { width: 1280, height: 720 } });
        if (stopped) return stopStream(opened);
        stream = opened;
        const v = video.current;
        if (!v) return;
        v.srcObject = opened;
        await v.play().catch(() => {});
        void step();
        if (!(await reader) && !stopped) latest.current.onProblem('Handwriting can’t be read here. Type the code.');
      } catch (err) {
        if (stopped) return;
        const { problem } = toCameraError(err);
        latest.current.onProblem(problem === 'denied' ? 'Camera blocked. Allow it in settings.' : 'The camera did not open. Type the code.');
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stopStream(stream);
      closeReader();
    };
  }, [skip]);

  useEffect(() => { void openReader(products); }, [products]);
  useEffect(() => { setBoxes([]); }, [shape]);
  useEffect(() => { if (!paused) { setBoxes([]); setStage((s) => (s === 'found' ? 'looking' : s)); } }, [paused]);

  const status = paused ? { icon: <CheckCircle2 size={14} aria-hidden />, text: 'Found' }
    : stage === 'opening' ? { icon: <Loader2 size={14} className="animate-spin" aria-hidden />, text: 'Starting the scanner…' }
      : stage === 'reading' ? { icon: <ScanText size={14} aria-hidden />, text: 'Reading… hold still' }
        : added ? { icon: <CheckCircle2 size={14} aria-hidden />, text: 'Added. Show the next code' }
          : { icon: <ScanLine size={14} aria-hidden />, text: SPACE[shape].ask };

  return (
    <div className={`relative w-full rounded-2xl overflow-hidden bg-black transition-[height] duration-200 motion-reduce:transition-none ${SPACE[shape].box}`}>
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      <div ref={frame} className={`absolute top-3 bottom-12 rounded-xl shadow-[0_0_0_999px_rgb(0_0_0/0.5)] ${SPACE[shape].frame}`}>
        <canvas ref={still} className={`absolute inset-0 size-full rounded-xl ${paused ? '' : 'invisible'}`} />
        <div className="absolute inset-0 rounded-xl overflow-hidden">
          {boxes.map(({ box, found }, i) => (
            <span
              key={i}
              className={`absolute rounded-md border-2 ${found ? 'border-amber-400 bg-amber-400/15' : 'border-white/60'}`}
              style={{
                left: `${((box.cx - box.w / 2) / size.width) * 100}%`,
                top: `${((box.cy - box.h / 2) / size.height) * 100}%`,
                width: `${(box.w / size.width) * 100}%`,
                height: `${(box.h / size.height) * 100}%`,
                rotate: `${box.angle}rad`,
              }}
            />
          ))}
          {!paused && stage !== 'opening' && <span className="scan-sweep" />}
        </div>
        {['top-0 left-0 border-t-4 border-l-4 rounded-tl-xl', 'top-0 right-0 border-t-4 border-r-4 rounded-tr-xl', 'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-xl', 'bottom-0 right-0 border-b-4 border-r-4 rounded-br-xl'].map((corner) => (
          <span key={corner} className={`absolute size-7 border-amber-400 ${corner}`} />
        ))}
      </div>
      <p role="status" className="absolute inset-x-0 bottom-2.5 mx-auto w-fit max-w-[92%] flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap">
        {status.icon} {status.text}
      </p>
    </div>
  );
}
