import { ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { RankedBranchMetric, RiskLevel } from '../types/report';
import { formatDynamicCell } from '../utils/formatters';
import { generateBranchSuggestions } from '../utils/riskEngine';

interface BranchDetailPanelProps {
  branch: RankedBranchMetric;
  totalBranchesCount: number;
  excelHeaders: string[];
  companyAvgColRatio: number;
  onBackToAll: () => void;
}

function getRiskBannerStyle(level: RiskLevel): string {
  switch (level) {
    case 'Low Risk':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Moderate Risk':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'High Risk':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    case 'Critical Risk':
      return 'bg-rose-50 text-rose-800 border-rose-200';
  }
}

export function BranchDetailPanel({
  branch,
  totalBranchesCount,
  excelHeaders,
  companyAvgColRatio,
  onBackToAll,
}: BranchDetailPanelProps) {
  const suggestions = generateBranchSuggestions(branch, companyAvgColRatio);
  const headersToRender =
    excelHeaders.length > 0
      ? excelHeaders
      : Object.keys(branch.rawCells ?? {});

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">{branch.branch}</h2>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${getRiskBannerStyle(
                branch.riskLevel
              )}`}
            >
              {branch.riskLevel} · Risk Score {branch.riskScore}/100
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              Performance Rank:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                #{branch.performanceRank}
              </strong>{' '}
              of {totalBranchesCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Risk Priority Rank:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                #{branch.riskRank}
              </strong>{' '}
              of {totalBranchesCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Company Arrears Share:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {branch.arrearsSharePct.toFixed(2)}%
              </strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to All Branches</span>
        </button>
      </div>

      {/* Complete Excel Details Grid */}
      <div>
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Complete Branch Details from Excel ({headersToRender.length} Fields)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {headersToRender.map((header) => {
            const val = branch.rawCells ? branch.rawCells[header] : undefined;
            const formatted = formatDynamicCell(val, header);
            const isNumeric = typeof val === 'number';
            return (
              <div
                key={header}
                className="bg-slate-50/80 border border-slate-200 rounded-lg p-3"
              >
                <span
                  className="block text-[11px] font-medium text-slate-500 truncate"
                  title={header}
                >
                  {header}
                </span>
                <span
                  className={`block mt-1 text-sm font-semibold text-slate-900 truncate ${
                    isNumeric ? 'font-mono tabular-nums' : ''
                  }`}
                  title={formatted}
                >
                  {formatted}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Branch-Specific Collection Action Suggestions */}
      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center gap-2 mb-3">
          {branch.riskLevel === 'Low Risk' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <h3 className="text-sm font-semibold text-slate-900">
            Recommended Collection Actions for {branch.branch}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {suggestions.map((item) => (
            <div
              key={item.id}
              className="bg-slate-50/60 border border-slate-200 rounded-lg p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  {item.title}
                </span>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    item.priority === 'Immediate'
                      ? 'text-rose-700'
                      : item.priority === 'High'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {item.priority}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{item.insight}</p>
              <p className="text-xs font-medium text-slate-800 pt-1 leading-relaxed">
                Action: {item.action}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
