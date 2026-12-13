// src/core/native/FileService.ts
// The one way the app saves a file for a person: receipts, invoices, exports, QR pictures,
// attachments. It writes to the device's Downloads, then opens SavedFileSheet, which says where
// the file is and offers WhatsApp, Share, Open and Show in folder. Never save a file another way.
import { registerPlugin } from '@capacitor/core';
import { useSavedFileStore, type SavedFile } from '../../stores/savedFileStore';
import { AppError } from '../../utils/userError';
import { nativePlatformService } from './NativePlatformService';

interface SavedFilesPlugin {
  save(options: { name: string; mime: string; data: string }): Promise<{ uri: string }>;
  open(options: { uri: string; mime: string }): Promise<void>;
  share(options: { uri: string; mime: string; text?: string; whatsapp?: boolean }): Promise<void>;
  showFolder(): Promise<void>;
}
/** android/app/src/main/java/com/kaykays/app/SavedFilesPlugin.java */
const SavedFiles = registerPlugin<SavedFilesPlugin>('SavedFiles');

type Invoke = (cmd: string, args?: unknown, options?: { headers: Record<string, string> }) => Promise<unknown>;
const tauriInvoke = (): Invoke | undefined => (window as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke;

const NAME_MAX = 120;
const KEEP_URL_MS = 60_000;
/** Bigger files go through the browser's own download: they don't fit in a phone's memory. */
const MAX_FETCH_BYTES = 50 * 1024 * 1024;

/** A name every system accepts (the computer app refuses anything else). */
export function safeFileName(name: string): string {
  // Runs of anything but letters, digits, dot, dash and underscore: "INV/21 A.pdf" -> "INV-21-A.pdf".
  const clean = name.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
  if (clean.length <= NAME_MAX) return clean || 'file';
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : '';
  return clean.slice(0, NAME_MAX - ext.length) + ext;
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });

function browserDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_URL_MS);
}

/** Saves a file to Downloads and opens the sheet that says where it is. */
export async function saveToDevice(blob: Blob, fileName: string, extra: Pick<SavedFile, 'text' | 'phone'> = {}): Promise<SavedFile> {
  const name = safeFileName(fileName);
  const invoke = tauriInvoke();
  let saved: SavedFile;
  if (nativePlatformService.isAndroid()) {
    const { uri } = await SavedFiles.save({ name, mime: blob.type || 'application/octet-stream', data: await toBase64(blob) });
    saved = { ...extra, name, blob, uri, where: 'Downloads' };
  } else if (invoke) {
    const path = String(await invoke('save_download', new Uint8Array(await blob.arrayBuffer()), { headers: { 'x-file-name': name } }));
    // The computer app never writes over a file, so the name may have gained a number.
    saved = { ...extra, name: path.split(/[\\/]/).pop() || name, blob, where: path };
  } else {
    browserDownload(blob, name);
    saved = { ...extra, name, blob, where: "Your browser's downloads" };
  }
  useSavedFileStore.getState().show(saved);
  return saved;
}

/**
 * Fetches a file from a signed link and saves it. A file too big to hold in memory is handed to
 * the browser instead; returns false then, as the app can't know where the browser puts it.
 */
export async function saveFromLink(url: string, fileName: string, bytes?: number | null): Promise<boolean> {
  if ((bytes ?? 0) > MAX_FETCH_BYTES) {
    const invoke = tauriInvoke();
    if (invoke) await invoke('open_url', { url });
    else window.open(url, '_blank', 'noopener');
    return false;
  }
  const res = await fetch(url);
  if (!res.ok) throw new AppError('The file could not be downloaded. Please try again.');
  await saveToDevice(await res.blob(), fileName);
  return true;
}

const VIEWABLE = /^(application\/pdf|image\/(png|jpe?g|webp|gif)|text\/plain)\b/;
const asFile = (f: SavedFile) => new File([f.blob], f.name, { type: f.blob.type });
const canWebShare = (f: SavedFile) => {
  try {
    return navigator.canShare?.({ files: [asFile(f)] }) ?? false;
  } catch {
    return false;
  }
};

/** What the sheet can offer here: a browser can't open folders, and can only show some files. */
export function savedFileActions(f: SavedFile): { share: boolean; open: boolean; folder: boolean } {
  const app = !!f.uri || !!tauriInvoke();
  return { share: !!f.uri || canWebShare(f), open: app || VIEWABLE.test(f.blob.type), folder: app };
}

async function webShare(f: SavedFile): Promise<void> {
  try {
    await navigator.share({ files: [asFile(f)], text: f.text });
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') throw err;
  }
}

export async function shareSavedFile(f: SavedFile): Promise<void> {
  if (f.uri) await SavedFiles.share({ uri: f.uri, mime: f.blob.type, text: f.text });
  else await webShare(f);
}

/**
 * Phone: WhatsApp with the file attached. Computer: WhatsApp takes no file from another program, so
 * the chat opens with the message and the person attaches the file. Returns false in that case.
 */
export async function whatsappSavedFile(f: SavedFile): Promise<boolean> {
  if (f.uri) {
    await SavedFiles.share({ uri: f.uri, mime: f.blob.type, text: f.text, whatsapp: true });
    return true;
  }
  // A phone's browser: its share menu is the only way to hand WhatsApp the file itself.
  if (!tauriInvoke() && window.matchMedia('(pointer: coarse)').matches && canWebShare(f)) {
    await webShare(f);
    return true;
  }
  const { ReceiptShareService } = await import('../../services/receipt/ReceiptShareService');
  if (!(await ReceiptShareService.shareTextViaWhatsApp(f.phone ?? '', f.text ?? ''))) throw new AppError('WhatsApp did not open.');
  return false;
}

export async function openSavedFile(f: SavedFile): Promise<void> {
  const invoke = tauriInvoke();
  if (f.uri) await SavedFiles.open({ uri: f.uri, mime: f.blob.type });
  else if (invoke) await invoke('show_download', { fileName: f.name, inFolder: false });
  else {
    const url = URL.createObjectURL(f.blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), KEEP_URL_MS);
  }
}

export async function showSavedFileInFolder(f: SavedFile): Promise<void> {
  if (f.uri) await SavedFiles.showFolder();
  else await tauriInvoke()?.('show_download', { fileName: f.name, inFolder: true });
}
