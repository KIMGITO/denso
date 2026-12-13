// A small square button for a screen's tools (refresh, search), so they don't take a whole row.
import React from 'react';
import { iconButtonClass } from '../website/ui';

export function ToolButton({ label, on, className = '', children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Read out and shown on hover; the button shows only its icon. */
  label: string;
  /** Pressed: the panel it opens is showing. */
  on?: boolean;
}) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} className={`${iconButtonClass} size-10 !px-0 ${on ? 'bg-brand-500/15' : ''} ${className}`} {...rest}>
      {children}
    </button>
  );
}
