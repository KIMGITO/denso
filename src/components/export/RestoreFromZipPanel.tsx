// src/components/export/RestoreFromZipPanel.tsx
// Settings > Export data > Bring back from a ZIP (20261231079): pick a full export ZIP, tick the kinds,
// Check shows what is missing or changed, Bring back puts them back. The database decides what may be
// written (export.data plus the kind's edit permission, own branches only, never money or stock).
import { useRef, useState } from 'react';
import { ArchiveRestore, FileUp } from 'lucide-react';
import { Checkbox } from '../shared/Checkbox';
import { Loader } from '../shared/Loader';
import { appDialog } from '../AppDialog';
import {
  RESTORE_KINDS, readExportZip, restoreKind, type CsvRow, type RestoreCounts, type RestoreKind,
} from '../../services/restoreFromExport';

type Found = Partial<Record<RestoreKind, CsvRow[]>>;
type Results = Partial<Record<RestoreKind, RestoreCounts>>;

const labelOf = (kind: RestoreKind) => RESTORE_KINDS.find((k) => k.kind === kind)?.label ?? kind;

function checkLine(c: RestoreCounts): string {
  const cols = Object.entries(c.changed_columns).map(([col, n]) => `${col.split('_').join(' ')} ${n}`).join(', ');
  const parts = [
    `${c.missing} missing`,
    `${c.changed} changed${cols ? ` (${cols})` : ''}`,
    c.other_branch > 0 ? `${c.other_branch} from another branch or company, skipped` : '',
    c.erased > 0 ? `${c.erased} erased, skipped` : '',
  ];
  return parts.filter(Boolean).join(', ');
}
const doneLine = (c: RestoreCounts) => `${c.inserted} added back, ${c.updated} put back`;

export default function RestoreFromZipPanel({ businessId }: { businessId: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [found, setFound] = useState<Found>({});
  const [ticked, setTicked] = useState<Set<RestoreKind>>(new Set());
  const [checked, setChecked] = useState<Results | null>(null);
  const [done, setDone] = useState<Results | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const kinds = RESTORE_KINDS.map((k) => k.kind).filter((k) => found[k] && ticked.has(k));
  const toBringBack = checked ? kinds.reduce((n, k) => n + (checked[k]?.missing ?? 0) + (checked[k]?.changed ?? 0), 0) : 0;

  const pick = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = ''; // the same file can be chosen again
    if (!file) return;
    setError(''); setChecked(null); setDone(null); setFound({});
    try {
      const got = readExportZip(new Uint8Array(await file.arrayBuffer()));
      setFileName(file.name);
      setFound(got);
      setTicked(new Set(Object.keys(got) as RestoreKind[]));
      if (Object.keys(got).length === 0) setError('Nothing in this ZIP can be brought back.');
    } catch (err) {
      setError(err instanceof Error ? err.message : "This isn't a Denso export ZIP.");
    }
  };

  // Kinds one after another, parents first, so links find what they point to.
  const run = async (apply: boolean): Promise<Results> => kinds.reduce<Promise<Results>>(async (prev, kind) => {
    const sum = await prev;
    setBusy(`${labelOf(kind)}…`);
    const counts = await restoreKind(businessId, kind, found[kind] ?? [], apply,
      (n, total) => setBusy(`${labelOf(kind)}: ${n} of ${total}`));
    return { ...sum, [kind]: counts };
  }, Promise.resolve({}));

  const go = async (apply: boolean) => {
    if (apply) {
      const ok = await appDialog.confirm({
        title: `Bring back ${toBringBack} records?`,
        message: 'Missing ones are added back and changed ones put back as they were in the ZIP. You can undo each one from the Audit Log.',
        confirmLabel: 'Bring back',
        cancelLabel: 'Go back',
      });
      if (!ok) return;
    }
    setError('');
    try {
      const results = await run(apply);
      if (apply) { setDone(results); setChecked(null); } else { setChecked(results); setDone(null); }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    }
    setBusy('');
  };

  const kindLine = (kind: RestoreKind): string | undefined => {
    if (done?.[kind]) return doneLine(done[kind]);
    if (checked?.[kind]) return checkLine(checked[kind]);
    return undefined;
  };
  return (
    <div className="bg-app-card border border-app-border rounded-3xl p-5 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="size-10 shrink-0 rounded-2xl bg-app-bg ring-1 ring-app-border flex items-center justify-center">
          <ArchiveRestore className="size-5 text-amber-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-app-text">Bring back from a ZIP</h3>
          <p className="text-xs text-app-text-muted">
            Put back products, customers and other records from a full export. Nothing now in the shop is removed.
            Sales, payments, stock, debts and points are never brought back.
          </p>
        </div>
      </div>

      <input ref={fileRef} type="file" accept=".zip,application/zip" className="hidden"
        onChange={(e) => void pick(e.target.files?.[0])} />
      <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()}
        className="self-start inline-flex items-center gap-2 rounded-xl border border-app-border px-4 py-2.5 text-sm font-semibold text-app-text hover:bg-app-bg disabled:opacity-50">
        <FileUp className="size-4" /> {fileName ? 'Choose another ZIP' : 'Choose ZIP'}
      </button>
      {fileName && <p className="text-xs text-app-text-muted -mt-2">{fileName}</p>}

      {Object.keys(found).length > 0 && (
        <div className="flex flex-col gap-2">
          {RESTORE_KINDS.filter(({ kind }) => found[kind]).map(({ kind, label }) => (
            <Checkbox key={kind} checked={ticked.has(kind)} disabled={!!busy}
              onChange={(on) => {
                setTicked((t) => { const next = new Set(t); if (on) next.add(kind); else next.delete(kind); return next; });
                setChecked(null); setDone(null);
              }}
              label={`${label} (${found[kind]?.length ?? 0})`}
              description={kindLine(kind)} />
          ))}
        </div>
      )}

      {busy && <Loader size="inline" label={busy} />}
      {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
      {checked && toBringBack === 0 && !busy && <p className="text-xs text-app-text-muted">Everything ticked is already as it was in the ZIP.</p>}

      {kinds.length > 0 && (
        <div className="self-end flex gap-2">
          <button type="button" disabled={!!busy} onClick={() => void go(false)}
            className="rounded-xl border border-app-border px-4 py-2.5 text-sm font-semibold text-app-text hover:bg-app-bg disabled:opacity-50">
            Check
          </button>
          <button type="button" disabled={!!busy || toBringBack === 0} onClick={() => void go(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-4 py-2.5 text-sm font-bold disabled:opacity-50">
            <ArchiveRestore className="size-4" /> Bring back
          </button>
        </div>
      )}
    </div>
  );
}
