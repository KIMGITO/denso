// src/components/products/CodeCamera.tsx
// The scanner's camera, filling the screen: everything the camera sees, darkened a little, with a
// clear box. QR and bar codes are read anywhere in the picture many times a second, so passing
// the phone over a code is enough; the code found is lit up where it is. Handwriting needs more
// detail, so only the box is read for it, alongside and on its own so it never slows a bar code.
// Once something is found, the picture stands still with what was found lit up.
import { scanLineKey } from './scanLines';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Flashlight, FlashlightOff, Loader2, ScanLine, ScanText } from 'lucide-react';
import type { Product } from '../../types';
import type { Look } from '../../services/codeReader/codeReader.worker';
import { closeReader, look, openReader, type LookKind } from '../../services/codeCamera';
import { understand, type Found } from '../../services/codeReader/found';
import type { TextBox } from '../../services/codeReader/textLines';
import { openCamera, stopStream, toCameraError } from '../../utils/camera';

/** Longest side of the picture read for handwriting (the box) and for codes (the whole view). */
const BOX_PICTURE = 960;
const VIEW_PICTURE = 1280;
/** Between two looks for a QR or bar code: as many looks a second as the phone manages, with a breath for the screen. */
const PAUSE_MS = 10;
/** Between two handwriting looks, which take longer. */
const WRITING_PAUSE_MS = 80;
/** A product just added is gone from view after no look has seen it for this long... */
const GONE_MS = 700;
/** ...and, while handwriting is read, this many handwriting looks have missed it. */
const WRITTEN_GONE_AFTER = 2;
/** Writing the reader doubts must read the same twice; after this many looks whatever is there is shown. */
const SETTLE_AFTER = 3;

/** The box to scan in: a wide strip for a written code or a bar code, a square for a QR code. */
export type ScanShape = 'line' | 'qr';
const SPACE: Record<ScanShape, { frame: string; ask: string }> = {
  line: { frame: 'w-[88%] max-w-xl h-36', ask: 'Pass over a code. Written codes go in the box' },
  qr: { frame: 'w-[min(72vw,48dvh)] max-w-sm aspect-square', ask: 'Pass over a QR or bar code' },
};

type Stage = 'opening' | 'looking' | 'reading' | 'found';

const keysOf = (found: Found<Product>) => [
  ...found.hits.map((h) => `${h.product.id} ${h.quantity}`),
  ...found.questions.map((q) => `? ${q.options[0]?.product.id ?? q.text}`),
];

/** The part of the video showing inside `area`, drawn on the canvas, its longest side at most `longest`. */
function grab(video: HTMLVideoElement, area: HTMLElement, canvas: HTMLCanvasElement, longest: number): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.readyState < 2 || !video.videoWidth) return false;
  const shown = video.getBoundingClientRect();
  const wanted = area.getBoundingClientRect();
  if (!shown.width || !wanted.width) return false;
  // object-cover: the video fills the screen and hangs over on two sides.
  const scale = Math.max(shown.width / video.videoWidth, shown.height / video.videoHeight);
  const x = (wanted.left - shown.left - (shown.width - video.videoWidth * scale) / 2) / scale;
  const y = (wanted.top - shown.top - (shown.height - video.videoHeight * scale) / 2) / scale;
  const w = wanted.width / scale;
  const h = wanted.height / scale;
  const size = Math.min(1, longest / Math.max(w, h));
  canvas.width = Math.round(w * size);
  canvas.height = Math.round(h * size);
  ctx.drawImage(video, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return true;
}

type Lit = { box: TextBox; found: boolean }[];
interface Shown { boxes: Lit; width: number; height: number }
const NONE: Shown = { boxes: [], width: 1, height: 1 };

/** Asks the camera to keep focusing by itself, so a moving code stays sharp. Not every camera can. */
async function keepFocusing(track: MediaStreamTrack | undefined): Promise<boolean> {
  if (!track?.getCapabilities) return false;
  const can = track.getCapabilities() as MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean };
  if (can.focusMode?.includes('continuous')) {
    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
  }
  return !!can.torch;
}

function Boxes({ shown }: { shown: Shown }) {
  return shown.boxes.map(({ box, found }, i) => (
    <span
      key={i}
      className={`absolute rounded-md border-2 transition-all duration-150 motion-reduce:transition-none ${found ? 'border-amber-400 bg-amber-400/20 shadow-[0_0_0_3px_rgb(251_191_36/0.35)]' : 'border-white/60'}`}
      style={{
        left: `${((box.cx - box.w / 2) / shown.width) * 100}%`,
        top: `${((box.cy - box.h / 2) / shown.height) * 100}%`,
        width: `${(box.w / shown.width) * 100}%`,
        height: `${(box.h / shown.height) * 100}%`,
        rotate: `${box.angle}rad`,
      }}
    />
  ));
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
  const view = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  /** The still picture once something is found: the whole view for a code, the box for writing. */
  const stills = { printed: useRef<HTMLCanvasElement>(null), written: useRef<HTMLCanvasElement>(null) };
  const [stage, setStage] = useState<Stage>('opening');
  const [foundBy, setFoundBy] = useState<LookKind | null>(null);
  const [shown, setShown] = useState<Record<LookKind, Shown>>({ printed: NONE, written: NONE });
  const [torch, setTorch] = useState<{ can: boolean; on: boolean }>({ can: false, on: false });
  const track = useRef<MediaStreamTrack | undefined>(undefined);
  const latest = useRef({ products, shape, paused, onFound, onProblem });
  latest.current = { products, shape, paused, onFound, onProblem };
  /** Set the moment something is found, before `paused` comes back from the sheet. */
  const frozen = useRef(false);
  /** When a product in `skip` was last seen, and how many handwriting looks since. */
  const skipSeen = useRef({ at: 0, writtenMisses: 0 });

  useEffect(() => {
    let stream: MediaStream | null = null;
    const timers: Partial<Record<LookKind, ReturnType<typeof setTimeout>>> = {};
    let stopped = false;
    let handwriting = false;
    let before: string[] = [];
    let looks = 0;
    const had: Record<LookKind, number> = { printed: 0, written: 0 };
    const canvases: Record<LookKind, HTMLCanvasElement> = { printed: document.createElement('canvas'), written: document.createElement('canvas') };

    const handle = (kind: LookKind, result: Look, picture: HTMLCanvasElement) => {
      if (frozen.current || latest.current.paused) return;
      const all = understand(result, latest.current.products);
      const skipping = skip.current;
      const seen = skipSeen.current;
      if (all.hits.some((h) => skipping.has(scanLineKey(h)))) {
        seen.at = Date.now();
        if (kind === 'written') seen.writtenMisses = 0;
      } else if (kind === 'written') seen.writtenMisses += 1;
      const readingWriting = handwriting && latest.current.shape === 'line';
      if (skipping.size && Date.now() - seen.at > GONE_MS && (!readingWriting || seen.writtenMisses >= WRITTEN_GONE_AFTER)) skipping.clear();
      const found = { ...all, hits: all.hits.filter((h) => !skipping.has(scanLineKey(h))) };
      const keys = keysOf(found);
      let settled: boolean;
      if (kind === 'printed') {
        // A QR or bar code can't be half read: one look is enough.
        settled = keys.length > 0;
      } else {
        const same = keys.filter((k) => before.includes(k));
        looks = same.length ? looks + 1 : 0;
        before = keys;
        // A code the reader is sure of is shown at once; writing it doubts must read the same twice.
        settled = keys.length > 0 && (!found.questions.length || same.length === keys.length || looks >= SETTLE_AFTER);
      }
      const lit = [...found.hits.map((h) => h.box), ...found.questions.map((q) => q.box)];
      const size = { width: picture.width, height: picture.height };
      if (settled) {
        frozen.current = true;
        before = [];
        looks = 0;
        const c = stills[kind].current;
        if (c) {
          c.width = picture.width;
          c.height = picture.height;
          c.getContext('2d')?.drawImage(picture, 0, 0);
        }
        setFoundBy(kind);
        setShown({ printed: NONE, written: NONE, [kind]: { ...size, boxes: lit.map((box) => ({ box, found: true })) } });
        setStage('found');
        navigator.vibrate?.(40);
        latest.current.onFound(found);
        return;
      }
      const boxes = [...result.printed, ...result.written].map(({ box }) => ({ box, found: lit.includes(box) }));
      // Most looks find nothing: no new render for those.
      if (had[kind] || boxes.length) setShown((now) => ({ ...now, [kind]: { ...size, boxes } }));
      had[kind] = boxes.length;
      if (kind === 'written') setStage(keys.length ? 'reading' : 'looking');
    };

    const loop = async (kind: LookKind) => {
      const [v, area, c] = [video.current, kind === 'printed' ? view.current : frame.current, canvases[kind]];
      const wanted = kind === 'printed' || (handwriting && latest.current.shape === 'line');
      if (wanted && !frozen.current && !latest.current.paused && v && area && grab(v, area, c, kind === 'printed' ? VIEW_PICTURE : BOX_PICTURE)) {
        const { shape: lookedIn } = latest.current;
        const result = await look(c, kind);
        if (stopped) return;
        // A picture taken before the box was switched no longer fits it.
        if (lookedIn === latest.current.shape) handle(kind, result, c);
      }
      if (!stopped) timers[kind] = setTimeout(() => void loop(kind), kind === 'printed' ? PAUSE_MS : WRITING_PAUSE_MS);
    };

    (async () => {
      try {
        const reader = openReader(latest.current.products);
        const opened = await openCamera({ prefer: 'environment', ideal: { width: 1920, height: 1080 } });
        if (stopped) return stopStream(opened);
        stream = opened;
        track.current = opened.getVideoTracks()[0];
        void keepFocusing(track.current).then((can) => { if (!stopped) setTorch({ can, on: false }); });
        const v = video.current;
        if (!v) return;
        v.srcObject = opened;
        await v.play().catch(() => {});
        setStage('looking');
        void loop('printed');
        handwriting = await reader;
        if (stopped) return;
        if (handwriting) void loop('written');
        else latest.current.onProblem('Handwriting can’t be read here. Type the code.');
      } catch (err) {
        if (stopped) return;
        const { problem } = toCameraError(err);
        latest.current.onProblem(problem === 'denied' ? 'Camera blocked. Allow it in settings.' : 'The camera did not open. Type the code.');
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timers.printed);
      clearTimeout(timers.written);
      track.current = undefined;
      stopStream(stream);
      closeReader();
    };
    // The refs in `stills` never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip]);

  useEffect(() => { void openReader(products); }, [products]);
  useEffect(() => { setShown({ printed: NONE, written: NONE }); }, [shape]);
  useEffect(() => {
    if (paused) return;
    frozen.current = false;
    skipSeen.current = { at: Date.now(), writtenMisses: 0 };
    setFoundBy(null);
    setShown({ printed: NONE, written: NONE });
    setStage((s) => (s === 'found' ? 'looking' : s));
  }, [paused]);

  const switchTorch = () => {
    const on = !torch.on;
    void track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => setTorch({ can: true, on }))
      .catch(() => setTorch({ can: false, on: false }));
  };

  const status = paused ? { icon: <CheckCircle2 size={14} aria-hidden />, text: 'Found' }
    : stage === 'opening' ? { icon: <Loader2 size={14} className="animate-spin" aria-hidden />, text: 'Starting the camera…' }
      : stage === 'reading' ? { icon: <ScanText size={14} aria-hidden />, text: 'Reading… hold still' }
        : added ? { icon: <CheckCircle2 size={14} aria-hidden />, text: 'Added. Pass over the next code' }
          : { icon: <ScanLine size={14} aria-hidden />, text: SPACE[shape].ask };
  const showStill = (kind: LookKind) => (paused && foundBy === kind ? '' : 'invisible');

  return (
    <div ref={view} className="absolute inset-0 overflow-hidden bg-black">
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      <canvas ref={stills.printed} className={`absolute inset-0 size-full ${showStill('printed')}`} />
      {/* The box sits a little above the middle, clear of the panel at the bottom. */}
      <div
        ref={frame}
        className={`absolute left-1/2 top-[40%] -translate-x-1/2 -translate-y-1/2 rounded-xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)] transition-[width,height] duration-200 motion-reduce:transition-none ${SPACE[shape].frame}`}
      >
        <canvas ref={stills.written} className={`absolute inset-0 size-full rounded-xl ${showStill('written')}`} />
        <div className="absolute inset-0 rounded-xl overflow-hidden ring-1 ring-white/40">
          <Boxes shown={shown.written} />
          {!paused && stage !== 'opening' && <span className="scan-sweep" />}
        </div>
        {['top-0 left-0 border-t-4 border-l-4 rounded-tl-xl', 'top-0 right-0 border-t-4 border-r-4 rounded-tr-xl', 'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-xl', 'bottom-0 right-0 border-b-4 border-r-4 rounded-br-xl'].map((corner) => (
          <span key={corner} className={`absolute size-8 border-amber-400 ${corner}`} />
        ))}
        <p role="status" className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+0.75rem)] flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap">
          {status.icon} {status.text}
        </p>
      </div>
      {/* Codes found anywhere in the view, lit up where they are, above the darkening. */}
      <div className="absolute inset-0 pointer-events-none">
        <Boxes shown={shown.printed} />
      </div>
      {torch.can && (
        <button
          type="button"
          aria-pressed={torch.on}
          aria-label={torch.on ? 'Light off' : 'Light on'}
          onClick={switchTorch}
          className={`absolute right-3 top-[calc(4.25rem+var(--inset-top))] p-2.5 rounded-full cursor-pointer ${torch.on ? 'bg-amber-400 text-slate-950' : 'bg-black/60 text-white'}`}
        >
          {torch.on ? <FlashlightOff size={20} aria-hidden /> : <Flashlight size={20} aria-hidden />}
        </button>
      )}
    </div>
  );
}
