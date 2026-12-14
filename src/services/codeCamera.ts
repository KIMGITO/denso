// src/services/codeCamera.ts
// The scanner's reader, for any screen with a camera picture: give it the shop's products, then
// ask it to look. The work happens in codeReader/codeReader.worker.ts.
import type { Coded } from '../utils/productCode';
import type { FromReader, Look, ToReader } from './codeReader/codeReader.worker';
import { codesToRead } from './codeReader/found';

/** Opening the sheet again soon after closing it finds the reader ready. */
const KEEP_MS = 120_000;
/** A picture that takes this long has failed. */
const LOOK_LIMIT_MS = 15_000;
const NOTHING: Look = { printed: [], written: [] };

let worker: Worker | null = null;
let handwriting: Promise<boolean> | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const waiting = new Map<number, (look: Look) => void>();

const post = (message: ToReader, transfer: Transferable[] = []) => worker?.postMessage(message, transfer);

function stop() {
  worker?.terminate();
  worker = null;
  handwriting = null;
  waiting.forEach((done) => done(NOTHING));
  waiting.clear();
}

function start(): Promise<boolean> {
  clearTimeout(closing);
  if (worker && handwriting) return handwriting;
  const w = new Worker(new URL('./codeReader/codeReader.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  handwriting = new Promise((resolve) => {
    w.addEventListener('message', ({ data }: MessageEvent<FromReader>) => {
      if (data.type === 'ready') resolve(data.handwriting);
      else {
        waiting.get(data.id)?.(data.look);
        waiting.delete(data.id);
      }
    });
    w.addEventListener('error', () => { resolve(false); stop(); });
  });
  return handwriting;
}

/** Starts the reader. Resolves to whether it can read handwriting on this device. */
export function openReader(products: readonly Coded[]): Promise<boolean> {
  const ready = start();
  post({ type: 'codes', codes: codesToRead(products) });
  return ready;
}

/** Lets the reader go a while after the last use: it holds about 60 MB. */
export function closeReader(): void {
  clearTimeout(closing);
  closing = setTimeout(stop, KEEP_MS);
}

/** What is on this canvas now. Without `writing` only QR and bar codes are read, which is quicker. */
export function look(canvas: HTMLCanvasElement, { writing }: { writing: boolean }): Promise<Look> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !worker || !canvas.width || !canvas.height) return Promise.resolve(NOTHING);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const id = nextId++;
  return new Promise((resolve) => {
    const limit = setTimeout(() => { waiting.delete(id); resolve(NOTHING); }, LOOK_LIMIT_MS);
    waiting.set(id, (result) => { clearTimeout(limit); resolve(result); });
    post({ type: 'look', id, writing, picture: { width, height, data } }, [data.buffer]);
  });
}
