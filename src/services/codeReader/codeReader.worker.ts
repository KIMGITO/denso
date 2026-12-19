// src/services/codeReader/codeReader.worker.ts
// Reads one camera picture off the main thread: QR and bar codes (ZXing), or handwriting (two
// small models made by scripts/models/build_code_reader.py, see textLines.ts and
// utils/writtenCode.ts). The app runs two of these (services/codeCamera.ts), one for each, so a
// bar code never waits behind a slow handwriting read. Everything ships inside the app: free,
// offline, nothing is sent.
import * as ort from 'onnxruntime-web/wasm';
import ortLoaderUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { matchCodes, plainText, type CodeMatch } from '../../utils/writtenCode';
import findTextUrl from './find-text.onnx?url';
import readTextUrl from './read-text.onnx?url';
import { finderInput, readerInput, textBoxes, type Picture, type TextBox } from './textLines';

export type ToReader =
  | { type: 'codes'; codes: { code: string; made: boolean }[] }
  /** Loads the handwriting models now, so the first written look doesn't wait for them. */
  | { type: 'warm' }
  | { type: 'look'; id: number; kind: 'printed' | 'written'; picture: Picture };

/** Everything in one picture. */
export interface Look {
  printed: { text: string; box: TextBox }[];
  written: { text: string; matches: CodeMatch[]; box: TextBox }[];
}
export type FromReader =
  | { type: 'ready'; handwriting: boolean }
  | { type: 'look'; id: number; look: Look };

const send = (message: FromReader) => (self as unknown as { postMessage: (m: FromReader) => void }).postMessage(message);

// Longer side of the picture the finder works on. 320 found as much handwriting as 640 in the
// tests and is four times as fast.
const FINDER_SIZE = 320;
const MOST_LINES = 8;

interface Models { find: ort.InferenceSession; read: ort.InferenceSession }

async function loadModels(): Promise<Models | null> {
  try {
    ort.env.wasm.wasmPaths = { mjs: ortLoaderUrl, wasm: ortWasmUrl };
    // Threads need cross-origin isolation, which the app doesn't have.
    ort.env.wasm.numThreads = 1;
    const open = (url: string) => ort.InferenceSession.create(url, { executionProviders: ['wasm'] });
    const find = await open(findTextUrl);
    return { find, read: await open(readTextUrl) };
  } catch (err) {
    console.warn('Handwriting reader did not start', err);
    return null;
  }
}

prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? zxingWasmUrl : prefix + path) } });
/** Only the handwriting worker loads the models (about 60 MB once running). */
let models: Promise<Models | null> | null = null;
const loaded = () => (models ??= loadModels());

let codes: { code: string; made: boolean }[] = [];

async function run(session: ort.InferenceSession, input: { data: Float32Array; width: number; height: number }): Promise<ort.Tensor> {
  const tensor = new ort.Tensor('float32', input.data, [1, 3, input.height, input.width]);
  const out = await session.run({ [session.inputNames[0]]: tensor });
  return out[session.outputNames[0]];
}

async function printedCodes(picture: Picture): Promise<Look['printed']> {
  const found = await readBarcodes(new ImageData(picture.data as Uint8ClampedArray<ArrayBuffer>, picture.width, picture.height), {
    formats: ['QRCode', 'Code128', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code39'],
    // Turned and colour-swapped passes made each look about 20 times slower (1.6 s on a busy
    // picture) and read no more codes in the tests: the code is held level in the box.
    tryHarder: true,
    tryRotate: false,
    tryInvert: false,
    maxNumberOfSymbols: MOST_LINES,
  });
  return found.filter((f) => f.isValid && f.text).map(({ text, position }) => {
    const corners = [position.topLeft, position.topRight, position.bottomRight, position.bottomLeft];
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { text, box: { cx: (left + right) / 2, cy: (top + bottom) / 2, w: right - left, h: Math.max(bottom - top, 12), angle: 0 } };
  });
}

async function writtenLines(picture: Picture, { find, read }: Models): Promise<Look['written']> {
  const input = finderInput(picture, FINDER_SIZE);
  const map = await run(find, input);
  const boxes = textBoxes(map.data as Float32Array, input.width, input.height, picture, MOST_LINES);
  const lines: Look['written'] = [];
  for (const box of boxes) {
    // One line at a time: the reader has a single thread anyway.
    // eslint-disable-next-line no-await-in-loop
    const out = await run(read, readerInput(picture, box));
    const reading = { steps: out.dims[1], probs: out.data as Float32Array };
    lines.push({ text: plainText(reading), matches: matchCodes(reading, codes), box });
  }
  return lines;
}

self.addEventListener('message', async ({ data }: MessageEvent<ToReader>) => {
  if (data.type === 'codes') {
    codes = data.codes;
    return;
  }
  if (data.type === 'warm') {
    send({ type: 'ready', handwriting: !!(await loaded()) });
    return;
  }
  const look: Look = { printed: [], written: [] };
  try {
    if (data.kind === 'printed') look.printed = await printedCodes(data.picture);
    else {
      const ready = await loaded();
      if (ready) look.written = await writtenLines(data.picture, ready);
    }
  } catch (err) {
    console.warn('Could not read the picture', err);
  }
  send({ type: 'look', id: data.id, look });
});
