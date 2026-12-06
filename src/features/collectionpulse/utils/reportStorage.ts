import type { CollectionReport } from '../types/report';

export function getCollectionPulseStorageKey(userId: string): string {
  return `fli-collectionpulse-report-${userId}`;
}

export function getCollectionPulseFilterRulesStorageKey(userId: string): string {
  return `fli-collectionpulse-filter-rules-${userId}`;
}

export function normalizeCollectionPulseReport(raw: unknown): CollectionReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const report = raw as Partial<CollectionReport>;
  if (!report.id || !Array.isArray(report.branches)) return null;

  const fallbackDate = report.uploadedAt ? report.uploadedAt.slice(0, 10) : '2026-12-01';
  const branches = report.branches.filter(branch =>
    branch && typeof branch.branch === 'string'
  ).map(branch => ({
    ...branch,
    rawCells:
      branch.rawCells && Object.keys(branch.rawCells).length > 0
        ? branch.rawCells
        : {
            Branch: branch.branch,
            'No of due customer count': branch.dueCust,
            DueAmount: branch.dueAmt,
            PaidAmount: branch.paidAmt,
            CollectionRatioWithoutOP: Number(branch.colRatioNoOP.toFixed(2)),
            NotPaidAmt: branch.notPaidAmt,
            NotPaidRatio: Number(branch.notPaidRatio.toFixed(2)),
            UnderPaidBalanceDue: branch.underpaidBal,
            CollectionRatioWithOP: Number(branch.colRatioWithOP.toFixed(2)),
          },
  }));

  const excelHeaders =
    Array.isArray(report.excelHeaders) && report.excelHeaders.length > 0
      ? report.excelHeaders
      : Object.keys(branches[0]?.rawCells ?? {});

  return {
    id: report.id,
    label: report.label ?? report.fileName ?? 'Uploaded Report',
    fromDate: report.fromDate ?? fallbackDate,
    toDate: report.toDate ?? fallbackDate,
    fileName: report.fileName ?? 'report.xlsx',
    sheetName: report.sheetName,
    uploadedAt: report.uploadedAt ?? new Date().toISOString(),
    excelHeaders,
    rejectedHeaders: report.rejectedHeaders,
    excludedBranches: report.excludedBranches,
    branches,
  };
}
