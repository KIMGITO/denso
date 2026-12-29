// src/components/legal/TermsDialog.tsx
// Shows the app's Terms of Use and Privacy Policy. The text comes from TERMS.md and PRIVACY.md
// at the repository root (see legalDocs.ts), bundled at build time, so the files and the app
// can never say different things.

import { Fragment, type ReactNode } from 'react';
import { useOverlay } from '../../hooks/useOverlay';
import { X } from 'lucide-react';
import { SheetLayer } from '../shared/SheetLayer';
import { LEGAL_SOURCES, LEGAL_TITLES, PRIVACY_VERSION_LINE, TERMS_VERSION_LINE, type LegalDocId } from './legalDocs';

export { TERMS_VERSION_LINE, PRIVACY_VERSION_LINE };

const VERSION_LINE: Record<LegalDocId, string> = {
  terms: TERMS_VERSION_LINE,
  privacy: PRIVACY_VERSION_LINE,
};

const BOLD_MARK = '**';
const BULLET = '- ';
const SUBHEADING = '## ';
const TITLE = '# ';
// Matches "**Denso POS**" (captures the bold run, marks included). Rejects "*Denso POS*" and "**" alone.
// Tester (pre-filled): https://regex101.com/?regex=(%5C*%5C*%5B%5E*%5D%2B%5C*%5C*)&testString=a%20**Denso POS**%20b%20*c*
const BOLD_SPLIT = /(\*\*[^*]+\*\*)/g;

/** Only **bold** is read inside a line. Everything else is plain text, so nothing in the file can inject markup. */
function inline(text: string): ReactNode {
  return text.split(BOLD_SPLIT).map((part, i) =>
    part.startsWith(BOLD_MARK) && part.endsWith(BOLD_MARK)
      ? <strong key={i} className="font-semibold text-app-text">{part.slice(BOLD_MARK.length, -BOLD_MARK.length)}</strong>
      : <Fragment key={i}>{part}</Fragment>,
  );
}

type Block = { kind: 'heading' | 'paragraph' | 'list'; items: string[] };

/** Groups the lines of a legal file into headings, paragraphs and lists. */
function toBlocks(source: string, versionLine: string): Block[] {
  return source.split('\n').map((raw) => raw.trim()).reduce<Block[]>((blocks, line) => {
    const last = blocks[blocks.length - 1];
    if (line.startsWith(BULLET)) {
      const item = line.slice(BULLET.length);
      return last?.kind === 'list'
        ? [...blocks.slice(0, -1), { kind: 'list', items: [...last.items, item] }]
        : [...blocks, { kind: 'list', items: [item] }];
    }
    if (!line || line.startsWith(TITLE) || line === versionLine) return blocks; // title and version are in the header
    if (line.startsWith(SUBHEADING)) return [...blocks, { kind: 'heading', items: [line.slice(SUBHEADING.length)] }];
    return [...blocks, { kind: 'paragraph', items: [line] }];
  }, []);
}

function renderLegal(source: string, versionLine: string): ReactNode[] {
  return toBlocks(source, versionLine).map((block, i) => {
    if (block.kind === 'heading') {
      return <h3 key={i} className="pt-2 text-sm font-bold text-app-text">{block.items[0]}</h3>;
    }
    if (block.kind === 'list') {
      return (
        <ul key={i} className="list-disc pl-5 space-y-1">
          {block.items.map((item, j) => <li key={j}>{inline(item)}</li>)}
        </ul>
      );
    }
    return <p key={i}>{inline(block.items[0])}</p>;
  });
}

export function LegalDialog({ doc, open, onClose }: { doc: LegalDocId; open: boolean; onClose: () => void }) {
  useOverlay(open, onClose, 'dialog');

  if (!open) return null;
  const titleId = `legal-title-${doc}`;
  return (
    <SheetLayer>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-x-0 bottom-0 md:inset-0 md:m-auto md:max-w-2xl md:h-[85vh] max-h-[92vh] flex flex-col bg-app-card md:rounded-2xl rounded-t-2xl shadow-xl"
      >
        <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-app-border">
          <div>
            <h2 id={titleId} className="text-lg font-bold font-display text-app-text">{LEGAL_TITLES[doc]}</h2>
            <p className="text-xs text-app-text-muted">{VERSION_LINE[doc]}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 -m-1 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(1rem+var(--inset-bottom,0px))] space-y-2.5 text-sm leading-relaxed text-app-text-muted">
          {renderLegal(LEGAL_SOURCES[doc], VERSION_LINE[doc])}
        </div>
      </div>
    </SheetLayer>
  );
}

export function TermsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <LegalDialog doc="terms" open={open} onClose={onClose} />;
}

export function PrivacyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <LegalDialog doc="privacy" open={open} onClose={onClose} />;
}

export default TermsDialog;
