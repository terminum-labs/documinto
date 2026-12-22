import type { DocumentStatus, RecipientStatus } from '../../shared/types';

const DOC_STYLES: Record<DocumentStatus, { bg: string; dot: string; label: string }> = {
  DRAFT: { bg: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400', label: 'Draft' },
  PENDING: {
    bg: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    label: 'Pending',
  },
  COMPLETED: {
    bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    label: 'Completed',
  },
  DECLINED: { bg: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500', label: 'Declined' },
  VOIDED: { bg: 'bg-slate-100 text-slate-500 border-slate-200', dot: 'bg-slate-400', label: 'Voided' },
};

const REC_STYLES: Record<RecipientStatus, { bg: string; label: string }> = {
  PENDING: { bg: 'bg-slate-100 text-slate-600', label: 'Pending' },
  VIEWED: { bg: 'bg-sky-50 text-sky-700', label: 'Viewed' },
  SIGNED: { bg: 'bg-emerald-50 text-emerald-700', label: 'Signed' },
  DECLINED: { bg: 'bg-rose-50 text-rose-700', label: 'Declined' },
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const s = DOC_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.bg}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function RecipientStatusBadge({ status }: { status: RecipientStatus }) {
  const s = REC_STYLES[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${s.bg}`}>
      {s.label}
    </span>
  );
}
