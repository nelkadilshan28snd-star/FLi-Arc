import { useMemo } from 'react';
import { ArrowRight, BarChart3, Banknote, Percent, ShieldAlert } from 'lucide-react';
import type { CollectionReport } from './types/report';
import { aggregateBranchMetrics, formatAmount, formatPercent } from './utils/formatters';
import { buildRiskSummaryBuckets, rankAndScoreBranches } from './utils/riskEngine';

interface CollectionPulseSummaryWidgetProps {
  report: CollectionReport | null;
  cardSurface: string;
  widgetOrder: number;
  onNavigate: (id: string) => void;
}

const RISK_TEXT = {
  'Low Risk': 'text-emerald-700 dark:text-emerald-300',
  'Moderate Risk': 'text-amber-700 dark:text-amber-300',
  'High Risk': 'text-orange-700 dark:text-orange-300',
  'Critical Risk': 'text-rose-700 dark:text-rose-300',
};

export default function CollectionPulseSummaryWidget({
  report,
  cardSurface,
  widgetOrder,
  onNavigate,
}: CollectionPulseSummaryWidgetProps) {
  const rankedBranches = useMemo(
    () => report ? rankAndScoreBranches(report.branches) : [],
    [report]
  );
  const totals = useMemo(() => aggregateBranchMetrics(rankedBranches), [rankedBranches]);
  const risks = useMemo(() => buildRiskSummaryBuckets(rankedBranches), [rankedBranches]);

  return (
    <section
      className={`rounded-3xl border p-4 ${cardSurface}`}
      style={{ order: widgetOrder }}
      aria-labelledby="collectionpulse-summary-title"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          <div>
            <h2 id="collectionpulse-summary-title" className="text-sm font-black text-[#0D2B5B] dark:text-amber-300">
              CollectionPulse Analytics
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {report
                ? `${report.label} · ${rankedBranches.length} branches · ${report.toDate}`
                : 'Upload a due and collection report to view your summary.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('collectionpulse')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[10px] font-black text-[#0D2B5B] hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          {report ? 'Open analytics' : 'Upload report'}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </header>

      {report ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                <Banknote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                Collected / Due
              </div>
              <div className="mt-1 text-sm font-black tabular-nums text-[#0D2B5B] dark:text-slate-100">
                {formatAmount(totals.paidAmt)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                of {formatAmount(totals.dueAmt)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                <Percent className="h-3.5 w-3.5 text-blue-700 dark:text-blue-300" aria-hidden="true" />
                Collection ratio
              </div>
              <div className="mt-1 text-sm font-black tabular-nums text-[#0D2B5B] dark:text-slate-100">
                {formatPercent(totals.colRatioNoOP)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">excluding overpayments</div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                Unpaid arrears
              </div>
              <div className="mt-1 text-sm font-black tabular-nums text-rose-700 dark:text-rose-300">
                {formatAmount(totals.notPaidAmt)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">across {totals.notPaidLoans} loans</div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2" aria-label="Branch risk category counts">
            {risks.map(({ level, count }) => (
              <span key={level} className={`text-[10px] font-bold ${RISK_TEXT[level]}`}>
                {level}: {count}
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-6 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300">
          No collection report uploaded for this account yet.
        </div>
      )}
    </section>
  );
}
