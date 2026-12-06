import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  BarChart3,
  FileSpreadsheet,
  Percent,
  Plus,
  UploadCloud,
  Users,
} from 'lucide-react';
import { BranchDetailPanel } from './components/BranchDetailPanel';
import { BranchTable } from './components/BranchTable';
import { ChartsSection } from './components/ChartsSection';
import { ExecutiveSuggestions } from './components/ExecutiveSuggestions';
import { UploadModal } from './components/UploadModal';
import type { CollectionReport, RiskLevel } from './types/report';
import {
  aggregateBranchMetrics,
  formatAmount,
  formatCount,
  formatPercent,
} from './utils/formatters';
import { buildRiskSummaryBuckets, rankAndScoreBranches } from './utils/riskEngine';
import { getCollectionPulseFilterRulesStorageKey } from './utils/reportStorage';

function getRiskAccentClasses(level: RiskLevel, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-slate-900 text-white border-slate-900';
  }
  switch (level) {
    case 'Low Risk':
      return 'bg-emerald-50/70 hover:bg-emerald-100/70 border-emerald-200 text-slate-900';
    case 'Moderate Risk':
      return 'bg-amber-50/60 hover:bg-amber-100/60 border-amber-200 text-slate-900';
    case 'High Risk':
      return 'bg-orange-50/60 hover:bg-orange-100/60 border-orange-200 text-slate-900';
    case 'Critical Risk':
      return 'bg-rose-50/70 hover:bg-rose-100/70 border-rose-200 text-slate-900';
  }
}

function getRiskTextStyle(level: RiskLevel): string {
  switch (level) {
    case 'Low Risk':
      return 'text-emerald-700';
    case 'Moderate Risk':
      return 'text-amber-700';
    case 'High Risk':
      return 'text-orange-700';
    case 'Critical Risk':
      return 'text-rose-700';
  }
}

interface CollectionPulseModuleProps {
  currentUserId: string;
  activeReport: CollectionReport | null;
  onReportChange: (report: CollectionReport) => void;
}

export default function CollectionPulseModule({
  currentUserId,
  activeReport,
  onReportChange,
}: CollectionPulseModuleProps) {
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [selectedRiskFilter, setSelectedRiskFilter] = useState<RiskLevel | 'ALL'>('ALL');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  const rankedAllBranches = useMemo(() => {
    if (!activeReport) return [];
    return rankAndScoreBranches(activeReport.branches);
  }, [activeReport]);

  const riskBuckets = useMemo(
    () => buildRiskSummaryBuckets(rankedAllBranches),
    [rankedAllBranches]
  );

  const branchOptions = useMemo(() => {
    return [...rankedAllBranches]
      .sort((a, b) => a.performanceRank - b.performanceRank)
      .map((b) => ({
        branch: b.branch,
        riskLevel: b.riskLevel,
        performanceRank: b.performanceRank,
      }));
  }, [rankedAllBranches]);

  const selectedBranchObject = useMemo(() => {
    if (selectedBranch === 'ALL') return null;
    return rankedAllBranches.find((b) => b.branch === selectedBranch) ?? null;
  }, [rankedAllBranches, selectedBranch]);

  const kpiBranches = useMemo(() => {
    if (selectedBranchObject) return [selectedBranchObject];
    if (selectedRiskFilter !== 'ALL') {
      return rankedAllBranches.filter((b) => b.riskLevel === selectedRiskFilter);
    }
    return rankedAllBranches;
  }, [rankedAllBranches, selectedBranchObject, selectedRiskFilter]);

  const totals = useMemo(() => aggregateBranchMetrics(kpiBranches), [kpiBranches]);

  const companyTotals = useMemo(
    () => aggregateBranchMetrics(rankedAllBranches),
    [rankedAllBranches]
  );

  const handleImportReport = (newReport: CollectionReport) => {
    onReportChange(newReport);
    setSelectedBranch('ALL');
    setSelectedRiskFilter('ALL');
    setIsUploadModalOpen(false);
  };

  const handleSelectBranch = (branchName: string) => {
    setSelectedBranch(branchName);
    if (branchName !== 'ALL') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const progressWidth = Math.min(100, Math.max(0, totals.colRatioNoOP));

  const formatDateRangeText = (rep: CollectionReport) => {
    if (rep.fromDate && rep.toDate) {
      return rep.fromDate === rep.toDate
        ? rep.fromDate
        : `${rep.fromDate} to ${rep.toDate}`;
    }
    return rep.label;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Navigation Bar (Clean 3-Zone Contract) */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-emerald-600 p-1.5 rounded-lg shrink-0">
              <BarChart3 className="w-5 h-5 text-white" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
              CollectionPulse <span className="text-emerald-400 font-medium">Analytics</span>
            </span>
          </div>

          {/* Zone 2: Active Report Date Range */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-300 truncate">
            {activeReport ? (
              <>
                <span className="font-semibold text-white whitespace-nowrap">
                  {formatDateRangeText(activeReport)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  {activeReport.branches.length} branches
                </span>
              </>
            ) : (
              <span>Upload Due &amp; Collection Excel to start</span>
            )}
          </div>

          {/* Zone 3: Primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>Upload Excel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 flex-1">
        {/* Clean Filter Bar: ONLY Risk Category and Select Branch */}
        <section className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-end gap-4">
          {/* Risk Category */}
          <div>
            <label
              htmlFor="riskTierFilter"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Risk Category
            </label>
            <select
              id="riskTierFilter"
              value={selectedRiskFilter}
              onChange={(e) => {
                setSelectedRiskFilter(e.target.value as RiskLevel | 'ALL');
                setSelectedBranch('ALL');
              }}
              disabled={!activeReport}
              className="bg-slate-50 border border-slate-300 text-sm rounded-lg px-3 py-1.5 font-medium text-slate-800 min-w-[210px] disabled:opacity-60"
            >
              <option value="ALL">All Risk Categories</option>
              <option value="Low Risk">Low Risk (80%+)</option>
              <option value="Moderate Risk">Moderate Risk (70%–79.9%)</option>
              <option value="High Risk">High Risk (60%–69.9%)</option>
              <option value="Critical Risk">Critical Risk (&lt;60%)</option>
            </select>
          </div>

          {/* Select Branch */}
          <div>
            <label
              htmlFor="branchFilter"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Select Branch
            </label>
            <select
              id="branchFilter"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              disabled={!activeReport}
              className="bg-slate-50 border border-slate-300 text-sm rounded-lg px-3 py-1.5 font-medium text-slate-800 min-w-[240px] disabled:opacity-60"
            >
              <option value="ALL">All Branches (Company Overview)</option>
              {branchOptions.map((opt) => (
                <option key={opt.branch} value={opt.branch}>
                  #{opt.performanceRank} {opt.branch} ({opt.riskLevel})
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Empty State or Populated Executive Dashboard */}
        {!activeReport ? (
          <section className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-10 sm:p-14 text-center space-y-5">
            <div className="mx-auto w-14 h-14 bg-emerald-50 text-emerald-700 rounded-xl flex items-center justify-center border border-emerald-100">
              <FileSpreadsheet className="w-7 h-7" />
            </div>
            <div className="space-y-2 max-w-lg mx-auto">
              <h2 className="text-xl font-bold text-slate-900">
                Upload Your Due &amp; Collection Excel / CSV
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Upload your <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.xlsx</code>,{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.xls</code>, or{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.csv</code> report.
                Red-highlighted / inactive rows are excluded automatically, only your bold/approved columns are analyzed, and branches are categorized into 80%+ Low, 70%+ Moderate, 60%+ High, and &lt;60% Critical risk tiers.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Upload Excel Report</span>
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-5">
            {/* Top 4 Critical KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Total Collected / Due
                  </span>
                  <span className="p-2 bg-emerald-50 text-emerald-700 rounded-lg shrink-0">
                    <Banknote className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="text-2xl font-bold font-mono tabular-nums text-emerald-700 tracking-tight">
                    {formatAmount(totals.paidAmt)}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Out of{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {formatAmount(totals.dueAmt)}
                    </span>{' '}
                    Due
                  </p>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Collection Ratio (No OP)
                  </span>
                  <span className="p-2 bg-indigo-50 text-indigo-700 rounded-lg shrink-0">
                    <Percent className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <h3 className="text-2xl font-bold font-mono tabular-nums text-indigo-700 tracking-tight">
                      {formatPercent(totals.colRatioNoOP)}
                    </h3>
                    <span className="text-xs text-slate-500">
                      With OP:{' '}
                      <strong className="font-mono tabular-nums text-slate-800">
                        {formatPercent(totals.colRatioWithOP)}
                      </strong>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${progressWidth}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Not Paid (Arrears)
                  </span>
                  <span className="p-2 bg-rose-50 text-rose-700 rounded-lg shrink-0">
                    <AlertCircle className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="text-2xl font-bold font-mono tabular-nums text-rose-700 tracking-tight">
                    {formatAmount(totals.notPaidAmt)}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Not Paid Ratio:{' '}
                    <span className="font-mono tabular-nums font-semibold text-rose-700">
                      {formatPercent(totals.notPaidRatio)}
                    </span>{' '}
                    (<span className="font-mono tabular-nums">{formatCount(totals.notPaidLoans)}</span> loans)
                  </p>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Full Paid Customers
                  </span>
                  <span className="p-2 bg-amber-50 text-amber-700 rounded-lg shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <h3 className="text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
                    {formatCount(totals.fullPaidCust)}{' '}
                    <span className="text-sm font-normal text-slate-400">
                      / {formatCount(totals.dueCust)}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Underpaid Bal:{' '}
                    <span className="font-mono tabular-nums font-semibold text-amber-700">
                      {formatAmount(totals.underpaidBal)}
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {/* Selected Branch Full Details & Action Plan */}
            {selectedBranchObject && (
              <BranchDetailPanel
                branch={selectedBranchObject}
                totalBranchesCount={rankedAllBranches.length}
                excelHeaders={activeReport.excelHeaders}
                companyAvgColRatio={companyTotals.colRatioNoOP}
                onBackToAll={() => setSelectedBranch('ALL')}
              />
            )}

            {/* Compact Risk Categorization Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {riskBuckets.map((bucket) => {
                const isSelected = selectedRiskFilter === bucket.level;
                const textColor = getRiskTextStyle(bucket.level);
                return (
                  <button
                    key={bucket.level}
                    type="button"
                    onClick={() =>
                      setSelectedRiskFilter(isSelected ? 'ALL' : bucket.level)
                    }
                    className={`text-left px-4 py-3 rounded-xl border transition-colors cursor-pointer ${getRiskAccentClasses(
                      bucket.level,
                      isSelected
                    )}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-bold ${
                          isSelected ? 'text-emerald-400' : textColor
                        }`}
                      >
                        {bucket.level} ({bucket.thresholdLabel})
                      </span>
                      <span className="font-mono tabular-nums text-lg font-bold">
                        {bucket.count}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 text-xs flex justify-between gap-2 ${
                        isSelected ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      <span>Arrears</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatAmount(bucket.notPaidAmt)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* ONE Compact Red/Green Ranked Branch Summary Table */}
            <BranchTable
              report={activeReport}
              branches={rankedAllBranches}
              selectedBranch={selectedBranch}
              selectedRiskFilter={selectedRiskFilter}
              onSelectBranch={handleSelectBranch}
              onClearRiskFilter={() => setSelectedRiskFilter('ALL')}
            />

            {/* 4-Category Management Decisions & Branches */}
            <ExecutiveSuggestions
              rankedBranches={rankedAllBranches}
              onSelectBranch={handleSelectBranch}
            />

            {/* Charts & Portfolio Breakdown */}
            <ChartsSection
              branches={kpiBranches}
              totals={totals}
              selectedBranch={selectedBranch}
            />
          </div>
        )}
      </main>

      {/* Excel / CSV Upload Modal */}
      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onImportReport={handleImportReport}
        filterRulesStorageKey={getCollectionPulseFilterRulesStorageKey(currentUserId)}
      />
    </div>
  );
}
