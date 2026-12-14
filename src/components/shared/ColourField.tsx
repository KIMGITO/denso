// src/components/shared/ColourField.tsx
// A colour: pick it or type its code (#1f6feb). Used by Business > Settings and Website > Brand.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { isHex } from '../../../website/src/engine/color';
import { Field, TextInput } from './Input';

export function ColourField({ label, hint, value, onChange, clearable = true }: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (v: string | null) => void;
  /** False when the colour must always be set. */
  clearable?: boolean;
}) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <Field label={label} hint={hint} error={text && !isHex(text) ? 'Write colours like #1f6feb.' : undefined} group>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: pick`}
          value={value && isHex(value) ? value : '#ffffff'}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-app-border bg-app-bg p-1"
        />
        <TextInput
          aria-label={`${label}: code`}
          value={text}
          placeholder="Not set"
          onChange={(e) => {
            setText(e.target.value);
            if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
            if (clearable && !e.target.value.trim()) onChange(null);
          }}
          className="min-w-0 flex-1"
          inputClassName="font-mono"
        />
        {clearable && value ? (
          <button type="button" onClick={() => onChange(null)} aria-label={`Clear ${label}`}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-app-text-muted ring-1 ring-app-border hover:text-app-text">
            <Trash2 size={15} />
          </button>
        ) : null}
      </div>
    </Field>
  );
}
