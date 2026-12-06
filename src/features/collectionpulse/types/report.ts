export type RiskLevel = 'Low Risk' | 'Moderate Risk' | 'High Risk' | 'Critical Risk';

export interface BranchMetric {
  branch: string;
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
  /** Only the approved/bolded cells from the uploaded Excel row */
  rawCells: Record<string, string | number>;
}

export interface RankedBranchMetric extends BranchMetric {
  performanceRank: number;
  riskRank: number;
  riskScore: number;
  riskLevel: RiskLevel;
  underpaidRatio: number;
  arrearsSharePct: number;
}

export interface CollectionReport {
  id: string;
  label: string;
  fromDate: string;
  toDate: string;
  fileName: string;
  sheetName?: string;
  uploadedAt: string;
  /** Active (bold/approved) Excel column headers included in the dashboard */
  excelHeaders: string[];
  /** Columns that were rejected/excluded */
  rejectedHeaders?: string[];
  /** Branch rows that were excluded (red-highlighted or matched exclusion rules) */
  excludedBranches?: string[];
  branches: BranchMetric[];
}

export type MappingFieldKey =
  | 'branch'
  | 'dueCust'
  | 'fullPaidCust'
  | 'dueAmt'
  | 'paidAmt'
  | 'paidAmtWithOP'
  | 'notPaidAmt'
  | 'notPaidLoans'
  | 'underpaidBal'
  | 'colRatioNoOP'
  | 'colRatioWithOP'
  | 'notPaidRatio';

export type ColumnMapping = Record<MappingFieldKey, string | null>;

export interface FilterRulesConfig {
  /** Exact/normalized branch names permanently excluded (red rows / non-branch rows) */
  excludedBranchNames: string[];
  /** Auto-reject rows with red fill or red font detected in .xlsx/.xls */
  autoExcludeRedRows: boolean;
  /** Auto-reject rows with 0 paid amount or <= 5 due customers (dummy/test rows) */
  autoExcludeInactiveRows: boolean;
  /** Normalized header names of approved/bolded columns; null means allow all unless bold detected */
  allowedColumnsNormalized: string[] | null;
}

export interface DetectedRowInfo {
  rowIndex: number;
  branch: string;
  isRedStyled: boolean;
  isZeroPaidOrTiny: boolean;
  isRuleExcluded: boolean;
  excluded: boolean;
  reason: string;
}

export interface ParsedSheetPreview {
  sheetNames: string[];
  activeSheet: string;
  allHeaders: string[];
  boldHeaders: string[];
  activeHeaders: string[];
  headerRowIndex: number;
  rawRows: unknown[][];
  mapping: ColumnMapping;
  detectedRows: DetectedRowInfo[];
  branches: BranchMetric[];
  skippedSummaryRows: number;
  hasStyleMetadata: boolean;
}
