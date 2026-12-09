import React from 'react';
import { ActivityStatus, RatingGrade } from '../types/gps';

export function StatusIndicator({ status }: { status: ActivityStatus }) {
  const styles: Record<ActivityStatus, string> = {
    Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'On track': 'bg-sky-50 text-sky-800 border-sky-200',
    'At risk': 'bg-amber-50 text-amber-800 border-amber-200',
    Delayed: 'bg-rose-50 text-rose-800 border-rose-200',
    'Not started': 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <span
      className={`inline-block px-2 py-0.5 text-xs font-semibold border rounded whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function GradeIndicator({
  grade,
  label,
}: {
  grade: RatingGrade;
  label?: string;
}) {
  const styles: Record<RatingGrade, string> = {
    'A+': 'bg-emerald-50 text-emerald-800 border-emerald-300',
    A: 'bg-blue-50 text-blue-800 border-blue-200',
    B: 'bg-amber-50 text-amber-800 border-amber-200',
    C: 'bg-rose-50 text-rose-800 border-rose-200',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold border rounded whitespace-nowrap ${styles[grade]}`}
    >
      <span className="font-mono font-bold tabular-nums">{grade}</span>
      {label && (
        <>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span>{label}</span>
        </>
      )}
    </span>
  );
}
