import { ShieldAlert, CheckCircle2, AlertTriangle, TrendingUp } from 'lucide-react';
import type { RankedBranchMetric, RiskLevel } from '../types/report';
import { formatAmount, formatPercent } from '../utils/formatters';
import { buildRiskCategoryDecisionPlans } from '../utils/riskEngine';

interface ExecutiveSuggestionsProps {
  rankedBranches: RankedBranchMetric[];
  onSelectBranch: (branchName: string) => void;
}

function getTierCardTheme(level: RiskLevel) {
  switch (level) {
    case 'Critical Risk':
      return {
        border: 'border-rose-200',
        headerBg: 'bg-rose-50/80 border-b border-rose-200',
        titleText: 'text-rose-800',
        metricText: 'text-rose-700',
        Icon: ShieldAlert,
      };
    case 'High Risk':
      return {
        border: 'border-orange-200',
        headerBg: 'bg-orange-50/70 border-b border-orange-200',
        titleText: 'text-orange-800',
        metricText: 'text-orange-700',
        Icon: AlertTriangle,
      };
    case 'Moderate Risk':
      return {
        border: 'border-amber-200',
        headerBg: 'bg-amber-50/70 border-b border-amber-200',
        titleText: 'text-amber-800',
        metricText: 'text-amber-700',
        Icon: TrendingUp,
      };
    case 'Low Risk':
      return {
        border: 'border-emerald-200',
        headerBg: 'bg-emerald-50/80 border-b border-emerald-200',
        titleText: 'text-emerald-800',
        metricText: 'text-emerald-700',
        Icon: CheckCircle2,
      };
  }
}

export function ExecutiveSuggestions({
  rankedBranches,
  onSelectBranch,
}: ExecutiveSuggestionsProps) {
  const plans = buildRiskCategoryDecisionPlans(rankedBranches);

  if (rankedBranches.length === 0) return null;

  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-semibold text-slate-900 text-base">
          Management Decisions &amp; Branches by Risk Category
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Separate executive decisions, recovery actions, and assigned branches for all 4 risk tiers (80%+ Low · 70%+ Moderate · 60%+ High · &lt;60% Critical)
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {plans.map((plan) => {
          const theme = getTierCardTheme(plan.level);
          const Icon = theme.Icon;
          return (
            <div
              key={plan.level}
              className={`bg-white rounded-xl border ${theme.border} overflow-hidden flex flex-col justify-between`}
            >
              <div>
                {/* Tier Header */}
                <div className={`px-4 py-3 ${theme.headerBg} flex flex-wrap items-center justify-between gap-2`}>
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 shrink-0 ${theme.titleText}`} />
                    <span className={`text-sm font-bold ${theme.titleText}`}>
                      {plan.level}
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      · {plan.thresholdLabel}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-700 font-semibold">
                    {plan.branchCount} {plan.branchCount === 1 ? 'Branch' : 'Branches'}
                  </div>
                </div>

                {/* Tier Financial Totals & Management Decision */}
                <div className="p-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2 pb-3 border-b border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-500 block">Avg Col. Ratio</span>
                      <span className={`font-mono tabular-nums font-bold ${theme.metricText}`}>
                        {formatPercent(plan.avgColRatio)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Unpaid Arrears</span>
                      <span className="font-mono tabular-nums font-bold text-rose-700">
                        {formatAmount(plan.totalNotPaid)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Underpaid Bal</span>
                      <span className="font-mono tabular-nums font-bold text-amber-700">
                        {formatAmount(plan.totalUnderpaid)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                    {plan.managementDecision}
                  </p>

                  <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                    {plan.collectionActions.map((action, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {action}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Branches List in this Category */}
              <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Branches in {plan.level} ({plan.branches.length})
                  </span>
                  {plan.branches.length > 0 && (
                    <span className="text-[11px] text-slate-400">
                      Click branch to inspect
                    </span>
                  )}
                </div>

                {plan.branches.length === 0 ? (
                  <p className="text-xs text-slate-400">No branches in this risk tier.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-200/60 pr-1">
                    {plan.branches.map((b) => (
                      <button
                        key={b.branch}
                        type="button"
                        onClick={() => onSelectBranch(b.branch)}
                        className="w-full py-1.5 px-1.5 hover:bg-white rounded flex items-center justify-between gap-2 text-xs text-left transition-colors cursor-pointer"
                      >
                        <span className="font-semibold text-slate-900 truncate">
                          #{b.performanceRank} {b.branch}
                        </span>
                        <span className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                          <span className={`font-semibold ${theme.metricText}`}>
                            {formatPercent(b.colRatioNoOP)}
                          </span>
                          <span className="text-rose-700">
                            {formatAmount(b.notPaidAmt)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
