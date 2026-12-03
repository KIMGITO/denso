// A link to one of the public legal pages. Opens in the browser on every platform (the desktop
// and phone apps hand it to the system browser through openExternalUrl).
import type { ReactNode } from 'react';
import { ReceiptShareService } from '../../services/receipt/ReceiptShareService';
import { LEGAL_LINKS } from '../../utils/legalLinks';

export function LegalLink({ page, className, children }: { page: keyof typeof LEGAL_LINKS; className?: string; children?: ReactNode }) {
  const { label, url } = LEGAL_LINKS[page];
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className ?? 'font-medium text-amber-700 underline underline-offset-2'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void ReceiptShareService.openExternalUrl(url);
      }}
    >
      {children ?? label}
    </a>
  );
}
