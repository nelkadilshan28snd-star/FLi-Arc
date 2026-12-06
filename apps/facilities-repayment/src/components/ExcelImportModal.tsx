import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import {
  Category,
  Facility,
  ImportTargetField,
  PaymentMode,
} from "../types/finance";
import {
  autoDetectColumnMapping,
  buildFacilityFromScheduleBlock,
  downloadExcelTemplate,
  downloadInstallmentScheduleTemplate,
  fmtRs,
  generateSchedule,
  mergeScheduleIntoFacility,
  parseMoney,
  parsePastedSpreadsheet,
  parseScheduleBlocksFromGrid,
  parseWorkbookFile,
  r2,
} from "../utils/finance";

interface ExcelImportModalProps {
  isOpen: boolean;
  existingCategories: Category[];
  existingFacilities: Facility[];
  defaultCategoryCode?: string;
  initialTargetFacilityId?: string | null;
  onClose: () => void;
  onImport: (payload: {
    categories: Category[];
    facilities: Facility[];
    addedCount: number;
    updatedCount: number;
    focusFacilityId?: string;
    focusCategoryCode?: string;
  }) => void;
}

const TARGET_FIELD_OPTIONS: { value: ImportTargetField; label: string }[] = [
  { value: "IGNORE", label: "Ignore column" },
  { value: "id", label: "Facility ID" },
  { value: "category", label: "Category (Loan / Lease)" },
  { value: "name", label: "Loan / Lease Name" },
  { value: "contractNo", label: "Contract No" },
  { value: "lender", label: "Lender / Bank" },
  { value: "principal", label: "Principal / Capital" },
  { value: "remainingCapital", label: "Remaining Capital" },
  { value: "remainingInterest", label: "Remaining Interest" },
  { value: "rate", label: "Interest Rate (%)" },
  { value: "months", label: "Tenure (Months)" },
  { value: "startDate", label: "Start Date" },
];

const SAMPLE_PASTE_TEXT = [
  "LOAN REPAYMENT SCHEDULE - SAMPATH BANK 90 MN,,,,,,10.32%",
  "Installment Date,Installment,Interest,Capital,Balance,Payment Mode,Ref / Cheque No,Payment / Cheque Date,Status",
  ",,,90000000.00,,,,,",
  "2026-12-01,8222169.86,722169.86,7500000.00,82500000.00,STANDING ORDER,SO-SAMPATH-01,2026-12-01,PENDING",
  "2027-01-01,8232916.44,732916.44,7500000.00,75000000.00,PDC CHEQUE,CHQ-445012,2027-01-01,PDC",
].join("\n");

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  existingCategories,
  existingFacilities,
  defaultCategoryCode,
  initialTargetFacilityId,
  onClose,
  onImport,
}) => {
  const [sourceMode, setSourceMode] = useState<"UPLOAD" | "PASTE">("UPLOAD");
  const [importLayout, setImportLayout] = useState<"AUTO" | "SCHEDULE" | "SUMMARY">("AUTO");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetsData, setSheetsData] = useState<Record<string, string[][]>>({});
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [uploadedFileName, setUploadedFileName] = useState<string>("");

  const [pasteText, setPasteText] = useState("");
  const [hasHeaders, setHasHeaders] = useState(true);
  const [columnMap, setColumnMap] = useState<ImportTargetField[]>([]);
  const [autoGenerateMissingSchedules, setAutoGenerateMissingSchedules] =
    useState(true);
  const [parseError, setParseError] = useState("");

  // Schedule destination controls
  const [scheduleDest, setScheduleDest] = useState<"NEW_FACILITY" | "EXISTING_FACILITY">(
    "NEW_FACILITY"
  );
  const [targetCategoryCode, setTargetCategoryCode] = useState<string>("AUTO");
  const [targetFacilityId, setTargetFacilityId] = useState<string>("");
  const [mergeMode, setMergeMode] = useState<"REPLACE" | "APPEND">("REPLACE");
  const [importAllSheets, setImportAllSheets] = useState(true);
  const [useSheetTabAsName, setUseSheetTabAsName] = useState(true);
  const [keepAllPending, setKeepAllPending] = useState(true);
  const [fallbackPayMode, setFallbackPayMode] = useState<
    "AUTO" | "STANDING_ORDER" | "PDC_CHEQUE" | "CASH"
  >("AUTO");

  useEffect(() => {
    if (!isOpen) return;
    if (initialTargetFacilityId) {
      setScheduleDest("EXISTING_FACILITY");
      setTargetFacilityId(initialTargetFacilityId);
      setImportLayout("SCHEDULE");
      setImportAllSheets(false);
    } else {
      setScheduleDest("NEW_FACILITY");
      setTargetFacilityId(existingFacilities[0]?.id || "");
      setTargetCategoryCode(defaultCategoryCode || "AUTO");
      setImportAllSheets(true);
    }
    setParseError("");
  }, [isOpen, initialTargetFacilityId, defaultCategoryCode, existingFacilities]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const rawRows: string[][] = useMemo(() => {
    if (sourceMode === "UPLOAD") {
      return activeSheet ? sheetsData[activeSheet] || [] : [];
    }
    return parsePastedSpreadsheet(pasteText);
  }, [sourceMode, activeSheet, sheetsData, pasteText]);

  const detectedScheduleBlocks = useMemo(() => {
    const blocks =
      sourceMode === "UPLOAD" &&
      importAllSheets &&
      sheetNames.length > 1 &&
      scheduleDest === "NEW_FACILITY"
        ? sheetNames.flatMap((sName) =>
            parseScheduleBlocksFromGrid(sheetsData[sName] || [], sName, {
              keepAllPending,
              preferSheetNameAsTitle: useSheetTabAsName,
            })
          )
        : parseScheduleBlocksFromGrid(
            rawRows,
            activeSheet || uploadedFileName || "Imported Schedule",
            {
              keepAllPending,
              preferSheetNameAsTitle:
                sourceMode === "UPLOAD" ? useSheetTabAsName : false,
            }
          );

    if (fallbackPayMode === "AUTO") return blocks;
    const modeToApply: PaymentMode = fallbackPayMode;
    return blocks.map((b) => ({
      ...b,
      rows: b.rows.map((r) =>
        r.paymentMode ? r : { ...r, paymentMode: modeToApply }
      ),
    }));
  }, [
    sourceMode,
    importAllSheets,
    sheetNames,
    scheduleDest,
    sheetsData,
    rawRows,
    activeSheet,
    uploadedFileName,
    keepAllPending,
    useSheetTabAsName,
    fallbackPayMode,
  ]);

  const effectiveMode: "SCHEDULE" | "SUMMARY" = useMemo(() => {
    if (importLayout === "SCHEDULE") return "SCHEDULE";
    if (importLayout === "SUMMARY") return "SUMMARY";
    return detectedScheduleBlocks.length > 0 ? "SCHEDULE" : "SUMMARY";
  }, [importLayout, detectedScheduleBlocks.length]);

  const nonEmptyRows = useMemo(
    () => rawRows.filter((row) => row.some((c) => c !== "")),
    [rawRows]
  );

  const headers = useMemo(() => {
    if (nonEmptyRows.length === 0) return [];
    if (hasHeaders) return nonEmptyRows[0];
    return nonEmptyRows[0].map((_, idx) => `Column ${idx + 1}`);
  }, [nonEmptyRows, hasHeaders]);

  const dataRows = useMemo(() => {
    if (nonEmptyRows.length === 0) return [];
    return hasHeaders ? nonEmptyRows.slice(1) : nonEmptyRows;
  }, [nonEmptyRows, hasHeaders]);

  useEffect(() => {
    if (headers.length === 0) {
      setColumnMap([]);
      return;
    }
    setColumnMap(autoDetectColumnMapping(headers));
  }, [headers]);

  const parsedSummaryPreview = useMemo(() => {
    return dataRows.map((row, idx) => {
      const record: Record<string, string> = {};
      columnMap.forEach((field, colIdx) => {
        if (field !== "IGNORE") {
          record[field] = (row[colIdx] ?? "").trim();
        }
      });

      const id = record.id || `XLS-${idx + 1}`;
      const catRaw = record.category || "Loan";
      const catCode = catRaw.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
      const principal = parseMoney(record.principal);
      const remCap =
        record.remainingCapital !== undefined && record.remainingCapital !== ""
          ? parseMoney(record.remainingCapital)
          : principal;
      const remInt = parseMoney(record.remainingInterest);
      const rate = parseMoney(record.rate);
      const months = Math.max(0, Math.floor(parseMoney(record.months)));
      const startDate = record.startDate || "2026-12-01";
      const exists = existingFacilities.some((f) => f.id === id);

      return {
        id,
        categoryCode: catCode || "LOAN",
        categoryName: catRaw || "Loan",
        name: record.name || id,
        contractNo: record.contractNo || "-",
        lender: record.lender || "-",
        principal,
        remainingCapital: remCap,
        remainingInterest: remInt,
        rate,
        months,
        startDate,
        exists,
      };
    });
  }, [dataRows, columnMap, existingFacilities]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError("");
    try {
      const parsed = await parseWorkbookFile(file);
      if (parsed.sheetNames.length === 0) {
        setParseError("No readable worksheets found in that file.");
        return;
      }
      setUploadedFileName(file.name);
      setSheetNames(parsed.sheetNames);
      setSheetsData(parsed.sheets);
      setActiveSheet(parsed.sheetNames[0]);
      setImportLayout("AUTO");
    } catch {
      setParseError(
        "Could not read that file. Please upload a valid .xlsx, .xls, or .csv file."
      );
    }
    e.target.value = "";
  };

  const handleCommitImport = () => {
    const nextCategories = [...existingCategories];
    const nextFacilities = [...existingFacilities];
    let addedCount = 0;
    let updatedCount = 0;
    let focusFacilityId: string | undefined;
    let focusCategoryCode: string | undefined;

    if (effectiveMode === "SCHEDULE" && detectedScheduleBlocks.length > 0) {
      if (scheduleDest === "EXISTING_FACILITY" && targetFacilityId) {
        const idx = nextFacilities.findIndex((f) => f.id === targetFacilityId);
        if (idx >= 0) {
          const allRows = detectedScheduleBlocks.flatMap((b) => b.rows);
          nextFacilities[idx] = mergeScheduleIntoFacility(
            nextFacilities[idx],
            allRows,
            mergeMode
          );
          updatedCount = 1;
          focusFacilityId = nextFacilities[idx].id;
          focusCategoryCode = nextFacilities[idx].category;
        }
      } else {
        const chosenCat =
          targetCategoryCode !== "AUTO"
            ? nextCategories.find((c) => c.code === targetCategoryCode)
            : undefined;

        detectedScheduleBlocks.forEach((block, idx) => {
          const catCode = chosenCat?.code || block.categoryCode;
          const catName = chosenCat?.name || block.categoryName;
          if (!nextCategories.some((c) => c.code === catCode)) {
            nextCategories.push({ code: catCode, name: catName });
          }
          const prefix =
            catCode === "LEASE" ? "LS" : catCode.slice(0, 2) || "LN";
          const newId = `${prefix}-${Date.now().toString().slice(-4)}-${idx + 1}`;
          const built = buildFacilityFromScheduleBlock(
            block,
            newId,
            uploadedFileName || "Pasted_Schedule.csv",
            chosenCat
          );
          nextFacilities.unshift(built);
          addedCount++;
          if (!focusFacilityId) {
            focusFacilityId = built.id;
            focusCategoryCode = built.category;
          }
        });
      }
    } else {
      if (parsedSummaryPreview.length === 0) return;

      parsedSummaryPreview.forEach((item) => {
        if (!nextCategories.some((c) => c.code === item.categoryCode)) {
          nextCategories.push({
            code: item.categoryCode,
            name: item.categoryName,
          });
        }

        const existingIdx = nextFacilities.findIndex((f) => f.id === item.id);
        const existing =
          existingIdx >= 0 ? nextFacilities[existingIdx] : undefined;

        let schedule = existing?.schedule ?? [];
        let remInt = item.remainingInterest;

        if (
          schedule.length === 0 &&
          autoGenerateMissingSchedules &&
          item.principal > 0 &&
          item.months > 0
        ) {
          const gen = generateSchedule({
            principal: item.principal,
            annualRate: item.rate,
            months: item.months,
            method: "REDUCING",
            startDate: item.startDate,
          });
          schedule = gen.schedule;
          if (remInt === 0) remInt = gen.totalInterest;
        }

        const facilityObj: Facility = {
          id: item.id,
          category: item.categoryCode,
          name: item.name,
          contractNo: item.contractNo,
          lender: item.lender,
          principal: r2(item.principal),
          remainingCapital: r2(item.remainingCapital),
          remainingInterest: r2(remInt),
          startDate: item.startDate,
          rate: item.rate || existing?.rate,
          months: item.months || existing?.months,
          method: existing?.method || "REDUCING",
          doc: existing?.doc || {
            name: uploadedFileName || "Imported_Record.pdf",
            url: "#",
          },
          schedule,
          payments: existing?.payments || [],
        };

        if (existingIdx >= 0) {
          nextFacilities[existingIdx] = facilityObj;
          updatedCount++;
        } else {
          nextFacilities.unshift(facilityObj);
          addedCount++;
        }
        if (!focusFacilityId) {
          focusFacilityId = facilityObj.id;
          focusCategoryCode = facilityObj.category;
        }
      });
    }

    onImport({
      categories: nextCategories,
      facilities: nextFacilities,
      addedCount,
      updatedCount,
      focusFacilityId,
      focusCategoryCode,
    });
    onClose();
  };

  const readyCount =
    effectiveMode === "SCHEDULE"
      ? detectedScheduleBlocks.length
      : parsedSummaryPreview.length;

  const targetFacilityObj = existingFacilities.find(
    (f) => f.id === targetFacilityId
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-[#0B1F3A] to-[#065F46] text-white">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="w-5 h-5 text-emerald-300 shrink-0" />
            <div>
              <h2 id="excel-import-title" className="text-base font-semibold">
                {initialTargetFacilityId && targetFacilityObj
                  ? `Feed Excel Installments — ${targetFacilityObj.name}`
                  : "Import Loans, Schedules, Standing Orders & Cheques from Excel"}
              </h2>
              <p className="text-xs text-sky-100 mt-0.5">
                Supports Installment Date, Installment, Interest, Capital,
                Balance, Payment Mode (Standing Order / PDC Cheque / Cash), Ref
                / Cheque No &amp; Status.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close Excel importer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch & Template Bar */}
        <div className="px-6 py-3 border-b border-slate-200 bg-[#EDF3FA] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={() => setSourceMode("UPLOAD")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  sourceMode === "UPLOAD"
                    ? "bg-[#0F2547] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .xlsx / .csv
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("PASTE")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  sourceMode === "PASTE"
                    ? "bg-[#0F2547] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste from Excel
              </button>
            </div>

            {rawRows.length > 0 && (
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                {(["AUTO", "SCHEDULE", "SUMMARY"] as const).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    onClick={() => setImportLayout(layout)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                      importLayout === layout
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {layout === "AUTO"
                      ? "Auto Detect"
                      : layout === "SCHEDULE"
                        ? "Schedule Sheet"
                        : "Summary Table"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadInstallmentScheduleTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Schedule Template (.xlsx)
            </button>
            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              Full Template
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {parseError && (
            <div className="px-4 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {parseError}
            </div>
          )}

          {sourceMode === "UPLOAD" ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <label className="flex-1 flex items-center justify-between gap-4 px-4 py-4 border border-dashed border-slate-300 hover:border-emerald-600 rounded-xl bg-[#F4F8FD] hover:bg-emerald-50/40 cursor-pointer transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <Upload className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {uploadedFileName ||
                        "Choose an Excel (.xlsx, .xls) or CSV file"}
                    </div>
                    <div className="text-xs text-slate-500">
                      Reads multi-sheet Excel workbooks, Cheque No / PDC columns
                      &amp; side-by-side schedule blocks.
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2547] rounded-lg whitespace-nowrap shrink-0">
                  Browse File
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>

              {sheetNames.length > 1 && (
                <div className="sm:w-56 shrink-0">
                  <label
                    htmlFor="excel-sheet-select"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Worksheet Tab
                  </label>
                  <select
                    id="excel-sheet-select"
                    value={activeSheet}
                    onChange={(e) => setActiveSheet(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="excel-paste-area"
                  className="text-xs font-semibold text-slate-700"
                >
                  Copy cells in Excel or CSV (including Cheque No &amp; Status) and
                  paste below:
                </label>
                <button
                  type="button"
                  onClick={() => setPasteText(SAMPLE_PASTE_TEXT)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                >
                  Load sample schedule rows
                </button>
              </div>
              <textarea
                id="excel-paste-area"
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Paste rows directly from Excel, Google Sheets, or CSV..."
                className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          {/* SCHEDULE SHEET PREVIEW & DESTINATION */}
          {(rawRows.length > 0 || detectedScheduleBlocks.length > 0) &&
            effectiveMode === "SCHEDULE" && (
            <div className="space-y-4">
              {/* Destination Mapping Bar */}
              <div className="p-4 bg-[#F2F7FE] border border-blue-200 rounded-xl space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2547] mb-1">
                      Import Into
                    </label>
                    <select
                      value={scheduleDest}
                      onChange={(e) =>
                        setScheduleDest(
                          e.target.value as "NEW_FACILITY" | "EXISTING_FACILITY"
                        )
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-900"
                    >
                      <option value="NEW_FACILITY">Create New Facility</option>
                      {existingFacilities.length > 0 && (
                        <option value="EXISTING_FACILITY">
                          Feed Into Existing Facility
                        </option>
                      )}
                    </select>
                  </div>

                  {scheduleDest === "NEW_FACILITY" ? (
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-[#0F2547] mb-1">
                        Target Category
                      </label>
                      <select
                        value={targetCategoryCode}
                        onChange={(e) => setTargetCategoryCode(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                      >
                        <option value="AUTO">
                          Auto-detect from sheet title (Loan / Lease)
                        </option>
                        {existingCategories.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2547] mb-1">
                          Select Facility
                        </label>
                        <select
                          value={targetFacilityId}
                          onChange={(e) => setTargetFacilityId(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                        >
                          {existingFacilities.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.id} — {f.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2547] mb-1">
                          Schedule Update Mode
                        </label>
                        <select
                          value={mergeMode}
                          onChange={(e) =>
                            setMergeMode(e.target.value as "REPLACE" | "APPEND")
                          }
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                        >
                          <option value="REPLACE">
                            Replace Existing Schedule
                          </option>
                          <option value="APPEND">
                            Append to Existing Schedule
                          </option>
                        </select>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-blue-200/70 text-xs text-slate-700">
                  {sourceMode === "UPLOAD" &&
                    sheetNames.length > 1 &&
                    scheduleDest === "NEW_FACILITY" && (
                      <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={importAllSheets}
                          onChange={(e) => setImportAllSheets(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        Import all {sheetNames.length} worksheet tabs at once
                      </label>
                    )}

                  {sourceMode === "UPLOAD" &&
                    scheduleDest === "NEW_FACILITY" && (
                      <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useSheetTabAsName}
                          onChange={(e) =>
                            setUseSheetTabAsName(e.target.checked)
                          }
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        Name each facility using its Excel sheet tab name
                      </label>
                    )}

                  <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={keepAllPending}
                      onChange={(e) => setKeepAllPending(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    Keep rows PENDING unless marked PAID (mark PAID manually)
                  </label>

                  <label className="inline-flex items-center gap-2 font-medium ml-auto">
                    <span className="text-slate-600">Default Mode (if blank):</span>
                    <select
                      value={fallbackPayMode}
                      onChange={(e) =>
                        setFallbackPayMode(
                          e.target.value as
                            | "AUTO"
                            | "STANDING_ORDER"
                            | "PDC_CHEQUE"
                            | "CASH"
                        )
                      }
                      className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                    >
                      <option value="AUTO">From Excel Only</option>
                      <option value="STANDING_ORDER">Standing Order</option>
                      <option value="PDC_CHEQUE">PDC Cheque</option>
                      <option value="CASH">Cash</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Detected {detectedScheduleBlocks.length} Repayment Schedule
                    {detectedScheduleBlocks.length === 1 ? "" : "s"}
                    {sourceMode === "UPLOAD" &&
                    importAllSheets &&
                    sheetNames.length > 1 &&
                    scheduleDest === "NEW_FACILITY"
                      ? ` across ${sheetNames.length} sheets`
                      : " in this sheet"}
                  </span>
                </div>
                <span className="text-emerald-700">
                  Standing Order, Cheque &amp; Status preserved automatically
                </span>
              </div>

              {detectedScheduleBlocks.map((block, bIdx) => (
                <div
                  key={`${block.title}-${bIdx}`}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-[#0F2547] text-white flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-sm">{block.title}</div>
                      <div className="text-sky-200 mt-0.5">
                        {targetCategoryCode !== "AUTO" &&
                        scheduleDest === "NEW_FACILITY"
                          ? existingCategories.find(
                              (c) => c.code === targetCategoryCode
                            )?.name ?? block.categoryName
                          : block.categoryName}{" "}
                        · {block.lender} · Rate {block.rate}% ·{" "}
                        {block.rows.length} installments
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sky-200 text-[11px]">
                        Opening Balance
                      </div>
                      <div className="font-bold text-emerald-300 text-sm">
                        {fmtRs(block.openingBalance)}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-1.5 px-3 text-left">Inst</th>
                          <th className="py-1.5 px-3 text-left">Date</th>
                          <th className="py-1.5 px-3 text-right">
                            Installment
                          </th>
                          <th className="py-1.5 px-3 text-right">Interest</th>
                          <th className="py-1.5 px-3 text-right">Capital</th>
                          <th className="py-1.5 px-3 text-right">Balance</th>
                          <th className="py-1.5 px-3 text-left">Mode / Ref</th>
                          <th className="py-1.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {block.rows.slice(0, 6).map((r) => (
                          <tr key={r.inst}>
                            <td className="py-1.5 px-3 font-mono">#{r.inst}</td>
                            <td className="py-1.5 px-3 font-mono">{r.due}</td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                              {fmtRs(r.installment)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-amber-700">
                              {fmtRs(r.interest)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                              {fmtRs(r.capital)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                              {fmtRs(r.balance)}
                            </td>
                            <td className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                              {r.paymentMode === "STANDING_ORDER" ? (
                                <span className="font-semibold text-sky-800">
                                  Standing Order
                                  {r.chequeNo ? (
                                    <span className="font-mono font-normal text-slate-600 ml-1">
                                      · {r.chequeNo}
                                    </span>
                                  ) : null}
                                </span>
                              ) : r.chequeNo ? (
                                <span className="font-mono">
                                  {r.chequeNo}
                                  {r.chequeStatus === "PDC_ISSUED"
                                    ? " (PDC)"
                                    : ""}
                                </span>
                              ) : r.paymentMode === "PDC_CHEQUE" ? (
                                <span className="font-semibold text-amber-700">
                                  PDC Cheque
                                </span>
                              ) : r.paymentMode === "CASH" ? (
                                <span className="font-medium text-slate-700">
                                  Cash
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-1.5 px-3 text-center font-semibold">
                              <span
                                className={
                                  r.status === "PAID"
                                    ? "text-emerald-700"
                                    : "text-amber-700"
                                }
                              >
                                {r.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {block.rows.length > 6 && (
                      <div className="px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                        + {block.rows.length - 6} more installment rows will be
                        imported
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* SUMMARY TABLE PREVIEW */}
          {headers.length > 0 && effectiveMode === "SUMMARY" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasHeaders}
                      onChange={(e) => setHasHeaders(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    First row contains headers
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGenerateMissingSchedules}
                      onChange={(e) =>
                        setAutoGenerateMissingSchedules(e.target.checked)
                      }
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    Auto-generate schedules if Rate &amp; Tenure are present
                  </label>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {parsedSummaryPreview.length} row
                  {parsedSummaryPreview.length === 1 ? "" : "s"} ready
                </span>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Column Mapping
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                  {headers.map((h, colIdx) => (
                    <div
                      key={`${h}-${colIdx}`}
                      className="border border-slate-200 rounded-lg p-2 bg-slate-50/70"
                    >
                      <div
                        className="text-[11px] font-medium text-slate-600 truncate mb-1"
                        title={h}
                      >
                        {h || `Col ${colIdx + 1}`}
                      </div>
                      <select
                        value={columnMap[colIdx] || "IGNORE"}
                        onChange={(e) => {
                          const next = [...columnMap];
                          next[colIdx] = e.target.value as ImportTargetField;
                          setColumnMap(next);
                        }}
                        className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      >
                        {TARGET_FIELD_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Import Preview{" "}
                  {parsedSummaryPreview.length > 8 ? "(first 8 rows)" : ""}
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#0F2547] text-white">
                        <th className="py-2 px-3 text-left font-semibold">
                          Action
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          ID
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Category
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Name
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Bank / Lender
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Principal
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Rem. Capital
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Rem. Interest
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {parsedSummaryPreview.slice(0, 8).map((row, idx) => (
                        <tr key={`${row.id}-${idx}`} className="hover:bg-slate-50">
                          <td className="py-2 px-3 whitespace-nowrap font-semibold">
                            <span
                              className={
                                row.exists
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                              }
                            >
                              {row.exists ? "Update" : "New"}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                            {row.id}
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                            {row.categoryName}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {row.name}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {row.lender}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {fmtRs(row.principal)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {fmtRs(row.remainingCapital)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {fmtRs(row.remainingInterest)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <span className="text-xs text-slate-500">
            Supports individual schedule sheets with Cheque/PDC columns &amp;
            summary tables.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={readyCount === 0}
              onClick={handleCommitImport}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {effectiveMode === "SCHEDULE" &&
              scheduleDest === "EXISTING_FACILITY"
                ? "Feed Schedule into Facility"
                : `Import ${readyCount} Facilit${readyCount === 1 ? "y" : "ies"}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
