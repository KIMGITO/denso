// Payments & Expenses → Expenses → Categories: add, rename and delete the expense categories.
// A category that an expense uses can't be renamed or deleted (the database refuses too,
// 20261231086): each category name is its own account in the books, so changing a used one would
// split its expenses across two names. Turning one off hides it from the Record expense form.
import { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { FormSheet, secondaryBtn } from '../shared/FormSheet';
import { TextInput } from '../shared/Input';
import { Switch } from '../shared/Switch';
import { appDialog } from '../AppDialog';
import { toUserMessage } from '../../utils/userError';
import { ExpenseCategoryRepository } from '../../services/repositories';
import type { ExpenseCategory } from '../../types';

type Toast = (title: string, message: string, image?: string, kind?: 'success' | 'error' | 'info') => void;

export function ExpenseCategoriesSheet({ categories, usedBy, businessId, canAdd, canEdit, canDelete, onToast, onClose }: {
  categories: ExpenseCategory[];
  /** How many expenses each category is on (by id and by name). */
  usedBy: (c: ExpenseCategory) => number;
  businessId: string;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onToast: Toast;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = [...categories].sort((a, b) => a.name.localeCompare(b.name));
  const taken = (name: string, except?: string) =>
    categories.some((c) => c.id !== except && c.name.trim().toLowerCase() === name.trim().toLowerCase());

  const run = async (work: () => Promise<unknown>, failed: string): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch (err) {
      onToast('Not saved', toUserMessage(err, failed), undefined, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const name = draft.trim();
    if (!name) return;
    if (taken(name)) {
      onToast('Already there', `${name} is already a category.`, undefined, 'info');
      return;
    }
    if (await run(() => ExpenseCategoryRepository.add({ name, status: 'Enabled', isCustom: true, businessId }), 'Could not add the category.')) {
      setDraft('');
    }
  };

  const rename = async () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    const was = categories.find((c) => c.id === renaming.id);
    if (!name || !was || name === was.name) {
      setRenaming(null);
      return;
    }
    if (taken(name, renaming.id)) {
      onToast('Already there', `${name} is already a category.`, undefined, 'info');
      return;
    }
    if (await run(() => ExpenseCategoryRepository.update(renaming.id, { name }), 'Could not rename the category.')) setRenaming(null);
  };

  const remove = async (c: ExpenseCategory) => {
    const ok = await appDialog.confirm({ title: `Delete ${c.name}?`, confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    if (await run(() => ExpenseCategoryRepository.delete(c.id), 'Could not delete the category.')) {
      onToast('Deleted', `${c.name} is gone.`, undefined, 'success');
    }
  };

  const inUseNote = (n: number, what: string) =>
    onToast('Still in use', `On ${n} expense${n === 1 ? '' : 's'}, so it can't be ${what}. Turn it off to hide it from new expenses.`, undefined, 'info');

  return (
    <FormSheet
      title="Expense categories"
      subtitle="A category on an expense keeps its name. Turn it off to stop using it."
      onClose={onClose}
      footer={<button type="button" onClick={onClose} className={secondaryBtn}>Done</button>}
    >
      <ul className="rounded-xl border border-app-border divide-y divide-app-border">
        {sorted.map((c) => {
          const used = usedBy(c);
          return (
            <li key={c.id} className="flex items-center gap-1.5 px-2.5 py-2">
              {renaming?.id === c.id ? (
                <form className="flex flex-1 items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
                  <TextInput
                    autoFocus
                    size="sm"
                    className="flex-1 min-w-0"
                    maxLength={60}
                    aria-label={`New name for ${c.name}`}
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(null); }}
                  />
                  <button type="submit" disabled={busy || !renaming.name.trim()} aria-label="Save name" title="Save name" className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-app-bg disabled:opacity-40 cursor-pointer">
                    <Check size={14} />
                  </button>
                  <button type="button" onClick={() => setRenaming(null)} aria-label="Cancel" title="Cancel" className="p-1.5 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer">
                    <X size={14} />
                  </button>
                </form>
              ) : (
                <>
                  <span className={`flex-1 min-w-0 truncate text-xs ${c.status === 'Enabled' ? 'text-app-text' : 'text-app-text-muted line-through'}`}>{c.name}</span>
                  <span className="text-[11px] text-app-text-muted shrink-0">
                    {used === 0 ? 'Not used' : `${used} expense${used === 1 ? '' : 's'}`}
                  </span>
                  {canEdit && (
                    <Switch
                      checked={c.status === 'Enabled'}
                      disabled={busy}
                      onChange={(on: boolean) => void run(() => ExpenseCategoryRepository.update(c.id, { status: on ? 'Enabled' : 'Disabled' }), 'Could not change the category.')}
                      ariaLabel={`${c.name} on the Record expense form`}
                    />
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => (used ? inUseNote(used, 'renamed') : setRenaming({ id: c.id, name: c.name }))}
                      aria-label={`Rename ${c.name}`}
                      title={used ? 'Used on expenses' : 'Rename'}
                      className={`p-1.5 rounded-lg hover:bg-app-bg disabled:opacity-40 cursor-pointer ${used ? 'text-slate-300 dark:text-slate-600' : 'text-app-text-muted'}`}
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => (used ? inUseNote(used, 'deleted') : void remove(c))}
                      aria-label={`Delete ${c.name}`}
                      title={used ? 'Used on expenses' : 'Delete'}
                      className={`p-1.5 rounded-lg hover:bg-app-bg disabled:opacity-40 cursor-pointer ${used ? 'text-slate-300 dark:text-slate-600' : 'text-app-text-muted hover:text-red-500'}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
        {sorted.length === 0 && <li className="px-3 py-4 text-xs text-app-text-muted text-center">No categories yet.</li>}
      </ul>
      {canAdd && (
        <form className="flex items-center gap-1.5 mt-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <TextInput
            size="sm"
            className="flex-1 min-w-0"
            maxLength={60}
            placeholder="New category, e.g. Fuel"
            aria-label="New category name"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" disabled={busy || !draft.trim()} className={`${secondaryBtn} shrink-0`}>
            <Plus size={14} /> Add
          </button>
        </form>
      )}
    </FormSheet>
  );
}
