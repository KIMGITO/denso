// src/components/shared/PersonNameFields.tsx
// The two name boxes every form uses for a person: First name (required) and Last name
// (optional), side by side on wider screens. See src/utils/personName.ts.
//
//   <PersonNameFields value={n} onChange={setN} error={err} />

import React from 'react';
import { Field, TextInput } from './Input';
import type { PersonName } from '../../utils/personName';

export function PersonNameFields({ value, onChange, error, firstLabel = 'First name', lastLabel = 'Last name (optional)', autoFocus, disabled, size, capitalise = true }: {
  value: PersonName;
  onChange: (next: PersonName) => void;
  /** Shown under the first name box. */
  error?: React.ReactNode;
  firstLabel?: string;
  lastLabel?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  size?: 'md' | 'sm';
  /** Ask phone keyboards to start each word with a capital. */
  capitalise?: boolean;
}) {
  const cap = capitalise ? 'words' : 'off';
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label={firstLabel} error={error}>
        <TextInput
          value={value.firstName}
          onChange={(e) => onChange({ ...value, firstName: e.target.value })}
          autoComplete="given-name"
          autoCapitalize={cap}
          autoFocus={autoFocus}
          disabled={disabled}
          size={size}
          invalid={!!error}
          maxLength={60}
        />
      </Field>
      <Field label={lastLabel}>
        <TextInput
          value={value.lastName}
          onChange={(e) => onChange({ ...value, lastName: e.target.value })}
          autoComplete="family-name"
          autoCapitalize={cap}
          disabled={disabled}
          size={size}
          maxLength={60}
        />
      </Field>
    </div>
  );
}
