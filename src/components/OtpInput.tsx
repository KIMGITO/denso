// src/components/OtpInput.tsx
// One box per character of a code: 6 boxes for an email code (numbers), 8 for a business code
// (letters and numbers, shown as two groups of 4: ABCD-EFGH). The boxes share the row, so 8 fit a
// 360px phone. Typing moves on, Backspace moves back, and pasting (or a keyboard that fills
// several boxes at once, like SMS/email autofill) spreads the code over the boxes.
import React, { useEffect, useRef, useState } from 'react';
import { Clipboard, ClipboardCheck } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

interface OtpInputProps {
  readonly length?: number;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Called once every box is filled. */
  readonly onComplete?: (value: string) => void;
  readonly disabled?: boolean;
  /** Letters and numbers (business codes); otherwise numbers only. */
  readonly alphanumeric?: boolean;
  /** Draws a gap after this many boxes (4 for ABCD-EFGH). */
  readonly groupAfter?: number;
  /** Red boxes, after a wrong code. */
  readonly invalid?: boolean;
  /** Read out by screen readers, e.g. "Join code". */
  readonly label?: string;
  /** Focus the first empty box when shown. */
  readonly autoFocus?: boolean;
}

// Not a digit: "12a3" -> "123". https://regex101.com/?regex=%5B%5E0-9%5D&flags=g&testString=12a3
const NOT_DIGIT = /[^0-9]/g;
// Not a letter or number: "ab-12" -> "ab12". https://regex101.com/?regex=%5B%5EA-Za-z0-9%5D&flags=g&testString=ab-12
const NOT_ALNUM = /[^A-Za-z0-9]/g;
// The old "INV-" prefix: matches "INV-AB12", rejects "AB12". https://regex101.com/?regex=%5E%5Cs*INV-&flags=i&testString=INV-AB12%0AAB12
const OLD_PREFIX = /^\s*INV-/i;
const FOCUS_DELAY_MS = 80;
/** Email codes (confirm email, reset password) are 6 digits. */
const EMAIL_CODE_LENGTH = 6;
const BOX_BORDER = { invalid: 'border-red-500', filled: 'border-app-text/25', empty: 'border-app-border' } as const;
const NOTE_MS = 2500;

export function OtpInput({
  length = EMAIL_CODE_LENGTH,
  value,
  onChange,
  onComplete,
  disabled = false,
  alphanumeric = false,
  groupAfter,
  invalid = false,
  label = 'Code',
  autoFocus = true,
}: OtpInputProps): React.JSX.Element {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const isNative = Capacitor.isNativePlatform();

  const clean = (text: string): string => {
    const t = text.replace(OLD_PREFIX, '');
    return alphanumeric ? t.replace(NOT_ALNUM, '').toUpperCase() : t.replace(NOT_DIGIT, '');
  };
  const chars = Array.from({ length }, (_, i) => value[i] ?? '');
  const boxBorder = (ch: string): string => {
    if (invalid) return BOX_BORDER.invalid;
    return ch ? BOX_BORDER.filled : BOX_BORDER.empty;
  };
  const focusBox = (i: number): void => boxes.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  useEffect(() => {
    if (!autoFocus || disabled) return undefined;
    const t = window.setTimeout(() => focusBox(Math.min(value.length, length - 1)), FOCUS_DELAY_MS);
    return () => window.clearTimeout(t);
    // Only when shown or re-enabled, not on every key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, autoFocus]);

  // A wrong code is cleared by the screen: start again from the first box.
  useEffect(() => {
    if (value === '' && !disabled && autoFocus) focusBox(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (next: string): void => {
    const v = next.slice(0, length);
    onChange(v);
    if (v.length === length) onComplete?.(v);
  };

  /** Puts text into the boxes from box `from`, e.g. a pasted or auto-filled code. */
  const fillFrom = (from: number, text: string): void => {
    const add = clean(text);
    if (!add) return;
    // A whole code pasted anywhere replaces what was there.
    const start = add.length >= length ? 0 : from;
    // Boxes fill left to right with no gaps, so the value is always the filled boxes in order.
    // One character typed over a filled box replaces just that box.
    const at = Math.min(start, value.length);
    const keep = add.length === 1 && at < value.length ? value.slice(at + 1) : '';
    const next = (value.slice(0, at) + add + keep).slice(0, length);
    commit(next);
    focusBox(at + add.length);
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const at = chars[i] ? i : i - 1;
      if (at < 0) return;
      onChange(value.slice(0, at) + value.slice(at + 1));
      focusBox(at);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(i + 1);
    }
  };

  const pasteFromClipboard = async (): Promise<void> => {
    try {
      let text = '';
      if (isNative) {
        const { Clipboard: CapClipboard } = await import('@capacitor/clipboard');
        text = (await CapClipboard.read()).value ?? '';
      } else {
        text = await navigator.clipboard.readText();
      }
      if (!clean(text)) {
        setNote({ tone: 'err', text: 'The copied text is not a code.' });
      } else {
        fillFrom(0, text);
        setNote({ tone: 'ok', text: 'Pasted' });
      }
    } catch {
      setNote({ tone: 'err', text: 'Could not read what you copied. Long-press a box to paste.' });
    }
    window.setTimeout(() => setNote(null), NOTE_MS);
  };

  return (
    <div className="w-full">
      <div className="flex w-full items-center justify-center gap-1.5 sm:gap-2" role="group" aria-label={label}>
        {chars.map((ch, i) => (
          <React.Fragment key={i}>
            {groupAfter && i === groupAfter && (
              <span className="shrink-0 w-2 sm:w-3 h-0.5 rounded-full bg-app-text-muted/40" aria-hidden />
            )}
            <input
              ref={(el) => {
                boxes.current[i] = el;
              }}
              type="text"
              inputMode={alphanumeric ? 'text' : 'numeric'}
              autoCapitalize={alphanumeric ? 'characters' : 'off'}
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              autoCorrect="off"
              spellCheck={false}
              value={ch}
              disabled={disabled}
              aria-label={`${label}, character ${i + 1} of ${length}`}
              aria-invalid={invalid || undefined}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const typed = e.target.value;
                if (!typed) return;
                // One key adds one character; autofill or a keyboard paste brings several.
                fillFrom(i, typed.length > 1 && typed.startsWith(ch) ? typed.slice(ch.length) : typed);
              }}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={(e) => {
                e.preventDefault();
                fillFrom(i, e.clipboardData.getData('text'));
              }}
              className={`min-w-0 flex-1 max-w-12 h-14 sm:h-[3.75rem] rounded-xl border-[1.5px] bg-app-card text-center font-mono text-xl sm:text-2xl font-semibold text-app-text outline-none transition-colors disabled:opacity-50 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/25 ${boxBorder(ch)}`}
            />
          </React.Fragment>
        ))}
      </div>
      {isNative && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => void pasteFromClipboard()}
            disabled={disabled}
            className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-app-text-muted hover:text-app-text disabled:opacity-50"
          >
            {note?.tone === 'ok' ? <ClipboardCheck size={16} className="text-emerald-600" aria-hidden /> : <Clipboard size={16} aria-hidden />}
            Paste code
          </button>
        </div>
      )}
      {note?.tone === 'err' && <p className="mt-2 text-center text-sm text-red-600" role="alert">{note.text}</p>}
    </div>
  );
}

export default OtpInput;
