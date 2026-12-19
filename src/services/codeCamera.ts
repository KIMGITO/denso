// src/services/codeCamera.ts
// The scanner's reader, for any screen with a camera picture: give it the shop's products, then
// ask it to look. Two workers (codeReader/codeReader.worker.ts) do the work: one reads QR and bar
// codes, quick enough for many looks a second; the other reads handwriting, which takes longer,
// so a bar code is never kept waiting behind it.
import type { Coded } from '../utils/productCode';
import type { FromReader, Look, ToReader } from './codeReader/codeReader.worker';
import { codesToRead } from './codeReader/found';

/** Opening the sheet again soon after closing it finds the reader ready. */
const KEEP_MS = 120_000;
/** A picture that takes this long has failed. */
const LOOK_LIMIT_MS = 15_000;
const NOTHING: Look = { printed: [], written: [] };

export type LookKind = 'printed' | 'written';

class Reader {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, (look: Look) => void>();
  private ready: Promise<boolean> | null = null;

  post(message: ToReader, transfer: Transferable[] = []) {
    this.worker?.postMessage(message, transfer);
  }

  get running() { return !!this.worker; }

  start(): void {
    if (this.worker) return;
    const w = new Worker(new URL('./codeReader/codeReader.worker.ts', import.meta.url), { type: 'module' });
    this.worker = w;
    w.addEventListener('message', ({ data }: MessageEvent<FromReader>) => {
      if (data.type !== 'look') return;
      this.waiting.get(data.id)?.(data.look);
      this.waiting.delete(data.id);
    });
    w.addEventListener('error', () => this.stop());
  }

  /** Loads the handwriting models. Resolves to whether they work on this device. */
  warm(): Promise<boolean> {
    this.start();
    const w = this.worker;
    if (!w) return Promise.resolve(false);
    this.ready ??= new Promise((resolve) => {
      w.addEventListener('message', ({ data }: MessageEvent<FromReader>) => { if (data.type === 'ready') resolve(data.handwriting); });
      w.addEventListener('error', () => resolve(false));
      this.post({ type: 'warm' });
    });
    return this.ready;
  }

  look(kind: LookKind, picture: ImageData): Promise<Look> {
    if (!this.worker) return Promise.resolve(NOTHING);
    const id = this.nextId++;
    const { data, width, height } = picture;
    return new Promise((resolve) => {
      const limit = setTimeout(() => { this.waiting.delete(id); resolve(NOTHING); }, LOOK_LIMIT_MS);
      this.waiting.set(id, (result) => { clearTimeout(limit); resolve(result); });
      this.post({ type: 'look', id, kind, picture: { width, height, data } }, [data.buffer]);
    });
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.waiting.forEach((done) => done(NOTHING));
    this.waiting.clear();
  }
}

const readers: Record<LookKind, Reader> = { printed: new Reader(), written: new Reader() };
let closing: ReturnType<typeof setTimeout> | undefined;

/** Starts the reader. Resolves to whether it can read handwriting on this device. */
export function openReader(products: readonly Coded[]): Promise<boolean> {
  clearTimeout(closing);
  readers.printed.start();
  const handwriting = readers.written.warm();
  readers.written.post({ type: 'codes', codes: codesToRead(products) });
  return handwriting;
}

/** Lets the reader go a while after the last use: the handwriting one holds about 60 MB. */
export function closeReader(): void {
  clearTimeout(closing);
  closing = setTimeout(() => { readers.printed.stop(); readers.written.stop(); }, KEEP_MS);
}

/** What is on this canvas now: QR and bar codes (`printed`), or handwriting (`written`). */
export function look(canvas: HTMLCanvasElement, kind: LookKind): Promise<Look> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !readers[kind].running || !canvas.width || !canvas.height) return Promise.resolve(NOTHING);
  return readers[kind].look(kind, ctx.getImageData(0, 0, canvas.width, canvas.height));
}
