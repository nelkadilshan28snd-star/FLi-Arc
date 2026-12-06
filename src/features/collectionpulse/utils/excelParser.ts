import * as XLSX from 'xlsx';
import type {
  BranchMetric,
  ColumnMapping,
  DetectedRowInfo,
  FilterRulesConfig,
  MappingFieldKey,
  ParsedSheetPreview,
} from '../types/report';

const FILTER_RULES_STORAGE_KEY = 'collectionpulse_filter_rules_v1';

export const DEFAULT_EXCLUDED_BRANCHES = [
  'head office',
  'test branch',
  'finance',
  'mn',
  'hg',
  'co',
  'co2',
  'co3',
];

export function normalizeBranchKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeColKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function loadFilterRules(storageKey = FILTER_RULES_STORAGE_KEY): FilterRulesConfig {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return {
        excludedBranchNames: [...DEFAULT_EXCLUDED_BRANCHES],
        autoExcludeRedRows: true,
        autoExcludeInactiveRows: true,
        allowedColumnsNormalized: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<FilterRulesConfig>;
    return {
      excludedBranchNames: Array.isArray(parsed.excludedBranchNames)
        ? parsed.excludedBranchNames.map(normalizeBranchKey)
        : [...DEFAULT_EXCLUDED_BRANCHES],
      autoExcludeRedRows: parsed.autoExcludeRedRows ?? true,
      autoExcludeInactiveRows: parsed.autoExcludeInactiveRows ?? true,
      allowedColumnsNormalized: Array.isArray(parsed.allowedColumnsNormalized)
        ? parsed.allowedColumnsNormalized
        : null,
    };
  } catch {
    return {
      excludedBranchNames: [...DEFAULT_EXCLUDED_BRANCHES],
      autoExcludeRedRows: true,
      autoExcludeInactiveRows: true,
      allowedColumnsNormalized: null,
    };
  }
}

export function saveFilterRules(
  rules: FilterRulesConfig,
  storageKey = FILTER_RULES_STORAGE_KEY
): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(rules));
  } catch {
    // Ignore storage errors
  }
}

const HEADER_ALIASES: Record<MappingFieldKey, string[]> = {
  branch: [
    'branch',
    'branch code',
    'branch name',
    'br code',
    'br name',
    'brcode',
    'office',
    'unit',
    'center',
    'centre',
    'region',
  ],
  dueCust: [
    'no of due customer count',
    'due customer count',
    'due cust',
    'due cust.',
    'due customers',
    'due customer',
    'total cust',
    'total customers',
    'due count',
    'no of due cust',
    'total due cust',
  ],
  fullPaidCust: [
    'fullpaidcustomercount',
    'full paid customer count',
    'full paid cust',
    'full paid cust.',
    'full paid customers',
    'fully paid cust',
    'fully paid customers',
    'full paid',
    'paid cust',
    'paid customers',
  ],
  dueAmt: [
    'dueamount',
    'due amount',
    'due amt',
    'total due',
    'total due amount',
    'due',
    'demand',
    'total demand',
    'due balance',
  ],
  paidAmt: [
    'paidamount',
    'paid amount',
    'paid amt',
    'paid amount (no op)',
    'paid (no op)',
    'collected',
    'collected amount',
    'collection',
    'collection amount',
    'total paid',
    'total collected',
    'recovery',
  ],
  paidAmtWithOP: [
    'paid amount (with op)',
    'paid with op',
    'total paid (with op)',
    'collection with op',
    'total collection with op',
    'paid amt with op',
  ],
  notPaidAmt: [
    'notpaidamt',
    'not paid amt',
    'not paid amount',
    'not paid',
    'arrears',
    'arrears amt',
    'arrears amount',
    'unpaid amt',
    'unpaid amount',
    'overdue amt',
    'overdue amount',
  ],
  notPaidLoans: [
    'notpaidloancount',
    'not paid loan count',
    'not paid loans',
    'not paid loan',
    'not paid cust',
    'not paid customers',
    'arrears loans',
    'unpaid loans',
    'not paid count',
  ],
  underpaidBal: [
    'underpaidbalancedue',
    'underpaid balance due',
    'underpaid bal',
    'underpaid balance',
    'underpaid amt',
    'underpaid amount',
    'under paid bal',
    'under paid balance',
    'short paid',
    'partial paid bal',
  ],
  colRatioNoOP: [
    'collectionratiowithoutop',
    'collection ratio without op',
    'col. ratio (no op)',
    'col ratio (no op)',
    'collection ratio (no op)',
    'col ratio no op',
    'col. ratio no op',
    'collection ratio',
    'col ratio',
    'col. ratio',
    'collection %',
    'recovery %',
    'col %',
  ],
  colRatioWithOP: [
    'collectionratiowithop',
    'collection ratio with op',
    'col. ratio (with op)',
    'col ratio (with op)',
    'collection ratio (with op)',
    'col ratio with op',
    'col. ratio with op',
    'collection % (with op)',
    'with op %',
  ],
  notPaidRatio: [
    'notpaidratio',
    'not paid ratio',
    'not paid %',
    'not paid pct',
    'arrears %',
    'arrears ratio',
    'unpaid %',
  ],
};

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function stripPunctuation(value: string): string {
  return value.replace(/[^a-z0-9]/g, '').trim();
}

function matchFieldScore(header: string, field: MappingFieldKey): number {
  const norm = normalizeHeader(header);
  if (!norm) return 0;
  const stripped = stripPunctuation(norm);
  const aliases = HEADER_ALIASES[field];

  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    if (norm === alias) return 100 - i;
    if (stripped === stripPunctuation(alias)) return 95 - i;
  }

  for (let i = 0; i < aliases.length; i++) {
    const aliasStripped = stripPunctuation(aliases[i]);
    if (aliasStripped.length >= 4 && stripped.includes(aliasStripped)) {
      return 60 - i;
    }
  }
  return 0;
}

export function detectHeaderRowIndex(rows: unknown[][]): number {
  let bestIndex = 0;
  let bestScore = -1;

  const limit = Math.min(rows.length, 30);
  for (let r = 0; r < limit; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    let rowScore = 0;
    let nonEmptyCells = 0;
    const matchedFields = new Set<MappingFieldKey>();

    for (const cell of row) {
      const text = String(cell ?? '').trim();
      if (!text || !Number.isNaN(Number(text))) continue;
      nonEmptyCells++;

      let cellBestField: MappingFieldKey | null = null;
      let cellBestScore = 0;
      for (const field of Object.keys(HEADER_ALIASES) as MappingFieldKey[]) {
        const s = matchFieldScore(text, field);
        if (s > cellBestScore) {
          cellBestScore = s;
          cellBestField = field;
        }
      }
      if (cellBestField && cellBestScore >= 50 && !matchedFields.has(cellBestField)) {
        matchedFields.add(cellBestField);
        rowScore += cellBestScore;
      }
    }

    if (matchedFields.has('branch')) rowScore += 40;
    if (matchedFields.has('dueAmt')) rowScore += 30;
    if (matchedFields.has('paidAmt')) rowScore += 30;

    if (nonEmptyCells >= 2 && rowScore > bestScore) {
      bestScore = rowScore;
      bestIndex = r;
    }
  }

  return bestIndex;
}

export function buildHeadersFromRow(row: unknown[]): string[] {
  let lastNonEmpty = row.length - 1;
  while (lastNonEmpty >= 0 && String(row[lastNonEmpty] ?? '').trim() === '') {
    lastNonEmpty--;
  }
  const sliced = row.slice(0, Math.max(0, lastNonEmpty + 1));

  const seen = new Map<string, number>();
  return sliced.map((cell, idx) => {
    const raw = String(cell ?? '').trim();
    const base = raw || `Column ${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    branch: null,
    dueCust: null,
    fullPaidCust: null,
    dueAmt: null,
    paidAmt: null,
    paidAmtWithOP: null,
    notPaidAmt: null,
    notPaidLoans: null,
    underpaidBal: null,
    colRatioNoOP: null,
    colRatioWithOP: null,
    notPaidRatio: null,
  };

  const usedHeaders = new Set<string>();
  const fields = Object.keys(HEADER_ALIASES) as MappingFieldKey[];

  const candidates: Array<{ field: MappingFieldKey; header: string; score: number }> = [];
  for (const field of fields) {
    for (const header of headers) {
      const score = matchFieldScore(header, field);
      if (score >= 45) {
        candidates.push({ field, header, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  for (const c of candidates) {
    if (mapping[c.field] === null && !usedHeaders.has(c.header)) {
      mapping[c.field] = c.header;
      usedHeaders.add(c.header);
    }
  }

  return mapping;
}

export function parseNumericValue(raw: unknown): { value: number; hasPercentSign: boolean } {
  if (typeof raw === 'number') {
    return { value: Number.isFinite(raw) ? raw : 0, hasPercentSign: false };
  }
  const str = String(raw ?? '').trim();
  if (!str || str === '-' || str === '--' || str.toLowerCase() === 'n/a') {
    return { value: 0, hasPercentSign: false };
  }

  const hasPercentSign = str.includes('%');
  const isParenNegative = /^\(.*\)$/.test(str);
  const cleaned = str.replace(/[^0-9.-]/g, '');
  let num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num)) num = 0;
  if (isParenNegative && num > 0) num = -num;

  return { value: num, hasPercentSign };
}

function isSummaryOrEmptyBranch(branchName: string): boolean {
  const norm = branchName.trim().toLowerCase();
  if (!norm) return true;
  const exactIgnore = [
    'total',
    'grand total',
    'company total',
    'all branches',
    'sub total',
    'subtotal',
    'overall',
    'summary',
    'total:',
    'grand total:',
  ];
  if (exactIgnore.includes(norm)) return true;
  if (/^(grand\s+)?total\b/.test(norm) || /\btotal\s*$/.test(norm)) return true;
  return false;
}

function sanitizeCellValue(val: unknown): string | number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : '';
  }
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function isRedHex(hexInput: unknown): boolean {
  if (!hexInput || typeof hexInput !== 'string') return false;
  let hex = hexInput.trim().replace(/^#/, '');
  if (hex.length === 8) {
    // Strip alpha prefix (AARRGGBB)
    hex = hex.slice(2);
  }
  if (hex.length !== 6) return false;
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return false;

  // Distinctly red / pink / salmon fill or red font
  // Exclude white (#FFFFFF) or gray where R≈G≈B
  return r >= 165 && r - g >= 35 && r - b >= 35;
}

interface SheetStyleAnalysis {
  hasStyleMetadata: boolean;
  boldHeaders: string[];
  redRowIndices: Set<number>;
}

function inspectWorksheetStyles(
  worksheet: XLSX.WorkSheet,
  headerRowIndex: number,
  headers: string[],
  rowCount: number
): SheetStyleAnalysis {
  const boldHeaders: string[] = [];
  const redRowIndices = new Set<number>();
  let styleObjectsFound = 0;

  // 1. Inspect header row for bold columns
  for (let c = 0; c < headers.length; c++) {
    const addr = XLSX.utils.encode_cell({ r: headerRowIndex, c });
    const cell = worksheet[addr] as (XLSX.CellObject & { s?: Record<string, any> }) | undefined;
    if (cell?.s) {
      styleObjectsFound++;
      if (cell.s.font?.bold === true) {
        boldHeaders.push(headers[c]);
      }
    }
  }

  // 2. Inspect data rows for red fill or red font
  for (let r = headerRowIndex + 1; r < rowCount; r++) {
    let redCellHits = 0;
    let firstCellIsRed = false;
    const colsToCheck = Math.min(headers.length, 18);

    for (let c = 0; c < colsToCheck; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[addr] as (XLSX.CellObject & { s?: Record<string, any> }) | undefined;
      if (!cell?.s) continue;
      styleObjectsFound++;

      const fgRgb = cell.s.fill?.fgColor?.rgb ?? cell.s.fgColor?.rgb;
      const bgRgb = cell.s.fill?.bgColor?.rgb ?? cell.s.bgColor?.rgb;
      const fontRgb = cell.s.font?.color?.rgb;

      const cellRed = isRedHex(fgRgb) || isRedHex(bgRgb) || isRedHex(fontRgb);
      if (cellRed) {
        redCellHits++;
        if (c === 0) firstCellIsRed = true;
      }
    }

    if (firstCellIsRed || redCellHits >= 2) {
      redRowIndices.add(r);
    }
  }

  return {
    hasStyleMetadata: styleObjectsFound > 0,
    boldHeaders,
    redRowIndices,
  };
}

export function extractBranchesWithOptions(params: {
  rawRows: unknown[][];
  headerRowIndex: number;
  allHeaders: string[];
  activeHeaders: string[];
  mapping: ColumnMapping;
  redRowIndices: Set<number>;
  rules: FilterRulesConfig;
  manualOverrides?: Record<string, boolean>; // branch -> true=exclude, false=include
}): {
  branches: BranchMetric[];
  detectedRows: DetectedRowInfo[];
  skippedSummaryRows: number;
} {
  const {
    rawRows,
    headerRowIndex,
    allHeaders,
    activeHeaders,
    mapping,
    redRowIndices,
    rules,
    manualOverrides,
  } = params;

  const headerIdxMap = new Map<string, number>();
  allHeaders.forEach((h, i) => headerIdxMap.set(h, i));

  const activeHeaderSet = new Set(activeHeaders);
  const excludedRuleSet = new Set(rules.excludedBranchNames.map(normalizeBranchKey));

  const getCell = (row: unknown[], field: MappingFieldKey): unknown => {
    const colName = mapping[field];
    if (!colName) return undefined;
    const idx = headerIdxMap.get(colName);
    return idx !== undefined ? row[idx] : undefined;
  };

  let skippedSummaryRows = 0;
  const detectedRows: DetectedRowInfo[] = [];

  interface TempRow {
    branch: string;
    dueCust: number;
    fullPaidCust: number;
    dueAmt: number;
    paidAmt: number;
    paidAmtWithOP: number | null;
    notPaidAmt: number | null;
    notPaidLoans: number;
    underpaidBal: number;
    colRatioNoOPRaw: { value: number; hasPercentSign: boolean } | null;
    colRatioWithOPRaw: { value: number; hasPercentSign: boolean } | null;
    notPaidRatioRaw: { value: number; hasPercentSign: boolean } | null;
    rawCells: Record<string, string | number>;
  }

  const tempRows: TempRow[] = [];

  for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;
    const hasAnyValue = row.some((c) => String(c ?? '').trim() !== '');
    if (!hasAnyValue) continue;

    const rawBranch = String(getCell(row, 'branch') ?? '').trim();
    if (isSummaryOrEmptyBranch(rawBranch)) {
      if (rawBranch) skippedSummaryRows++;
      continue;
    }

    const dueCust = Math.round(parseNumericValue(getCell(row, 'dueCust')).value);
    const fullPaidCust = Math.round(parseNumericValue(getCell(row, 'fullPaidCust')).value);
    const dueAmt = parseNumericValue(getCell(row, 'dueAmt')).value;
    const paidAmt = parseNumericValue(getCell(row, 'paidAmt')).value;
    const paidAmtWithOP = mapping.paidAmtWithOP
      ? parseNumericValue(getCell(row, 'paidAmtWithOP')).value
      : null;
    const notPaidAmt = mapping.notPaidAmt
      ? parseNumericValue(getCell(row, 'notPaidAmt')).value
      : null;
    const notPaidLoans = Math.round(parseNumericValue(getCell(row, 'notPaidLoans')).value);
    const underpaidBal = parseNumericValue(getCell(row, 'underpaidBal')).value;

    const colRatioNoOPRaw = mapping.colRatioNoOP
      ? parseNumericValue(getCell(row, 'colRatioNoOP'))
      : null;
    const colRatioWithOPRaw = mapping.colRatioWithOP
      ? parseNumericValue(getCell(row, 'colRatioWithOP'))
      : null;
    const notPaidRatioRaw = mapping.notPaidRatio
      ? parseNumericValue(getCell(row, 'notPaidRatio'))
      : null;

    if (
      dueAmt === 0 &&
      paidAmt === 0 &&
      dueCust === 0 &&
      (rawBranch.length > 45 || rawBranch.toLowerCase().startsWith('note'))
    ) {
      continue;
    }

    const normBranch = normalizeBranchKey(rawBranch);
    const isRedStyled = redRowIndices.has(r);
    const isRuleExcluded = excludedRuleSet.has(normBranch);
    const isZeroPaidOrTiny = paidAmt <= 0 || dueCust <= 5;

    let excluded = false;
    const reasons: string[] = [];

    if (manualOverrides && normBranch in manualOverrides) {
      excluded = manualOverrides[normBranch];
      if (excluded) reasons.push('Manually excluded');
    } else {
      if (rules.autoExcludeRedRows && isRedStyled) {
        excluded = true;
        reasons.push('Red-highlighted row');
      }
      if (isRuleExcluded) {
        excluded = true;
        reasons.push('Saved exclusion list');
      }
      if (rules.autoExcludeInactiveRows && isZeroPaidOrTiny) {
        excluded = true;
        reasons.push(paidAmt <= 0 ? 'Zero Paid Amount' : '<= 5 Due Customers');
      }
    }

    detectedRows.push({
      rowIndex: r,
      branch: rawBranch,
      isRedStyled,
      isZeroPaidOrTiny,
      isRuleExcluded,
      excluded,
      reason: reasons.join(' · ') || 'Active branch',
    });

    if (excluded) {
      continue;
    }

    // Store ONLY the approved/bolded Excel columns
    const rawCells: Record<string, string | number> = {};
    allHeaders.forEach((h, idx) => {
      if (activeHeaderSet.has(h)) {
        rawCells[h] = sanitizeCellValue(row[idx]);
      }
    });

    tempRows.push({
      branch: rawBranch,
      dueCust,
      fullPaidCust,
      dueAmt,
      paidAmt,
      paidAmtWithOP,
      notPaidAmt,
      notPaidLoans,
      underpaidBal,
      colRatioNoOPRaw,
      colRatioWithOPRaw,
      notPaidRatioRaw,
      rawCells,
    });
  }

  const shouldScaleRatioColumn = (
    items: Array<{ value: number; hasPercentSign: boolean } | null>
  ): boolean => {
    const valid = items.filter((x): x is { value: number; hasPercentSign: boolean } => x !== null);
    if (valid.length === 0) return false;
    if (valid.some((x) => x.hasPercentSign)) return false;
    const nonZero = valid.filter((x) => x.value > 0);
    if (nonZero.length === 0) return false;
    return nonZero.every((x) => x.value <= 1.05);
  };

  const scaleNoOP = shouldScaleRatioColumn(tempRows.map((r) => r.colRatioNoOPRaw));
  const scaleWithOP = shouldScaleRatioColumn(tempRows.map((r) => r.colRatioWithOPRaw));
  const scaleNotPaid = shouldScaleRatioColumn(tempRows.map((r) => r.notPaidRatioRaw));

  const branches: BranchMetric[] = tempRows.map((r) => {
    const notPaidAmt =
      r.notPaidAmt !== null
        ? r.notPaidAmt
        : Math.max(0, r.dueAmt - r.paidAmt - r.underpaidBal);

    const colRatioNoOP = r.colRatioNoOPRaw
      ? r.colRatioNoOPRaw.value * (scaleNoOP ? 100 : 1)
      : r.dueAmt > 0
      ? (r.paidAmt / r.dueAmt) * 100
      : 0;

    const colRatioWithOP = r.colRatioWithOPRaw
      ? r.colRatioWithOPRaw.value * (scaleWithOP ? 100 : 1)
      : r.paidAmtWithOP !== null && r.dueAmt > 0
      ? (r.paidAmtWithOP / r.dueAmt) * 100
      : colRatioNoOP;

    const paidAmtWithOP =
      r.paidAmtWithOP !== null
        ? r.paidAmtWithOP
        : r.dueAmt > 0 && colRatioWithOP > colRatioNoOP
        ? (colRatioWithOP / 100) * r.dueAmt
        : r.paidAmt;

    const notPaidRatio = r.notPaidRatioRaw
      ? r.notPaidRatioRaw.value * (scaleNotPaid ? 100 : 1)
      : r.dueAmt > 0
      ? (notPaidAmt / r.dueAmt) * 100
      : 0;

    return {
      branch: r.branch,
      dueCust: r.dueCust,
      fullPaidCust: r.fullPaidCust,
      dueAmt: r.dueAmt,
      paidAmt: r.paidAmt,
      paidAmtWithOP,
      notPaidAmt,
      notPaidLoans: r.notPaidLoans,
      underpaidBal: r.underpaidBal,
      colRatioNoOP,
      colRatioWithOP,
      notPaidRatio,
      rawCells: r.rawCells,
    };
  });

  return { branches, detectedRows, skippedSummaryRows };
}

export interface ExtendedParsedPreview extends ParsedSheetPreview {
  redRowIndices: Set<number>;
}

export async function parseExcelBuffer(
  buffer: ArrayBuffer,
  rules: FilterRulesConfig,
  requestedSheet?: string
): Promise<ExtendedParsedPreview> {
  const workbook = XLSX.read(buffer, { type: 'array', cellStyles: true });
  const sheetNames = workbook.SheetNames;
  if (sheetNames.length === 0) {
    throw new Error('The uploaded workbook does not contain any worksheets.');
  }

  const activeSheet =
    requestedSheet && sheetNames.includes(requestedSheet) ? requestedSheet : sheetNames[0];
  const worksheet = workbook.Sheets[activeSheet];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  if (rawRows.length < 2) {
    throw new Error('The selected worksheet appears empty or has no data rows.');
  }

  const headerRowIndex = detectHeaderRowIndex(rawRows);
  const allHeaders = buildHeadersFromRow(rawRows[headerRowIndex] ?? []);
  const styleInfo = inspectWorksheetStyles(
    worksheet,
    headerRowIndex,
    allHeaders,
    rawRows.length
  );

  const EXCLUDED_COL_KEYS = new Set([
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

  // Determine active (bold/approved) headers:
  // 1. If Excel has a bold subset of headers (boldHeaders.length > 0 && < allHeaders.length), use those bold headers!
  // 2. Else if saved rules specify allowedColumnsNormalized, match those!
  // 3. Else default to the 8 core bold columns (excluding customer/loan/underpaid/overpaid/fees columns).
  const mapping = autoDetectColumnMapping(allHeaders);
  let activeHeaders = allHeaders.filter((h) => !EXCLUDED_COL_KEYS.has(normalizeColKey(h)));
  const hasBoldSubset =
    styleInfo.boldHeaders.length > 0 && styleInfo.boldHeaders.length < allHeaders.length;

  if (hasBoldSubset) {
    const boldSet = new Set(styleInfo.boldHeaders);
    activeHeaders = allHeaders.filter(
      (h) =>
        (boldSet.has(h) || h === mapping.branch) &&
        !EXCLUDED_COL_KEYS.has(normalizeColKey(h))
    );
  } else if (rules.allowedColumnsNormalized && rules.allowedColumnsNormalized.length > 0) {
    const allowedSet = new Set(
      rules.allowedColumnsNormalized.filter((k) => !EXCLUDED_COL_KEYS.has(k))
    );
    const matched = allHeaders.filter((h) => allowedSet.has(normalizeColKey(h)));
    if (matched.length > 0) {
      activeHeaders = allHeaders.filter(
        (h) => allowedSet.has(normalizeColKey(h)) || h === mapping.branch
      );
    }
  } else {
    const defaultBoldSet = new Set(
      [
        mapping.branch,
        mapping.dueAmt,
        mapping.paidAmt,
        mapping.colRatioNoOP,
        mapping.notPaidAmt,
        mapping.notPaidLoans,
        mapping.notPaidRatio,
        mapping.colRatioWithOP,
      ].filter((x): x is string => Boolean(x))
    );
    if (defaultBoldSet.size >= 4) {
      activeHeaders = allHeaders.filter((h) => defaultBoldSet.has(h));
    }
  }
  const { branches, detectedRows, skippedSummaryRows } = extractBranchesWithOptions({
    rawRows,
    headerRowIndex,
    allHeaders,
    activeHeaders,
    mapping,
    redRowIndices: styleInfo.redRowIndices,
    rules,
  });

  return {
    sheetNames,
    activeSheet,
    allHeaders,
    boldHeaders: styleInfo.boldHeaders,
    activeHeaders,
    headerRowIndex,
    rawRows,
    mapping,
    detectedRows,
    branches,
    skippedSummaryRows,
    hasStyleMetadata: styleInfo.hasStyleMetadata,
    redRowIndices: styleInfo.redRowIndices,
  };
}
