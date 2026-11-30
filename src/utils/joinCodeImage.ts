// src/utils/joinCodeImage.ts
// The join code as one picture (code + QR + how to use it) that can be saved or shared on
// WhatsApp. The person joining scans the QR from the picture, or types the code.
import QRCode from 'qrcode';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { nativePlatformService } from '../core/native/NativePlatformService';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A 1080 x 1350 PNG of the join code. */
export async function joinCodeImage(opts: {
  code: string;
  qrText: string;
  businessName: string;
  until: string;
}): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const font = (size: number, weight = 600) => `${weight} ${size}px Poppins, "Segoe UI", Roboto, Arial, sans-serif`;

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 60, 60, W - 120, H - 120, 48);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = font(36, 500);
  ctx.fillText('You are invited to join', W / 2, 170);
  ctx.fillStyle = '#0f172a';
  ctx.font = font(60, 700);
  let name = opts.businessName || 'our team';
  while (ctx.measureText(name).width > W - 220 && name.length > 4) name = name.slice(0, -2);
  if (name !== (opts.businessName || 'our team')) name = name.trimEnd() + '…';
  ctx.fillText(name, W / 2, 250);

  const qrSize = 560;
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, opts.qrText, { margin: 1, width: qrSize, errorCorrectionLevel: 'M' });
  ctx.drawImage(qr, (W - qrSize) / 2, 300, qrSize, qrSize);

  ctx.fillStyle = '#64748b';
  ctx.font = font(34, 500);
  ctx.fillText('Join code', W / 2, 950);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 110px "JetBrains Mono", Consolas, "Courier New", monospace`;
  ctx.fillText(`${opts.code.slice(0, 4)}-${opts.code.slice(4)}`, W / 2, 1060);

  ctx.fillStyle = '#475569';
  ctx.font = font(30, 400);
  ctx.fillText('Open the app, tap Join, then scan', W / 2, 1140);
  ctx.fillText('this picture or type the code. Works once.', W / 2, 1182);
  ctx.fillStyle = '#b45309';
  ctx.font = font(30, 600);
  ctx.fillText(`Works until ${opts.until}`, W / 2, 1240);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture'))), 'image/png'),
  );
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export type PictureResult = { status: 'shared' | 'cancelled' } | { status: 'saved'; where: string };

/** Saves the picture as a file without any share sheet. Returns where it went. */
async function savePicture(blob: Blob, fileName: string): Promise<string> {
  if (nativePlatformService.isNative()) {
    // Documents/ needs no storage permission for files the app creates (Android 11+).
    await Filesystem.writeFile({
      path: fileName,
      data: await toBase64(blob),
      directory: Directory.Documents,
      recursive: true,
    });
    return `Documents/${fileName}`;
  }
  const tauri = (window as any).__TAURI__;
  if (tauri?.core?.invoke) {
    const data = Array.from(new Uint8Array(await blob.arrayBuffer()));
    return (await tauri.core.invoke('save_download', { fileName, data })) as string;
  }
  download(blob, fileName);
  return 'Downloads';
}

/** share: share sheet (WhatsApp, etc.). save: writes the PNG straight to a folder, no share sheet. */
export async function sharePicture(blob: Blob, fileName: string, mode: 'share' | 'save', text?: string): Promise<PictureResult> {
  if (mode === 'save') return { status: 'saved', where: await savePicture(blob, fileName) };
  if (nativePlatformService.isNative()) {
    const written = await Filesystem.writeFile({ path: fileName, data: await toBase64(blob), directory: Directory.Cache });
    try {
      await Share.share({ title: fileName, text, files: [written.uri], dialogTitle: 'Share join code' });
      return { status: 'shared' };
    } catch (err: any) {
      if (/cancel/i.test(String(err?.message))) return { status: 'cancelled' };
      throw err;
    }
  }
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return { status: 'shared' };
    } catch (err: any) {
      if (err?.name === 'AbortError') return { status: 'cancelled' };
      throw err;
    }
  }
  // No share sheet here (most desktops): save it instead and say where.
  return { status: 'saved', where: await savePicture(blob, fileName) };
}
