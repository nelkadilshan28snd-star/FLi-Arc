import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import type {
  CollectionReport,
  RankedBranchMetric,
  RiskLevel,
} from '../types/report';
import {
  exportSummaryToCsv,
  formatAmount,
  formatCount,
  formatDynamicCell,
  tryParseCellNumber,
} from '../utils/formatters';

interface BranchTableProps {
  report: CollectionReport;
  branches: RankedBranchMetric[];
  selectedBranch: string;
  selectedRiskFilter: RiskLevel | 'ALL';
  onSelectBranch: (branchName: string) => void;
  onClearRiskFilter: () => void;
}

type BuiltInSortKey = '__perfRank' | '__riskLevel';
type SortKey = BuiltInSortKey | string;

function getRiskRowClass(level: RiskLevel, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-slate-900/5 ring-1 ring-inset ring-slate-900/20';
  }
  switch (level) {
    case 'Low Risk':
      return 'bg-emerald-50/45 hover:bg-emerald-50/90';
    case 'Moderate Risk':
      return 'bg-amber-50/30 hover:bg-amber-50/70';
    case 'High Risk':
      return 'bg-orange-50/40 hover:bg-orange-50/80';
    case 'Critical Risk':
      return 'bg-rose-50/55 hover:bg-rose-50/95';
  }
}

function getRiskLabelStyle(level: RiskLevel): { text: string; bar: string; threshold: string } {
  switch (level) {
    case 'Low Risk':
      return { text: 'text-emerald-800', bar: 'bg-emerald-600', threshold: '80%+' };
    case 'Moderate Risk':
      return { text: 'text-amber-800', bar: 'bg-amber-500', threshold: '70%+' };
    case 'High Risk':
      return { text: 'text-orange-800', bar: 'bg-orange-500', threshold: '60%+' };
    case 'Critical Risk':
      return { text: 'text-rose-800', bar: 'bg-rose-600', threshold: '<60%' };
  }
}

function getCellToneClass(colName: string, parsedNum: number | null, riskLevel: RiskLevel): string {
  const lower = colName.toLowerCase();
  if (/(notpaid|not paid|arrears|overdue|unpaid)/i.test(lower)) {
    return 'text-rose-700 font-semibold';
  }
  if (/(paidamount|paid amount|paid amt|collectionratiowithoutop|col.*ratio.*no)/i.test(lower)) {
    if (riskLevel === 'Low Risk') return 'text-emerald-700 font-semibold';
    if (riskLevel === 'Critical Risk') return 'text-rose-700 font-semibold';
    return 'text-emerald-800 font-medium';
  }
  if (/(underpaid)/i.test(lower) && parsedNum !== null && parsedNum > 0) {
    return 'text-amber-700 font-medium';
  }
  return 'text-slate-800';
}

export function BranchTable({
  report,
  branches,
  selectedBranch,
  selectedRiskFilter,
  onSelectBranch,
  onClearRiskFilter,
}: BranchTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('__perfRank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const excelColumns = useMemo(() => {
    const excludedKeys = new Set([
      'noofduecustomercount',
      'duecust',
      'duecustomers',
      'dueloancount',
      'dueloans',
      'fullpaidcustomercount',
      'fullpaidcust',
      'fullpaidcustomers',
      'fullpaidloancount',
      'fullpaidloans',
      'underpaidbalancedue',
      'underpaidbalance',
      'underpaidbal',
      'underpaidloancount',
      'underpaidloans',
      'overpaidamt',
      'overpaidamount',
      'overpaymentamt',
      'feesdue',
      'feeddue',
      'feespaid',
      'feepaid',
    ]);
    const normalizeKey = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

    const rawList =
      report.excelHeaders && report.excelHeaders.length > 0
        ? report.excelHeaders
        : branches[0]?.rawCells && Object.keys(branches[0].rawCells).length > 0
        ? Object.keys(branches[0].rawCells)
        : ['Branch', 'DueAmount', 'PaidAmount', 'CollectionRatioWithoutOP', 'NotPaidAmt', 'NotPaidLoanCount', 'NotPaidRatio', 'CollectionRatioWithOP'];

    return rawList.filter((col) => !excludedKeys.has(normalizeKey(col)));
  }, [report.excelHeaders, branches]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === '__perfRank' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = branches.filter((b) => {
      if (selectedRiskFilter !== 'ALL' && b.riskLevel !== selectedRiskFilter) {
        return false;
      }
      if (!q) return true;
      if (b.branch.toLowerCase().includes(q)) return true;
      if (b.riskLevel.toLowerCase().includes(q)) return true;
      if (b.rawCells) {
        return Object.values(b.rawCells).some((val) =>
          String(val ?? '').toLowerCase().includes(q)
        );
      }
      return false;
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === '__perfRank') {
        return sortDir === 'asc'
          ? a.performanceRank - b.performanceRank
          : b.performanceRank - a.performanceRank;
      }
      if (sortKey === '__riskLevel') {
        return sortDir === 'asc'
          ? a.colRatioNoOP - b.colRatioNoOP
          : b.colRatioNoOP - a.colRatioNoOP;
      }

      const valA = a.rawCells ? a.rawCells[sortKey] : undefined;
      const valB = b.rawCells ? b.rawCells[sortKey] : undefined;

      const numA = tryParseCellNumber(valA);
      const numB = tryParseCellNumber(valB);

      if (numA !== null && numB !== null) {
        return sortDir === 'asc' ? numA - numB : numB - numA;
      }
      if (numA !== null && numB === null) return sortDir === 'asc' ? -1 : 1;
      if (numA === null && numB !== null) return sortDir === 'asc' ? 1 : -1;

      const strA = String(valA ?? '');
      const strB = String(valB ?? '');
      return sortDir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [branches, searchQuery, selectedRiskFilter, sortKey, sortDir]);

  const columnMeta = useMemo(() => {
    return excelColumns.map((col) => {
      const values = filteredAndSorted
        .map((r) => (r.rawCells ? r.rawCells[col] : undefined))
        .filter((v) => v !== undefined && v !== '' && v !== '-');
      const parsedNums = values
        .map((v) => tryParseCellNumber(v))
        .filter((n): n is number => n !== null);
      const isNumeric = values.length > 0 && parsedNums.length >= values.length * 0.7;
      const isRatio = /(ratio|%|pct|rate|rank|score)/i.test(col);

      const lowerCol = col.toLowerCase();
      const isCount =
        (/(cust|customer|loan|count|no of|number|qty|staff|officer|center|clients)/i.test(
          lowerCol
        ) &&
          !/(amt|amount|bal|balance|due|paid|ratio|%|fee)/i.test(lowerCol)) ||
        /(count|qty|officers|staff)$/i.test(lowerCol.replace(/\s+/g, '')) ||
        /(loancount|customercount|customer count|loan count)/i.test(lowerCol);

      let totalDisplay = '';
      if (isNumeric && !isRatio && parsedNums.length > 0) {
        const sum = parsedNums.reduce((s, n) => s + n, 0);
        totalDisplay = isCount ? formatCount(sum) : formatAmount(sum);
      }

      return { col, isNumeric, totalDisplay };
    });
  }, [excelColumns, filteredAndSorted]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
    );
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900 text-base">
            Branch Performance Ranking &amp; Risk Summary
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {filteredAndSorted.length} of {branches.length} branches · Green (80%+ Low) to Red (&lt;60% Critical) · Click any header to sort
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedRiskFilter !== 'ALL' && (
            <button
              type="button"
              onClick={onClearRiskFilter}
              className="text-xs font-semibold text-rose-700 hover:underline px-2 py-1"
            >
              Clear: {selectedRiskFilter}
            </button>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search branch..."
              aria-label="Search branch table"
              className="pl-8 pr-3 py-1 text-xs sm:text-sm border border-slate-300 rounded-lg bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-colors w-48"
            />
          </div>

          <button
            type="button"
            onClick={() => exportSummaryToCsv(report, filteredAndSorted)}
            disabled={filteredAndSorted.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[420px]">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead className="bg-slate-900 text-white text-xs sticky top-0 z-10">
            <tr>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort('__perfRank')}
                  className="inline-flex items-center gap-1 hover:text-emerald-300 whitespace-nowrap cursor-pointer"
                >
                  <span>Rank</span>
                  {renderSortIcon('__perfRank')}
                </button>
              </th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort('__riskLevel')}
                  className="inline-flex items-center gap-1 hover:text-emerald-300 whitespace-nowrap cursor-pointer"
                >
                  <span>Risk Category</span>
                  {renderSortIcon('__riskLevel')}
                </button>
              </th>

              {columnMeta.map(({ col, isNumeric }) => (
                <th
                  key={col}
                  className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                    isNumeric ? 'text-right' : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(col)}
                    className={`inline-flex items-center gap-1 hover:text-emerald-300 whitespace-nowrap cursor-pointer ${
                      isNumeric ? 'justify-end ml-auto' : ''
                    }`}
                  >
                    <span>{col}</span>
                    {renderSortIcon(col)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/80">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td
                  colSpan={2 + excelColumns.length}
                  className="py-8 px-4 text-center text-sm text-slate-500"
                >
                  No branches match your current filter.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((row) => {
                const isSelected = selectedBranch === row.branch;
                const riskStyle = getRiskLabelStyle(row.riskLevel);
                return (
                  <tr
                    key={row.branch}
                    onClick={() => onSelectBranch(isSelected ? 'ALL' : row.branch)}
                    className={`cursor-pointer transition-colors ${getRiskRowClass(
                      row.riskLevel,
                      isSelected
                    )}`}
                  >
                    <td className="py-2 px-3 font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                      #{row.performanceRank}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold ${riskStyle.text}`}>
                          {row.riskLevel}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          ({riskStyle.threshold})
                        </span>
                      </div>
                      <div className="w-24 h-1 bg-slate-200 rounded-full mt-1 overflow-hidden">
                        <div
                          className={`h-1 rounded-full ${riskStyle.bar}`}
                          style={{
                            width: `${Math.min(100, Math.max(4, row.colRatioNoOP))}%`,
                          }}
                        />
                      </div>
                    </td>

                    {columnMeta.map(({ col, isNumeric }, colIdx) => {
                      const rawVal = row.rawCells ? row.rawCells[col] : undefined;
                      const parsedNum = tryParseCellNumber(rawVal);
                      const displayVal = formatDynamicCell(rawVal, col);
                      const isFirstExcelCol = colIdx === 0;
                      const toneClass = getCellToneClass(col, parsedNum, row.riskLevel);
                      return (
                        <td
                          key={col}
                          className={`py-2 px-3 whitespace-nowrap ${
                            isNumeric
                              ? `text-right font-mono tabular-nums ${toneClass}`
                              : isFirstExcelCol
                              ? 'font-bold text-slate-900'
                              : 'text-slate-700'
                          }`}
                        >
                          {displayVal}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>

          {filteredAndSorted.length > 0 && (
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 sticky bottom-0 z-10 font-bold text-slate-900">
              <tr>
                <td colSpan={2} className="py-2 px-3 whitespace-nowrap">
                  Total ({filteredAndSorted.length}{' '}
                  {filteredAndSorted.length === 1 ? 'Branch' : 'Branches'})
                </td>
                {columnMeta.map(({ col, isNumeric, totalDisplay }) => (
                  <td
                    key={col}
                    className={`py-2 px-3 whitespace-nowrap ${
                      isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                    }`}
                  >
                    {totalDisplay}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
