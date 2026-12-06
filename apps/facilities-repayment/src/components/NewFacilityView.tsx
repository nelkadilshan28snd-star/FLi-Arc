import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import {
  CalculationMethod,
  Category,
  Facility,
  PaymentMode,
} from "../types/finance";
import {
  downloadInstallmentScheduleTemplate,
  fmtRs,
  generateSchedule,
  parsePastedSpreadsheet,
  parseScheduleBlocksFromGrid,
  parseWorkbookFile,
  r2,
} from "../utils/finance";

interface NewFacilityViewProps {
  categories: Category[];
  defaultCategory: string;
  onCreateFacility: (facility: Facility) => void;
  onBack?: () => void;
}

const SAMPLE_SCHEDULE_PASTE = [
  "Installment Date\tInstallment\tInterest\tCapital\tBalance\tPayment Mode\tRef / Cheque No\tPayment / Cheque Date\tStatus",
  "2026-12-01\t1250000.00\t250000.00\t1000000.00\t11000000.00\tSTANDING ORDER\tSO-SAMPATH-01\t2026-12-01\tPAID",
  "2027-01-01\t1235000.00\t235000.00\t1000000.00\t10000000.00\tSTANDING ORDER\tSO-SAMPATH-02\t2027-01-01\tPENDING",
  "2027-02-01\t1220000.00\t220000.00\t1000000.00\t9000000.00\tPDC CHEQUE\tCHQ-445013\t2027-02-01\tPDC",
].join("\n");

export const NewFacilityView: React.FC<NewFacilityViewProps> = ({
  categories,
  defaultCategory,
  onCreateFacility,
  onBack,
}) => {
  const [category, setCategory] = useState(
    defaultCategory || categories[0]?.code || "LOAN"
  );
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [contractNo, setContractNo] = useState("");
  const [lender, setLender] = useState("");
  const [principal, setPrincipal] = useState("90000000");
  const [rate, setRate] = useState("10.32");
  const [months, setMonths] = useState("12");
  const [method, setMethod] = useState<CalculationMethod>("EQUAL_CAPITAL");
  const [startDate, setStartDate] = useState("2026-12-01");
  const [defaultPaymentMode, setDefaultPaymentMode] = useState<
    "STANDING_ORDER" | "PDC_CHEQUE" | "CASH" | "UNASSIGNED"
  >("STANDING_ORDER");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  // Schedule mode: formula auto-calculate vs Excel/CSV feed
  const [scheduleMode, setScheduleMode] = useState<"CALC" | "EXCEL">("CALC");
  const [excelInputTab, setExcelInputTab] = useState<"UPLOAD" | "PASTE">("UPLOAD");
  const [excelFileName, setExcelFileName] = useState("");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetsData, setSheetsData] = useState<Record<string, string[][]>>({});
  const [activeSheet, setActiveSheet] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [selectedBlockIdx, setSelectedBlockIdx] = useState(0);
  const [excelError, setExcelError] = useState("");

  useEffect(() => {
    if (defaultCategory) {
      setCategory(defaultCategory);
    }
  }, [defaultCategory]);

  const excelGrid = useMemo(() => {
    if (excelInputTab === "UPLOAD") {
      return activeSheet ? sheetsData[activeSheet] || [] : [];
    }
    return parsePastedSpreadsheet(pasteText);
  }, [excelInputTab, activeSheet, sheetsData, pasteText]);

  const detectedBlocks = useMemo(() => {
    return parseScheduleBlocksFromGrid(
      excelGrid,
      name.trim() || activeSheet || excelFileName || "Imported Schedule"
    );
  }, [excelGrid, name, activeSheet, excelFileName]);

  const activeExcelBlock = detectedBlocks[selectedBlockIdx] ?? detectedBlocks[0] ?? null;

  useEffect(() => {
    if (scheduleMode !== "EXCEL" || !activeExcelBlock) return;
    if (activeExcelBlock.openingBalance > 0) {
      setPrincipal(String(activeExcelBlock.openingBalance));
    }
    if (activeExcelBlock.rate > 0) {
      setRate(String(activeExcelBlock.rate));
    }
    if (activeExcelBlock.rows.length > 0) {
      setMonths(String(activeExcelBlock.rows.length));
      setStartDate(activeExcelBlock.rows[0].due);
    }
    if (!name.trim() && activeExcelBlock.title && activeExcelBlock.title !== "Imported Schedule") {
      setName(activeExcelBlock.title);
    }
    if (!lender.trim() && activeExcelBlock.lender && activeExcelBlock.lender !== "Lender") {
      setLender(activeExcelBlock.lender);
    }
  }, [scheduleMode, activeExcelBlock]);

  const resolvedDefaultMode: PaymentMode | undefined =
    defaultPaymentMode === "UNASSIGNED" ? undefined : defaultPaymentMode;

  const calcPreview = useMemo(() => {
    const p = r2(principal);
    if (p <= 0) {
      return { schedule: [], totalInterest: 0, monthlyInstallment: 0 };
    }
    return generateSchedule({
      principal: p,
      annualRate: Number(rate || 0),
      months: Math.max(1, parseInt(months || "12", 10)),
      method,
      startDate,
      defaultPaymentMode: resolvedDefaultMode,
    });
  }, [principal, rate, months, method, startDate, resolvedDefaultMode]);

  const activePreview = useMemo(() => {
    if (scheduleMode === "EXCEL") {
      const rawRows = activeExcelBlock?.rows ?? [];
      const rows = rawRows.map((row) =>
        row.paymentMode || !resolvedDefaultMode
          ? row
          : { ...row, paymentMode: resolvedDefaultMode }
      );
      const totalInterest = r2(rows.reduce((s, r) => s + r.interest, 0));
      const pendingRows = rows.filter((r) => r.status === "PENDING");
      const remainingCapital = r2(
        pendingRows.reduce((s, r) => s + r.capital, 0)
      );
      const remainingInterest = r2(
        pendingRows.reduce((s, r) => s + r.interest, 0)
      );
      return {
        schedule: rows,
        totalInterest,
        remainingCapital,
        remainingInterest,
        monthlyInstallment: rows[0]?.installment ?? 0,
      };
    }

    return {
      schedule: calcPreview.schedule,
      totalInterest: calcPreview.totalInterest,
      remainingCapital: r2(principal),
      remainingInterest: calcPreview.totalInterest,
      monthlyInstallment: calcPreview.monthlyInstallment,
    };
  }, [scheduleMode, activeExcelBlock, calcPreview, principal, resolvedDefaultMode]);

  const handleExcelFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelError("");
    try {
      const parsed = await parseWorkbookFile(file);
      if (parsed.sheetNames.length === 0) {
        setExcelError("No readable worksheets found in that file.");
        return;
      }
      setExcelFileName(file.name);
      setSheetNames(parsed.sheetNames);
      setSheetsData(parsed.sheets);
      setActiveSheet(parsed.sheetNames[0]);
      setSelectedBlockIdx(0);
    } catch {
      setExcelError(
        "Could not read that file. Please upload a valid .xlsx, .xls, or .csv file."
      );
    }
    e.target.value = "";
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (scheduleMode === "EXCEL" && activePreview.schedule.length === 0) {
      setErrorMsg(
        "Upload an Excel/CSV schedule or paste installment rows before saving."
      );
      return;
    }

    const principalNum = r2(principal);
    if (principalNum <= 0) {
      setErrorMsg("Enter a principal amount greater than 0.");
      return;
    }
    setErrorMsg("");

    const prefix =
      category === "LEASE"
        ? "LS"
        : category === "LOAN"
          ? "LN"
          : category.slice(0, 2) || "FC";
    const facilityId =
      id.trim() || `${prefix}-${Date.now().toString().slice(-4)}`;

    const paidRows = activePreview.schedule.filter((r) => r.status === "PAID");

    const facility: Facility = {
      id: facilityId,
      category,
      name: name.trim() || facilityId,
      contractNo: contractNo.trim() || "-",
      lender: lender.trim() || "-",
      principal: principalNum,
      remainingCapital:
        scheduleMode === "EXCEL"
          ? activePreview.remainingCapital
          : principalNum,
      remainingInterest:
        scheduleMode === "EXCEL"
          ? activePreview.remainingInterest
          : activePreview.totalInterest,
      startDate: startDate || activePreview.schedule[0]?.due || "2026-12-01",
      rate: Number(rate || 0),
      months:
        scheduleMode === "EXCEL"
          ? activePreview.schedule.length
          : Math.max(1, parseInt(months || "12", 10)),
      method,
      doc: docFile
        ? {
            name: docFile.name,
            url: URL.createObjectURL(docFile),
            size: docFile.size,
            type: docFile.type,
          }
        : excelFileName
          ? { name: excelFileName, url: "#" }
          : { name: "No Document", url: "#" },
      schedule: activePreview.schedule,
      payments:
        scheduleMode === "EXCEL"
          ? paidRows
              .slice()
              .reverse()
              .map((row, idx) => {
                const rowMode: PaymentMode =
                  row.paymentMode ||
                  (row.chequeNo ? "PDC_CHEQUE" : "SCHEDULE_PAID");
                const ref =
                  row.chequeNo ||
                  (rowMode === "STANDING_ORDER"
                    ? `SO-${row.inst}`
                    : `INST-${row.inst}`);
                return {
                  id: `imp-pay-${facilityId}-${row.inst}-${idx}`,
                  date: row.chequeDate || row.due,
                  mode: rowMode,
                  ref,
                  amount: row.installment,
                  note:
                    rowMode === "STANDING_ORDER"
                      ? `Excel installment #${row.inst} paid (Standing Order)`
                      : row.chequeNo
                        ? `Excel installment #${row.inst} paid (Cheque ${row.chequeNo})`
                        : `Excel installment #${row.inst} paid`,
                };
              })
          : [],
    };

    onCreateFacility(facility);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
      >
        <div className="px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-[#0B1F3A] to-[#1E3A8A] text-white flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              Add New{" "}
              {categories.find((c) => c.code === category)?.name ?? "Facility"}
            </h2>
            <p className="text-xs text-sky-100 mt-0.5">
              Each facility gets its own name under{" "}
              <span className="font-semibold text-emerald-300">
                {categories.find((c) => c.code === category)?.name ?? category}
              </span>
              , with auto-calculated or Excel-fed schedule.
            </p>
          </div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
        </div>

        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Schedule Source Mode Switch */}
          <div className="p-1 bg-[#DCE8F7] rounded-lg grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                setScheduleMode("CALC");
                setErrorMsg("");
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                scheduleMode === "CALC"
                  ? "bg-[#0F2547] text-white shadow-xs"
                  : "text-[#0F2547] hover:bg-white/70"
              }`}
            >
              Auto-Calculate Schedule
            </button>
            <button
              type="button"
              onClick={() => {
                setScheduleMode("EXCEL");
                setErrorMsg("");
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                scheduleMode === "EXCEL"
                  ? "bg-[#065F46] text-white shadow-xs"
                  : "text-[#0F2547] hover:bg-white/70"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Feed Excel / CSV Schedule
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="nf-category"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Category
              </label>
              <select
                id="nf-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="nf-id"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Code / ID (Optional)
              </label>
              <input
                id="nf-id"
                type="text"
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder={
                  category === "LEASE" ? "Auto (e.g. LS-003)" : "Auto (e.g. LN-002)"
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="nf-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {categories.find((c) => c.code === category)?.name ?? "Facility"}{" "}
                Name
              </label>
              <input
                id="nf-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  category === "LEASE"
                    ? "e.g. Toyota KDH Van Lease — LOLC Finance"
                    : "e.g. Term Loan 90 Mn — Sampath Bank"
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="nf-contract"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Contract No
              </label>
              <input
                id="nf-contract"
                type="text"
                value={contractNo}
                onChange={(e) => setContractNo(e.target.value)}
                placeholder="FLI/CON/2026/005"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="nf-lender"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Lender / Bank
              </label>
              <input
                id="nf-lender"
                type="text"
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                placeholder="Sampath Bank / LOLC Finance"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {scheduleMode === "CALC" ? (
              <>
                <div>
                  <label
                    htmlFor="nf-principal"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Principal / Opening Balance (Rs.)
                  </label>
                  <input
                    id="nf-principal"
                    type="number"
                    step="0.01"
                    min="0"
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                    placeholder="90000000"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nf-rate"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Annual Interest Rate (%)
                  </label>
                  <input
                    id="nf-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nf-months"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Tenure (Months)
                  </label>
                  <input
                    id="nf-months"
                    type="number"
                    min="1"
                    max="360"
                    value={months}
                    onChange={(e) => setMonths(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nf-method"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Calculation Method
                  </label>
                  <select
                    id="nf-method"
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as CalculationMethod)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="EQUAL_CAPITAL">
                      Equal Capital + Reducing Interest
                    </option>
                    <option value="REDUCING">
                      Reducing Balance (Equal EMI)
                    </option>
                    <option value="FLAT">Flat Rate (Equal Installment)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="nf-start"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    First Installment Date
                  </label>
                  <input
                    id="nf-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nf-paymode"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Default Payment Mode
                  </label>
                  <select
                    id="nf-paymode"
                    value={defaultPaymentMode}
                    onChange={(e) =>
                      setDefaultPaymentMode(
                        e.target.value as
                          | "STANDING_ORDER"
                          | "PDC_CHEQUE"
                          | "CASH"
                          | "UNASSIGNED"
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="STANDING_ORDER">Standing Order</option>
                    <option value="PDC_CHEQUE">PDC Cheque</option>
                    <option value="CASH">Cash</option>
                    <option value="UNASSIGNED">Assign Later</option>
                  </select>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2 space-y-3 pt-1 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setExcelInputTab("UPLOAD")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                        excelInputTab === "UPLOAD"
                          ? "bg-[#0F2547] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload .xlsx / .csv
                    </button>
                    <button
                      type="button"
                      onClick={() => setExcelInputTab("PASTE")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                        excelInputTab === "PASTE"
                          ? "bg-[#0F2547] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Paste Excel Rows
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={downloadInstallmentScheduleTemplate}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Schedule Template (.xlsx)
                  </button>
                </div>

                {excelError && (
                  <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                    {excelError}
                  </div>
                )}

                {excelInputTab === "UPLOAD" ? (
                  <div className="space-y-2.5">
                    <label className="flex items-center justify-between gap-3 px-4 py-3.5 border border-dashed border-slate-300 hover:border-emerald-600 rounded-xl bg-[#F4F8FD] hover:bg-emerald-50/40 cursor-pointer transition-colors">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Upload className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {excelFileName ||
                              "Upload Installment Schedule (.xlsx, .xls, .csv)"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Include Date, Installment, Interest, Capital, Balance &amp;
                            Cheque No
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0F2547] rounded-md shrink-0">
                        Browse
                      </span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        className="sr-only"
                        onChange={handleExcelFileUpload}
                      />
                    </label>

                    {sheetNames.length > 1 && (
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="nf-sheet"
                          className="text-xs font-semibold text-slate-700 shrink-0"
                        >
                          Sheet:
                        </label>
                        <select
                          id="nf-sheet"
                          value={activeSheet}
                          onChange={(e) => {
                            setActiveSheet(e.target.value);
                            setSelectedBlockIdx(0);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {sheetNames.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-600">
                        Copy columns from Excel (including Cheque No &amp; Status) and
                        paste here:
                      </span>
                      <button
                        type="button"
                        onClick={() => setPasteText(SAMPLE_SCHEDULE_PASTE)}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Load sample
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={pasteText}
                      onChange={(e) => {
                        setPasteText(e.target.value);
                        setSelectedBlockIdx(0);
                      }}
                      placeholder="Installment Date | Installment | Interest | Capital | Balance | Cheque No | Status"
                      className="w-full p-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}

                {detectedBlocks.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="nf-block"
                      className="text-xs font-semibold text-slate-700 shrink-0"
                    >
                      Detected Schedule Block:
                    </label>
                    <select
                      id="nf-block"
                      value={selectedBlockIdx}
                      onChange={(e) =>
                        setSelectedBlockIdx(Number(e.target.value))
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {detectedBlocks.map((b, i) => (
                        <option key={`${b.title}-${i}`} value={i}>
                          {b.title} ({b.rows.length} rows)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="nf-excel-principal"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Opening Principal (Rs.)
                    </label>
                    <input
                      id="nf-excel-principal"
                      type="number"
                      step="0.01"
                      min="0"
                      value={principal}
                      onChange={(e) => setPrincipal(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="nf-excel-rate"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Rate (%)
                    </label>
                    <input
                      id="nf-excel-rate"
                      type="number"
                      step="0.01"
                      min="0"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="nf-excel-paymode"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Default Mode (if blank)
                    </label>
                    <select
                      id="nf-excel-paymode"
                      value={defaultPaymentMode}
                      onChange={(e) =>
                        setDefaultPaymentMode(
                          e.target.value as
                            | "STANDING_ORDER"
                            | "PDC_CHEQUE"
                            | "CASH"
                            | "UNASSIGNED"
                        )
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="STANDING_ORDER">Standing Order</option>
                      <option value="PDC_CHEQUE">PDC Cheque</option>
                      <option value="CASH">Cash</option>
                      <option value="UNASSIGNED">Assign Later</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Supporting Document
              </label>
              <label className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors truncate">
                <Upload className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                <span className="truncate">
                  {docFile ? docFile.name : "Attach agreement / PDF"}
                </span>
                <input
                  type="file"
                  className="sr-only"
                  onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-[#F2F7FE] flex items-center justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Check className="w-4 h-4" />
            {scheduleMode === "EXCEL"
              ? "Save Facility & Imported Schedule"
              : "Save Facility & Generate Schedule"}
          </button>
        </div>
      </form>

      {/* Live Amortization / Imported Schedule Preview */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-200 bg-[#065F46] text-white flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">
              {scheduleMode === "EXCEL"
                ? "Excel Schedule Preview"
                : "Schedule Preview"}
            </h3>
            <p className="text-xs text-emerald-100 mt-0.5">
              {scheduleMode === "EXCEL"
                ? `Excel / CSV Import · ${activePreview.schedule.length} installments`
                : `${
                    method === "EQUAL_CAPITAL"
                      ? "Equal Capital + Reducing Interest"
                      : method === "REDUCING"
                        ? "Reducing Balance EMI"
                        : "Flat Rate"
                  } · ${activePreview.schedule.length} monthly installments`}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs text-emerald-200">Total Interest</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-white">
              {fmtRs(activePreview.totalInterest)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#F2F7FE]">
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">Opening Balance</div>
            <div className="text-xs font-semibold font-mono tabular-nums text-[#0F2547] mt-0.5">
              {fmtRs(principal)}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">First Installment</div>
            <div className="text-xs font-semibold font-mono tabular-nums text-emerald-800 mt-0.5">
              {fmtRs(activePreview.monthlyInstallment)}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">Remaining Payable</div>
            <div className="text-xs font-semibold font-mono tabular-nums text-[#0F2547] mt-0.5">
              {fmtRs(
                r2(
                  activePreview.remainingCapital +
                    activePreview.remainingInterest
                )
              )}
            </div>
          </div>
        </div>

        <div className="max-h-[440px] overflow-y-auto overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-[#0F2547] text-white">
              <tr>
                <th className="py-2 px-3 text-left font-semibold">Inst</th>
                <th className="py-2 px-3 text-left font-semibold">Date</th>
                <th className="py-2 px-3 text-right font-semibold">
                  Installment
                </th>
                <th className="py-2 px-3 text-right font-semibold">Interest</th>
                <th className="py-2 px-3 text-right font-semibold">Capital</th>
                <th className="py-2 px-3 text-right font-semibold">Balance</th>
                <th className="py-2 px-3 text-left font-semibold">
                  Mode / Ref
                </th>
                <th className="py-2 px-3 text-center font-semibold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activePreview.schedule.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 px-4 text-center text-slate-500"
                  >
                    {scheduleMode === "EXCEL"
                      ? "Upload an Excel/CSV file or paste installment rows on the left to preview."
                      : "Enter a valid principal amount to preview the schedule."}
                  </td>
                </tr>
              ) : (
                activePreview.schedule.map((row) => (
                  <tr
                    key={`${row.inst}-${row.due}`}
                    className={`odd:bg-white even:bg-[#F4F8FD] hover:bg-emerald-50/60 ${
                      row.status === "PAID" ? "bg-emerald-50/50" : ""
                    }`}
                  >
                    <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700">
                      #{row.inst}
                    </td>
                    <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.due}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-[#0F2547] whitespace-nowrap">
                      {fmtRs(row.installment)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                      {fmtRs(row.interest)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                      {fmtRs(row.capital)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtRs(row.balance)}
                    </td>
                    <td className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.paymentMode === "STANDING_ORDER" ? (
                        <span className="font-semibold text-sky-800">
                          Standing Order
                          {row.chequeNo ? (
                            <span className="font-mono font-normal text-slate-600 ml-1">
                              · {row.chequeNo}
                            </span>
                          ) : null}
                        </span>
                      ) : row.chequeNo ? (
                        <span className="font-mono">
                          {row.chequeNo}
                          {row.chequeStatus === "PDC_ISSUED" ? (
                            <span className="text-[10px] font-sans text-amber-700 ml-1">
                              (PDC)
                            </span>
                          ) : null}
                        </span>
                      ) : row.paymentMode === "PDC_CHEQUE" ? (
                        <span className="text-amber-700 font-semibold">
                          PDC Cheque
                        </span>
                      ) : row.paymentMode === "CASH" ? (
                        <span className="font-medium text-slate-700">Cash</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-center font-semibold whitespace-nowrap">
                      <span
                        className={
                          row.status === "PAID"
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
