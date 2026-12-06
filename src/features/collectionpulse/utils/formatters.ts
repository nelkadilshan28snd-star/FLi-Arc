import type {
  BranchMetric,
  CollectionReport,
  RankedBranchMetric,
} from '../types/report';

export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCompactAmount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toFixed(0);
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0.00%';
  return `${value.toFixed(2)}%`;
}

export function tryParseCellNumber(value: string | number | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value === undefined || value === null) return null;
  const str = String(value).trim();
  if (!str || str === '-' || str === '--') return null;
  if (/[a-z]/i.test(str.replace(/n\/a/gi, ''))) return null;
  const cleaned = str.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatDynamicCell(
  value: string | number | undefined,
  headerName?: string
): string {
  if (value === undefined || value === null || value === '') return '-';
  const strVal = String(value).trim();
  if (strVal === '-' || strVal === '--') return '-';

  const parsedNum = tryParseCellNumber(value);
  if (parsedNum !== null) {
    const lowerHeader = (headerName ?? '').toLowerCase();
    const isCountCol =
      /(cust|customer|loan|count|no of|number|qty|staff|officer|center|clients)/i.test(
        lowerHeader
      ) && !/(amt|amount|bal|balance|due|paid|ratio|%|fee)/i.test(lowerHeader);

    // Note: header like "FullPaidCustomerCount" or "No of due customer count" or "NotPaidLoanCount" contains "Paid" or "Due"
    // so check explicitly if header ends with Count or contains LoanCount/CustomerCount
    const isExplicitCountCol =
      /(count|qty|officers|staff)$/i.test(lowerHeader.replace(/\s+/g, '')) ||
      /(loancount|customercount|customer count|loan count)/i.test(lowerHeader);

    if (isCountCol || isExplicitCountCol) {
      return formatCount(parsedNum);
    }
    if (/(ratio|%|pct|rate)/i.test(lowerHeader)) {
      return `${parsedNum.toFixed(2)}%`;
    }
    return formatAmount(parsedNum);
  }

  return strVal;
}

export interface AggregatedMetrics {
  dueCust: number;
  fullPaidCust: number;
  dueAmt: number;
  paidAmt: number;
  paidAmtWithOP: number;
  notPaidAmt: number;
  notPaidLoans: number;
  underpaidBal: number;
  colRatioNoOP: number;
  colRatioWithOP: number;
  notPaidRatio: number;
  topBranch: BranchMetric | null;
  bottomBranch: BranchMetric | null;
}

export function aggregateBranchMetrics(branches: BranchMetric[]): AggregatedMetrics {
  if (branches.length === 0) {
    return {
      dueCust: 0,
      fullPaidCust: 0,
      dueAmt: 0,
      paidAmt: 0,
      paidAmtWithOP: 0,
      notPaidAmt: 0,
      notPaidLoans: 0,
      underpaidBal: 0,
      colRatioNoOP: 0,
      colRatioWithOP: 0,
      notPaidRatio: 0,
      topBranch: null,
      bottomBranch: null,
    };
  }

  let dueCust = 0;
  let fullPaidCust = 0;
  let dueAmt = 0;
  let paidAmt = 0;
  let paidAmtWithOP = 0;
  let notPaidAmt = 0;
  let notPaidLoans = 0;
  let underpaidBal = 0;

  for (const row of branches) {
    dueCust += row.dueCust;
    fullPaidCust += row.fullPaidCust;
    dueAmt += row.dueAmt;
    paidAmt += row.paidAmt;
    paidAmtWithOP += row.paidAmtWithOP;
    notPaidAmt += row.notPaidAmt;
    notPaidLoans += row.notPaidLoans;
    underpaidBal += row.underpaidBal;
  }

  const colRatioNoOP =
    dueAmt > 0
      ? (paidAmt / dueAmt) * 100
      : branches.length === 1
      ? branches[0].colRatioNoOP
      : 0;

  const colRatioWithOP =
    dueAmt > 0
      ? (paidAmtWithOP / dueAmt) * 100
      : branches.length === 1
      ? branches[0].colRatioWithOP
      : 0;

  const notPaidRatio =
    dueAmt > 0
      ? (notPaidAmt / dueAmt) * 100
      : branches.length === 1
      ? branches[0].notPaidRatio
      : 0;

  const eligible = branches.filter((b) => b.dueAmt > 0);
  const sortedByRatio = [...eligible].sort((a, b) => b.colRatioNoOP - a.colRatioNoOP);

  const topBranch = sortedByRatio.length > 0 ? sortedByRatio[0] : null;
  const bottomBranch =
    sortedByRatio.length > 1
      ? sortedByRatio[sortedByRatio.length - 1]
      : sortedByRatio.length === 1
      ? sortedByRatio[0]
      : null;

  return {
    dueCust,
    fullPaidCust,
    dueAmt,
    paidAmt,
    paidAmtWithOP,
    notPaidAmt,
    notPaidLoans,
    underpaidBal,
    colRatioNoOP,
    colRatioWithOP,
    notPaidRatio,
    topBranch,
    bottomBranch,
  };
}

export function exportSummaryToCsv(
  report: CollectionReport,
  rows: RankedBranchMetric[]
): void {
  const excelCols =
    report.excelHeaders && report.excelHeaders.length > 0
      ? report.excelHeaders
      : ['Branch', 'DueAmount', 'PaidAmount', 'NotPaidAmt', 'CollectionRatioWithoutOP'];

  const headers = [
    'Rank',
    'Risk Status',
    'Risk Score',
    ...excelCols,
  ];

  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => {
      const excelValues = excelCols.map((col) => {
        if (r.rawCells && col in r.rawCells) {
          return r.rawCells[col];
        }
        return '';
      });
      return [
        r.performanceRank,
        r.riskLevel,
        r.riskScore,
        ...excelValues,
      ]
        .map(escapeCell)
        .join(',');
    }),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart =
    report.fromDate && report.toDate
      ? `${report.fromDate}_to_${report.toDate}`
      : report.label.replace(/[^a-z0-9-_]+/gi, '_');
  link.href = url;
  link.download = `CollectionPulse_${datePart}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
