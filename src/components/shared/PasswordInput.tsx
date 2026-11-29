// src/components/shared/PasswordInput.tsx
// A password box: the app's text box (same height, border and focus ring as every field) with a
// show/hide button big enough to tap. Sign-in screens get their light colours from .light-scope.
import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Field, TextInput } from './Input';

interface PasswordInputProps {
  readonly label?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  /** Adds "(required)" nowhere: kept for older callers; every password box is required. */
  readonly required?: boolean;
  /** Kept for older callers: the colours follow the screen (light on sign-in, theme in the app). */
  readonly variant?: 'auth' | 'app';
  readonly autoComplete?: string;
  /** Help under the box, e.g. the password rule. */
  readonly hint?: React.ReactNode;
  readonly invalid?: boolean;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  label = 'Password',
  value,
  onChange,
  placeholder = '',
  autoComplete = 'new-password',
  hint,
  invalid,
}) => {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <TextInput
        type={shown ? 'text' : 'password'}
        icon={<Lock aria-hidden />}
        placeholder={placeholder}
        value={value}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        invalid={invalid}
        onChange={(e) => onChange(e.target.value)}
        suffix={
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            className="-mr-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-app-text-muted hover:text-app-text"
            aria-label={shown ? 'Hide password' : 'Show password'}
          >
            {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
        }
      />
    </Field>
  );
};

export default PasswordInput;
