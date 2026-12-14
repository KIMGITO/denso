// src/services/codeCamera.ts
// Finds product codes in a camera frame: QR codes everywhere, bar codes where the browser can
// read them, and codes written on paper in the Android app (TextReaderPlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';
import jsQR from 'jsqr';

interface TextReaderPlugin {
  read(options: { image: string }): Promise<{ lines: string[] }>;
}
const TextReader = registerPlugin<TextReaderPlugin>('TextReader');

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BarcodeDetectorClass = new (opts: { formats: string[] }) => BarcodeDetectorLike;

/** Whether this device can read a code written on paper. */
export const canReadPaper = (): boolean =>
  Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('TextReader');

let detector: BarcodeDetectorLike | null | undefined;
function barcodes(): BarcodeDetectorLike | null {
  if (detector !== undefined) return detector;
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
  try {
    detector = Detector ? new Detector({ formats: ['qr_code', 'code_128', 'ean_13', 'ean_8', 'upc_a', 'code_39'] }) : null;
  } catch {
    detector = null;
  }
  return detector;
}

/** The frame on a canvas, scaled so its longer side is at most `max` pixels. */
function grab(video: HTMLVideoElement, canvas: HTMLCanvasElement, max: number): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.readyState < 2 || !video.videoWidth) return null;
  const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return ctx;
}

/** Printed codes (QR, bar code) in view now. */
export async function printedCodes(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<string[]> {
  const ctx = grab(video, canvas, 1000);
  if (!ctx) return [];
  const found = await barcodes()?.detect(canvas).catch(() => []);
  if (found?.length) return found.map((f) => f.rawValue);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const qr = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
  return qr?.data ? [qr.data] : [];
}

/** Lines of writing in view now. Empty when nothing was read. */
export async function writtenLines(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<string[]> {
  if (!canReadPaper() || !grab(video, canvas, 1280)) return [];
  try {
    return (await TextReader.read({ image: canvas.toDataURL('image/jpeg', 0.85) })).lines;
  } catch {
    return [];
  }
}
