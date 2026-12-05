// Colours for problem reports, shared by Report a problem (About this app) and the console list,
// so a report looks the same to the company and to the developer.
//   Severity: red = we can't work, amber = something is wrong, slate = small issue or idea.
//   Status:   slate = open, sky = being looked at, emerald = fixed.
import type { ProblemSeverity, ReportStatus } from '../services/problemReportService';

interface Tone {
  /** A small label: "We can't work". */
  pill: string;
  /** The coloured left edge of a report card. */
  edge: string;
  /** A small dot in the same colour. */
  dot: string;
  /** A picked choice button or filter tab. */
  selected: string;
}

export const SEVERITY_TONE: Record<ProblemSeverity, Tone> = {
  blocking: {
    pill: 'bg-red-500/15 text-red-700 dark:text-red-400',
    edge: 'border-l-red-500',
    dot: 'bg-red-500',
    selected: 'bg-red-600 text-white shadow-sm ring-1 ring-red-600',
  },
  broken: {
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    edge: 'border-l-amber-500',
    dot: 'bg-amber-500',
    selected: 'bg-amber-500 text-slate-950 shadow-sm ring-1 ring-amber-500',
  },
  minor: {
    pill: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    edge: 'border-l-slate-400',
    dot: 'bg-slate-400',
    selected: 'bg-slate-600 text-white shadow-sm ring-1 ring-slate-600',
  },
};

export const STATUS_TONE: Record<ReportStatus, Tone> = {
  open: {
    pill: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    edge: 'border-l-slate-400',
    dot: 'bg-slate-400',
    selected: 'bg-slate-600 text-white shadow-sm ring-1 ring-slate-600',
  },
  in_progress: {
    pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
    edge: 'border-l-sky-500',
    dot: 'bg-sky-500',
    selected: 'bg-sky-600 text-white shadow-sm ring-1 ring-sky-600',
  },
  resolved: {
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
    edge: 'border-l-emerald-500',
    dot: 'bg-emerald-500',
    selected: 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-600',
  },
};

/** Worst first, for sorting: blocking before broken before minor. */
export const SEVERITY_ORDER: Record<ProblemSeverity, number> = { blocking: 0, broken: 1, minor: 2 };

const pillBase = 'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold';

export const severityPill = (severity: string) =>
  `${pillBase} ${SEVERITY_TONE[severity as ProblemSeverity]?.pill ?? SEVERITY_TONE.minor.pill}`;

export const statusPill = (status: string) =>
  `${pillBase} ${STATUS_TONE[status as ReportStatus]?.pill ?? STATUS_TONE.open.pill}`;
