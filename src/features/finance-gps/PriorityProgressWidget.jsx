import React, { useMemo } from 'react';
import { Activity, ArrowRight } from 'lucide-react';
import { STATUS_OPTIONS } from './data/defaultGpsData.ts';
import { calcPriorityStats, calcStatusBreakdown } from './utils/compliance.ts';

const STATUS_COLORS = {
  Completed: 'bg-emerald-500',
  'On track': 'bg-sky-500',
  'At risk': 'bg-amber-400',
  Delayed: 'bg-rose-500',
  'Not started': 'bg-slate-400'
};

const STATUS_TEXT = {
  Completed: 'text-emerald-700 dark:text-emerald-300',
  'On track': 'text-sky-700 dark:text-sky-300',
  'At risk': 'text-amber-700 dark:text-amber-300',
  Delayed: 'text-rose-700 dark:text-rose-300',
  'Not started': 'text-slate-600 dark:text-slate-300'
};

export default function PriorityProgressWidget({
  activities,
  cardSurface,
  widgetOrder,
  onNavigate
}) {
  const priorities = useMemo(() => calcPriorityStats(activities), [activities]);
  const overallStatus = useMemo(
    () => calcStatusBreakdown(activities),
    [activities]
  );

  return (
    <section
      className={`rounded-3xl border p-4 ${cardSurface}`}
      style={{ order: widgetOrder }}
      aria-labelledby="finance-gps-summary-title"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <div>
            <h2
              id="finance-gps-summary-title"
              className="text-sm font-black text-[#0D2B5B] dark:text-amber-300"
            >
              Priority-Wise Progress &amp; Activity Status Breakdown
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Finance Department 1414 GPS · {activities.length} activities
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('finance-gps')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[10px] font-black text-[#0D2B5B] hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          Open GPS system <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </header>

      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2" aria-label="Overall activity status counts">
        {overallStatus.map(({ status, count }) => (
          <span key={status} className={`inline-flex items-center gap-1.5 text-[10px] font-bold ${STATUS_TEXT[status]}`}>
            <span className={`h-2 w-2 rounded-full ${STATUS_COLORS[status]}`} aria-hidden="true" />
            {status}: {count}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {priorities.map(priority => {
          const rows = activities.filter(activity => activity.p === priority.meta.code);
          const statuses = calcStatusBreakdown(rows);
          return (
            <article
              key={priority.meta.code}
              className="rounded-2xl border border-slate-200/80 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/40"
              aria-label={`${priority.meta.code} ${priority.meta.shortTitle}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wide text-amber-600 dark:text-amber-300">
                    {priority.meta.code} · {priority.total} activities
                  </div>
                  <h3 className="mt-1 text-xs font-extrabold leading-snug text-[#0D2B5B] dark:text-slate-100">
                    {priority.meta.shortTitle}
                  </h3>
                </div>
                <span className="shrink-0 text-sm font-black tabular-nums text-[#0D2B5B] dark:text-amber-300">
                  {priority.statusAvg}%
                </span>
              </div>

              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                role="img"
                aria-label={`${priority.meta.code} progress: ${priority.statusAvg}%`}
              >
                <div
                  className="h-full rounded-full bg-[#1E3A8A] transition-[width] dark:bg-amber-400"
                  style={{ width: `${priority.statusAvg}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Status progress · Q3/Q4 average {priority.q3q4Avg}% · {priority.completedCount} completed
              </div>

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {STATUS_OPTIONS.map(status => {
                  const count = statuses.find(item => item.status === status)?.count || 0;
                  return (
                    <span key={status} className={`inline-flex items-center gap-1 text-[9px] font-bold ${STATUS_TEXT[status]}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_COLORS[status]}`} aria-hidden="true" />
                      {status} {count}
                    </span>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
