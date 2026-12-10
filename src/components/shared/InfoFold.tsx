// src/components/shared/InfoFold.tsx
// A closed-by-default fold for long, low-priority explanations, so they don't push the useful
// parts of a screen down.
import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function InfoFold({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-app-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left text-sm font-medium text-app-text">
        {title}
        <ChevronDown size={16} className={`shrink-0 text-app-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-app-border px-3 py-3 text-sm text-app-text-muted">{children}</div>}
    </div>
  );
}

export default InfoFold;
