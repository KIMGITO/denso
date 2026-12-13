// src/components/shared/SavedFileSheet.tsx
// Opens after every download: what was saved, where it is, and what to do with it next
// (WhatsApp, Share, Open, Show in folder). Mounted once in App; saveToDevice opens it.
import { useEffect, useState, type ReactNode } from 'react';
import { Check, ExternalLink, FileSpreadsheet, FileText, FolderOpen, MessageCircle, Share2 } from 'lucide-react';
import {
  openSavedFile, savedFileActions, shareSavedFile, showSavedFileInFolder, whatsappSavedFile,
} from '../../core/native/FileService';
import { useSavedFileStore, type SavedFile } from '../../stores/savedFileStore';
import { toUserMessage } from '../../utils/userError';
import { FormSheet, primaryBtn } from './FormSheet';

const tile = 'flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl bg-app-bg px-2 py-3 text-xs font-semibold text-app-text ring-1 ring-app-border hover:bg-app-border/40 disabled:opacity-50 cursor-pointer';

/** The picture itself, or an icon for the kind of file. */
function Preview({ file }: { file: SavedFile }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.blob.type.startsWith('image/')) return undefined;
    const u = URL.createObjectURL(file.blob);
    setUrl(u);
    return () => { setUrl(null); URL.revokeObjectURL(u); };
  }, [file]);
  if (url) return <img src={url} alt="" className="size-14 shrink-0 rounded-xl object-cover ring-1 ring-app-border" />;
  const Icon = /sheet|excel|csv/.test(file.blob.type) ? FileSpreadsheet : FileText;
  return <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><Icon size={24} aria-hidden /></span>;
}

function Sheet({ file, onClose }: { file: SavedFile; onClose: () => void }) {
  const can = savedFileActions(file);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  // Keys belong to this sheet while it is open, not to the receipt or till behind it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== 'Escape' && e.key.length !== 1) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      await task();
    } catch (err) {
      setNote({ text: toUserMessage(err, 'That did not work. Please try again.'), bad: true });
    }
    setBusy(false);
  };
  const whatsapp = () => run(async () => {
    if (!(await whatsappSavedFile(file))) setNote({ text: `WhatsApp opened. Attach ${file.name} from your downloads.` });
  });
  const action = (label: string, icon: ReactNode, onClick: () => void) => (
    <button type="button" className={tile} disabled={busy} onClick={onClick}>{icon}{label}</button>
  );

  return (
    <FormSheet
      top
      title="Saved"
      onClose={onClose}
      footer={<button type="button" autoFocus className={primaryBtn} onClick={onClose}><Check size={15} aria-hidden /> Done</button>}
    >
      <div className="flex items-center gap-3">
        <Preview file={file} />
        <div className="min-w-0 flex-1">
          <p className="break-all text-sm font-semibold">{file.name}</p>
          <p className="break-all text-xs text-app-text-muted">In: {file.where}</p>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
        {action('WhatsApp', <MessageCircle size={20} className="text-[#25D366]" aria-hidden />, () => void whatsapp())}
        {can.share ? action('Share', <Share2 size={20} aria-hidden />, () => void run(() => shareSavedFile(file))) : null}
        {can.open ? action('Open', <ExternalLink size={20} aria-hidden />, () => void run(() => openSavedFile(file))) : null}
        {can.folder ? action('Show in folder', <FolderOpen size={20} aria-hidden />, () => void run(() => showSavedFileInFolder(file))) : null}
      </div>
      {can.folder ? null : (
        <p className="text-xs text-app-text-muted">To find it later, open Downloads in your browser's menu.</p>
      )}
      {note ? <p role="status" className={`text-xs font-semibold ${note.bad ? 'text-red-600' : 'text-app-text'}`}>{note.text}</p> : null}
    </FormSheet>
  );
}

export default function SavedFileSheet() {
  const file = useSavedFileStore((s) => s.file);
  const close = useSavedFileStore((s) => s.close);
  return file ? <Sheet key={`${file.name}${file.where}`} file={file} onClose={close} /> : null;
}
