import React from "react";

// ---------------------------------------------------------------------------
// Lightweight safe Markdown renderer (no external deps)
// Supports the markdown-ish summaries produced by EndShiftModal / reports, which use
// WhatsApp's marks (src/utils/whatsappText.ts):
//   *SECTION HEADER*     → bold amber section header
//   - item               → bullet list
//   > text               → quote (status lines, notes)
//   ```box```            → fixed-width box with lined-up figures
//   item1 | item2        → split columns
//   *bold* / **bold**, _italic_, ~strike~ → inline marks
//   everything else      → plain pre-wrap paragraph
// ---------------------------------------------------------------------------

const INLINE = /\*\*(.+?)\*\*|\*(\S(?:.*?\S)?)\*|_(\S(?:.*?\S)?)_|~(\S(?:.*?\S)?)~/g;

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  INLINE.lastIndex = 0;
  while ((m = INLINE.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const bold = m[1] ?? m[2];
    if (bold !== undefined) parts.push(<strong key={key++} className="font-semibold">{bold}</strong>);
    else if (m[3] !== undefined) parts.push(<em key={key++}>{m[3]}</em>);
    else parts.push(<s key={key++}>{m[4]}</s>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export default function MarkdownBlock({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let key = 0;

  const flushList = () => {
    if (list.length > 0) {
      blocks.push(
        <ul key={key++} className="space-y-1 mt-1 mb-1">
          {list.map((item, i) => (
            <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-app-text">
              <span className="text-app-text-muted shrink-0">•</span>
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ul>
      );
      list = [];
    }
  };

  const flushCodeBlock = () => {
    if (codeLines.length > 0) {
      blocks.push(
        <pre key={key++} className="bg-app-card p-2 rounded-lg ring-1 ring-app-border font-mono text-xs text-app-text overflow-x-auto my-2 whitespace-pre">
          {codeLines.join('\n')}
        </pre>
      );
      codeLines = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // ```____``` on one line: the full-width underline between report parts.
    // Matches "```______```", rejects "```" and "```Total```".
    // https://regex101.com/?regex=%5E%60%60%60_%2B%60%60%60%24&testString=%60%60%60______%60%60%60
    if (!inCodeBlock && /^```_+```$/.test(line)) {
      flushList();
      blocks.push(<hr key={key++} className="border-app-border mt-1 mb-2" />);
      continue;
    }
    if (line.startsWith("```")) {
      if (inCodeBlock) {
        flushCodeBlock();
        inCodeBlock = false;
      } else {
        flushList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine); // keep original indentation if any
      continue;
    }
    if (!line) {
      flushList();
      continue;
    }
    // *SECTION HEADER*
    if (line.startsWith("*") && line.endsWith("*") && line.length > 2) {
      flushList();
      const header = line.slice(1, -1).trim();
      blocks.push(
        <div key={key++} className="text-[13px] font-semibold text-amber-800 dark:text-amber-300 mt-3 first:mt-0">
          {renderInline(header)}
        </div>
      );
      continue;
    }
    // > quote
    if (line === ">" || line.startsWith("> ")) {
      flushList();
      blocks.push(
        <p key={key++} className="border-l-2 border-amber-500/60 pl-2 my-1 text-[13px] leading-relaxed text-app-text whitespace-pre-wrap">
          {renderInline(line.slice(1).trim())}
        </p>
      );
      continue;
    }
    // - bullet
    if (line.startsWith("- ") || line.startsWith("• ")) {
      list.push(line.replace(/^[-•]\s*/, ""));
      continue;
    }
    flushList();
    // a | b | c columns
    if (line.includes("|")) {
      const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2) {
        blocks.push(
          <div key={key++} className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] leading-relaxed">
            {cols.map((c, i) => (
              <span key={i} className={i === 0 ? "font-semibold text-app-text" : "text-app-text-muted"}>
                {renderInline(c)}
              </span>
            ))}
          </div>
        );
        continue;
      }
    }
    // plain paragraph
    blocks.push(
      <p key={key++} className="text-[13px] leading-relaxed text-app-text whitespace-pre-wrap">
        {renderInline(line)}
      </p>
    );
  }
  flushList();
  flushCodeBlock();

  return <>{blocks}</>;
}
