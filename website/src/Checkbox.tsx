import type { ReactNode } from 'react';
import { useId } from 'react';
import { Check } from 'lucide-react';

/**
 * The website's version of the app's Checkbox: a ticked box with a label and an optional line
 * below it. Used instead of a raw <input type="checkbox"> on the website.
 */
export function Checkbox({ checked, onChange, label, description, disabled = false, className = '' }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`flex min-h-11 items-start gap-3 ${className}`}>
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ember)] focus-visible:ring-offset-2 ${
          checked ? 'border-[var(--color-ember)] bg-[var(--color-ember)] text-white' : 'border-line bg-white text-transparent'
        } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-[var(--color-ember)]'}`}
      >
        <Check size={13} strokeWidth={3} aria-hidden />
      </button>
      <div className="min-w-0">
        <label id={`${id}-label`} htmlFor={id} className={`block font-medium ${disabled ? '' : 'cursor-pointer'}`}>{label}</label>
        {description && <span id={`${id}-desc`} className="block text-muted">{description}</span>}
      </div>
    </div>
  );
}

export default Checkbox;
