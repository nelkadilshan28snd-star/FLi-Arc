import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns3,
  FileUp,
  FilterX,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type {
  CollectionReport,
  ColumnMapping,
  FilterRulesConfig,
  MappingFieldKey,
} from '../types/report';
import {
  type ExtendedParsedPreview,
  extractBranchesWithOptions,
  loadFilterRules,
  normalizeBranchKey,
  normalizeColKey,
  parseExcelBuffer,
  saveFilterRules,
} from '../utils/excelParser';
import { aggregateBranchMetrics, formatAmount, formatPercent } from '../utils/formatters';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportReport: (report: CollectionReport) => void;
  filterRulesStorageKey: string;
}

const FIELD_LABELS: Array<{ key: MappingFieldKey; label: string; required?: boolean }> = [
  { key: 'branch', label: 'Branch / Code', required: true },
  { key: 'dueAmt', label: 'Due Amount', required: true },
  { key: 'paidAmt', label: 'Paid Amount (No OP)', required: true },
  { key: 'dueCust', label: 'Due Customers' },
  { key: 'fullPaidCust', label: 'Full Paid Customers' },
  { key: 'paidAmtWithOP', label: 'Paid Amount (With OP)' },
  { key: 'notPaidAmt', label: 'Not Paid Amt (Arrears)' },
  { key: 'notPaidLoans', label: 'Not Paid Loans Count' },
  { key: 'underpaidBal', label: 'Underpaid Balance' },
  { key: 'colRatioNoOP', label: 'Col. Ratio (No OP) %' },
  { key: 'colRatioWithOP', label: 'Col. Ratio (With OP) %' },
  { key: 'notPaidRatio', label: 'Not Paid %' },
];

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function UploadModal({
  isOpen,
  onClose,
  onImportReport,
  filterRulesStorageKey,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fromDate, setFromDate] = useState<string>(getTodayDateString());
  const [toDate, setToDate] = useState<string>(getTodayDateString());
  const [reportLabel, setReportLabel] = useState<string>('');
  const [labelManuallyEdited, setLabelManuallyEdited] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [preview, setPreview] = useState<ExtendedParsedPreview | null>(null);
  const [rules, setRules] = useState<FilterRulesConfig>(() => loadFilterRules(filterRulesStorageKey));
  const [rowOverrides, setRowOverrides] = useState<Record<string, boolean>>({});
  const [rememberRules, setRememberRules] = useState(true);

  const [openSection, setOpenSection] = useState<'none' | 'columns' | 'rows' | 'mapping'>('none');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const today = getTodayDateString();
      setFromDate(today);
      setToDate(today);
      setReportLabel('');
      setLabelManuallyEdited(false);
      setSelectedFile(null);
      setFileBuffer(null);
      setPreview(null);
      setRules(loadFilterRules(filterRulesStorageKey));
      setRowOverrides({});
      setRememberRules(true);
      setOpenSection('none');
      setErrorMsg(null);
    }
  }, [isOpen, filterRulesStorageKey]);

  if (!isOpen) return null;

  const recomputePreview = (
    basePreview: ExtendedParsedPreview,
    nextActiveHeaders: string[],
    nextMapping: ColumnMapping,
    nextRules: FilterRulesConfig,
    nextOverrides: Record<string, boolean>
  ): ExtendedParsedPreview => {
    const updated = extractBranchesWithOptions({
      rawRows: basePreview.rawRows,
      headerRowIndex: basePreview.headerRowIndex,
      allHeaders: basePreview.allHeaders,
      activeHeaders: nextActiveHeaders,
      mapping: nextMapping,
      redRowIndices: basePreview.redRowIndices,
      rules: nextRules,
      manualOverrides: nextOverrides,
    });

    return {
      ...basePreview,
      activeHeaders: nextActiveHeaders,
      mapping: nextMapping,
      branches: updated.branches,
      detectedRows: updated.detectedRows,
      skippedSummaryRows: updated.skippedSummaryRows,
    };
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setIsParsing(true);
    setSelectedFile(file);
    setRowOverrides({});

    if (!labelManuallyEdited) {
      const stripped = file.name.replace(/\.(xlsx|xls|csv)$/i, '').trim();
      if (stripped) setReportLabel(stripped);
    }

    try {
      const currentRules = loadFilterRules(filterRulesStorageKey);
      setRules(currentRules);
      const buffer = await file.arrayBuffer();
      setFileBuffer(buffer);
      const parsed = await parseExcelBuffer(buffer, currentRules);
      setPreview(parsed);

      if (!parsed.mapping.branch) {
        setOpenSection('mapping');
        setErrorMsg(
          'Could not automatically detect the Branch column. Please select it below.'
        );
      } else if (parsed.branches.length === 0) {
        setOpenSection('rows');
        setErrorMsg(
          'All rows were excluded or none matched. Review Excluded Rows or Column Mapping below.'
        );
      }
    } catch (err) {
      setPreview(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to parse this file. Please ensure it is a valid .xlsx, .xls, or .csv file.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleSheetChange = async (sheetName: string) => {
    if (!fileBuffer) return;
    setErrorMsg(null);
    setIsParsing(true);
    setRowOverrides({});
    try {
      const parsed = await parseExcelBuffer(fileBuffer, rules, sheetName);
      setPreview(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to switch worksheet.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleToggleColumn = (header: string) => {
    if (!preview) return;
    if (header === preview.mapping.branch) return; // Always keep Branch column
    const exists = preview.activeHeaders.includes(header);
    const nextActive = exists
      ? preview.activeHeaders.filter((h) => h !== header)
      : preview.allHeaders.filter(
          (h) => preview.activeHeaders.includes(h) || h === header
        );
    setPreview(
      recomputePreview(preview, nextActive, preview.mapping, rules, rowOverrides)
    );
  };

  const handleSelectCoreColumnsOnly = () => {
    if (!preview) return;
    const coreHeaders = new Set<string>();
    const coreFields: MappingFieldKey[] = [
      'branch',
      'dueCust',
      'fullPaidCust',
      'dueAmt',
      'paidAmt',
      'notPaidAmt',
      'notPaidLoans',
      'underpaidBal',
      'colRatioNoOP',
      'colRatioWithOP',
      'notPaidRatio',
    ];
    coreFields.forEach((f) => {
      const col = preview.mapping[f];
      if (col) coreHeaders.add(col);
    });
    const nextActive = preview.allHeaders.filter((h) => coreHeaders.has(h));
    setPreview(
      recomputePreview(preview, nextActive, preview.mapping, rules, rowOverrides)
    );
  };

  const handleSelectAllColumns = () => {
    if (!preview) return;
    setPreview(
      recomputePreview(
        preview,
        [...preview.allHeaders],
        preview.mapping,
        rules,
        rowOverrides
      )
    );
  };

  const handleToggleRowExcluded = (branchName: string, currentlyExcluded: boolean) => {
    if (!preview) return;
    const key = normalizeBranchKey(branchName);
    const nextOverrides = {
      ...rowOverrides,
      [key]: !currentlyExcluded,
    };
    setRowOverrides(nextOverrides);
    setPreview(
      recomputePreview(
        preview,
        preview.activeHeaders,
        preview.mapping,
        rules,
        nextOverrides
      )
    );
  };

  const handleToggleAutoRule = (
    field: 'autoExcludeRedRows' | 'autoExcludeInactiveRows',
    checked: boolean
  ) => {
    if (!preview) return;
    const nextRules: FilterRulesConfig = {
      ...rules,
      [field]: checked,
    };
    setRules(nextRules);
    setPreview(
      recomputePreview(
        preview,
        preview.activeHeaders,
        preview.mapping,
        nextRules,
        rowOverrides
      )
    );
  };

  const handleMappingChange = (field: MappingFieldKey, headerValue: string) => {
    if (!preview) return;
    const nextMapping: ColumnMapping = {
      ...preview.mapping,
      [field]: headerValue === '' ? null : headerValue,
    };
    const updated = recomputePreview(
      preview,
      preview.activeHeaders,
      nextMapping,
      rules,
      rowOverrides
    );
    setPreview(updated);
    if (nextMapping.branch && updated.branches.length > 0) {
      setErrorMsg(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !preview) {
      setErrorMsg('Please select an Excel or CSV file first.');
      return;
    }
    if (!fromDate || !toDate) {
      setErrorMsg('Please select both From Date and To Date.');
      return;
    }
    if (fromDate > toDate) {
      setErrorMsg('From Date cannot be later than To Date.');
      return;
    }
    if (!preview.mapping.branch) {
      setOpenSection('mapping');
      setErrorMsg('Please map the Branch column before importing.');
      return;
    }
    if (preview.branches.length === 0) {
      setOpenSection('rows');
      setErrorMsg('No active branch rows remain after exclusions.');
      return;
    }

    const excludedRowsList = preview.detectedRows
      .filter((r) => r.excluded)
      .map((r) => r.branch);

    if (rememberRules) {
      const excludedSet = new Set(rules.excludedBranchNames.map(normalizeBranchKey));
      preview.detectedRows.forEach((r) => {
        const key = normalizeBranchKey(r.branch);
        if (r.excluded) {
          excludedSet.add(key);
        } else if (rowOverrides[key] === false) {
          // User explicitly restored this branch
          excludedSet.delete(key);
        }
      });

      const nextRules: FilterRulesConfig = {
        excludedBranchNames: Array.from(excludedSet),
        autoExcludeRedRows: rules.autoExcludeRedRows,
        autoExcludeInactiveRows: rules.autoExcludeInactiveRows,
        allowedColumnsNormalized: preview.activeHeaders.map(normalizeColKey),
      };
      saveFilterRules(nextRules, filterRulesStorageKey);
    }

    const rejectedHeaders = preview.allHeaders.filter(
      (h) => !preview.activeHeaders.includes(h)
    );

    const fallbackLabel =
      fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
    const trimmedLabel = reportLabel.trim() || fallbackLabel;

    const report: CollectionReport = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: trimmedLabel,
      fromDate,
      toDate,
      fileName: selectedFile.name,
      sheetName: preview.activeSheet,
      uploadedAt: new Date().toISOString(),
      excelHeaders: preview.activeHeaders,
      rejectedHeaders,
      excludedBranches: excludedRowsList,
      branches: preview.branches,
    };

    onImportReport(report);
  };

  const previewTotals = preview ? aggregateBranchMetrics(preview.branches) : null;
  const excludedCount = preview
    ? preview.detectedRows.filter((r) => r.excluded).length
    : 0;
  const rejectedColsCount = preview
    ? preview.allHeaders.length - preview.activeHeaders.length
    : 0;

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 my-auto">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <FileUp className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 id="upload-modal-title" className="text-lg font-bold text-slate-900">
              Upload Due &amp; Collection Excel / CSV
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="uploadFromDate"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                From Date
              </label>
              <input
                id="uploadFromDate"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="uploadToDate"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                To Date
              </label>
              <input
                id="uploadToDate"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="uploadReportLabel"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Report Title (Optional)
              </label>
              <input
                id="uploadReportLabel"
                type="text"
                value={reportLabel}
                onChange={(e) => {
                  setReportLabel(e.target.value);
                  setLabelManuallyEdited(true);
                }}
                placeholder="e.g. Nov Collection Report"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Drag & Drop Zone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50'
                : 'border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50/80'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
            <p className="text-sm font-semibold text-slate-800">
              {isParsing
                ? 'Analyzing workbook & filtering rules...'
                : selectedFile
                ? selectedFile.name
                : 'Click to select or drag & drop Excel / CSV file'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Automatically rejects red-highlighted rows &amp; unbolded columns (.xlsx, .xls, .csv)
            </p>
          </div>

          {preview && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              {/* Summary line */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900">
                  {preview.branches.length > 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>
                    {preview.branches.length} active branches
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-rose-700">
                    {excludedCount} excluded/red rows rejected
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-indigo-700">
                    {preview.activeHeaders.length}/{preview.allHeaders.length} columns active
                  </span>
                </div>

                {preview.sheetNames.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="sheetSelector"
                      className="text-xs font-medium text-slate-600"
                    >
                      Sheet:
                    </label>
                    <select
                      id="sheetSelector"
                      value={preview.activeSheet}
                      onChange={(e) => void handleSheetChange(e.target.value)}
                      className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs bg-white text-slate-800 font-medium"
                    >
                      {preview.sheetNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {previewTotals && preview.branches.length > 0 && (
                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Active Due Amount</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatAmount(previewTotals.dueAmt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Active Paid Amount</span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {formatAmount(previewTotals.paidAmt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Col. Ratio (No OP)</span>
                    <span className="font-mono tabular-nums font-semibold text-indigo-700">
                      {formatPercent(previewTotals.colRatioNoOP)}
                    </span>
                  </div>
                </div>
              )}

              {/* Action Accordion Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() =>
                    setOpenSection(openSection === 'columns' ? 'none' : 'columns')
                  }
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                    openSection === 'columns'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  <span>
                    Bold / Active Columns ({preview.activeHeaders.length}
                    {rejectedColsCount > 0 ? `, ${rejectedColsCount} rejected` : ''})
                  </span>
                  {openSection === 'columns' ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setOpenSection(openSection === 'rows' ? 'none' : 'rows')
                  }
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                    openSection === 'rows'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <FilterX className="w-3.5 h-3.5" />
                  <span>Rejected / Red Rows ({excludedCount})</span>
                  {openSection === 'rows' ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setOpenSection(openSection === 'mapping' ? 'none' : 'mapping')
                  }
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                    openSection === 'mapping'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>KPI Field Mapping</span>
                  {openSection === 'mapping' ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Panel 1: Bold / Active Columns Selection */}
              {openSection === 'columns' && (
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Select only Bold / Approved Columns to analyze (others are rejected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSelectCoreColumnsOnly}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Core KPIs Only
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={handleSelectAllColumns}
                        className="text-[11px] font-semibold text-slate-600 hover:underline"
                      >
                        Select All
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {preview.allHeaders.map((header) => {
                      const isChecked = preview.activeHeaders.includes(header);
                      const isBranchCol = header === preview.mapping.branch;
                      const isBoldInExcel = preview.boldHeaders.includes(header);
                      return (
                        <label
                          key={header}
                          className={`flex items-center gap-2 text-xs p-1.5 rounded border cursor-pointer ${
                            isChecked
                              ? 'bg-emerald-50/70 border-emerald-200 text-slate-900 font-medium'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isBranchCol}
                            onChange={() => handleToggleColumn(header)}
                            className="accent-emerald-600"
                          />
                          <span className="truncate" title={header}>
                            {header}
                          </span>
                          {isBoldInExcel && (
                            <span className="text-[10px] font-bold text-emerald-700 ml-auto shrink-0">
                              B
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Panel 2: Rejected / Red Rows Manager */}
              {openSection === 'rows' && (
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center gap-4 pb-2 border-b border-slate-100 text-xs">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rules.autoExcludeRedRows}
                        onChange={(e) =>
                          handleToggleAutoRule('autoExcludeRedRows', e.target.checked)
                        }
                        className="accent-rose-600"
                      />
                      <span>Auto-reject Red-highlighted Excel rows</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rules.autoExcludeInactiveRows}
                        onChange={(e) =>
                          handleToggleAutoRule('autoExcludeInactiveRows', e.target.checked)
                        }
                        className="accent-rose-600"
                      />
                      <span>Auto-reject 0-Paid / &le;5-Cust rows</span>
                    </label>
                  </div>

                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 pr-1">
                    {preview.detectedRows
                      .slice()
                      .sort((a, b) => Number(b.excluded) - Number(a.excluded))
                      .map((row) => (
                        <div
                          key={`${row.rowIndex}_${row.branch}`}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.excluded}
                              onChange={() =>
                                handleToggleRowExcluded(row.branch, row.excluded)
                              }
                              className="accent-rose-600"
                            />
                            <span
                              className={`font-medium ${
                                row.excluded
                                  ? 'text-rose-700 line-through'
                                  : 'text-slate-800'
                              }`}
                            >
                              {row.branch}
                            </span>
                          </label>
                          <span
                            className={`text-[11px] ${
                              row.excluded ? 'text-rose-600 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {row.excluded ? `Rejected (${row.reason})` : 'Included'}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Panel 3: KPI Column Mapping */}
              {openSection === 'mapping' && (
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto">
                  {FIELD_LABELS.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {field.label}
                        {field.required ? ' *' : ''}
                      </label>
                      <select
                        value={preview.mapping[field.key] ?? ''}
                        onChange={(e) => handleMappingChange(field.key, e.target.value)}
                        className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs bg-white text-slate-800"
                      >
                        <option value="">-- Not Mapped / Auto-Calculate --</option>
                        {preview.allHeaders.map((header) => (
                          <option key={header} value={header}>
                            {header}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {/* Permanent Rules Checkbox */}
              <div className="pt-1 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberRules}
                    onChange={(e) => setRememberRules(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>
                    Save rejected rows &amp; bold column rules permanently for all future uploads
                  </span>
                </label>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!preview || preview.branches.length === 0 || isParsing}
              className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-lg shadow-xs transition-colors"
            >
              Process &amp; Update Dashboard
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
