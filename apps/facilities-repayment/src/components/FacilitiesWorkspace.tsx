import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import {
  Category,
  Facility,
  PaymentMode,
  PaymentRecord,
} from "../types/finance";
import {
  downloadInstallmentScheduleTemplate,
  fmtRs,
  formatPaymentModeLabel,
  r2,
} from "../utils/finance";

interface FacilitiesWorkspaceProps {
  categories: Category[];
  facilities: Facility[];
  canEdit: boolean;
  activeCategory: string;
  selectedFacilityId: string | null;
  onSelectCategory: (code: string) => void;
  onAddCategory: (name: string) => void;
  onSelectFacility: (id: string) => void;
  onUploadDoc: (facilityId: string, file: File) => void;
  onPreviewDoc: (facility: Facility) => void;
  onPrintStatement: (facility: Facility) => void;
  onPrintPaymentSlip: (facility: Facility, payment: PaymentRecord) => void;
  onToggleInstallment: (
    facilityId: string,
    instIndex: number,
    paymentOverride?: { mode: PaymentMode; ref: string; date: string }
  ) => void;
  onAssignInstallmentMode: (
    facilityId: string,
    instIndex: number,
    payload: { mode: PaymentMode; ref?: string; date?: string }
  ) => void;
  onSetAllInstallmentsMode: (facilityId: string, mode: PaymentMode) => void;
  onAddInstallment: (
    facilityId: string,
    payload: {
      inst: number;
      due: string;
      capital: number;
      interest: number;
      balance?: number;
      paymentMode?: PaymentMode;
      chequeNo?: string;
      chequeDate?: string;
    }
  ) => void;
  onRecordPayment: (
    facilityId: string,
    payload: { mode: PaymentMode; ref: string; amount: number; date: string }
  ) => void;
  onFeedExcelToFacility: (facilityId: string) => void;
  onUpdateFacilityDetails: (
    facilityId: string,
    updates: {
      name: string;
      category: string;
      lender: string;
      contractNo: string;
      rate: number;
    }
  ) => void;
  onDeleteFacility: (facilityId: string) => void;
  onGoToNewFacility: () => void;
  onBack?: () => void;
}

export const FacilitiesWorkspace: React.FC<FacilitiesWorkspaceProps> = ({
  categories,
  facilities,
  canEdit,
  activeCategory,
  selectedFacilityId,
  onSelectCategory,
  onAddCategory,
  onSelectFacility,
  onUploadDoc,
  onPreviewDoc,
  onPrintStatement,
  onPrintPaymentSlip,
  onToggleInstallment,
  onAssignInstallmentMode,
  onSetAllInstallmentsMode,
  onAddInstallment,
  onRecordPayment,
  onFeedExcelToFacility,
  onUpdateFacilityDetails,
  onDeleteFacility,
  onGoToNewFacility,
  onBack,
}) => {
  const [newCategoryName, setNewCategoryName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "REMAINING" | "COMPLETED"
  >("ALL");

  const [payMode, setPayMode] = useState<PaymentMode>("STANDING_ORDER");
  const [payRef, setPayRef] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const payAmountInputRef = useRef<HTMLInputElement | null>(null);

  const [showAddInstForm, setShowAddInstForm] = useState(false);
  const [newInstNo, setNewInstNo] = useState("");
  const [newInstDue, setNewInstDue] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const [newInstCap, setNewInstCap] = useState("");
  const [newInstInt, setNewInstInt] = useState("");
  const [newInstMode, setNewInstMode] = useState<PaymentMode>("STANDING_ORDER");
  const [newInstChequeNo, setNewInstChequeNo] = useState("");

  // Per-installment cheque / payment editor
  const [editingInstIdx, setEditingInstIdx] = useState<number | null>(null);
  const [instChqNo, setInstChqNo] = useState("");
  const [instChqDate, setInstChqDate] = useState("");
  const [instPayMode, setInstPayMode] = useState<PaymentMode>("STANDING_ORDER");

  // Edit facility details & delete confirm
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editLender, setEditLender] = useState("");
  const [editContractNo, setEditContractNo] = useState("");
  const [editRate, setEditRate] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeCategoryObj = categories.find((c) => c.code === activeCategory);

  const filteredFacilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return facilities.filter((f) => {
      if (f.category !== activeCategory) return false;
      const rem = r2(f.remainingCapital + f.remainingInterest);
      if (statusFilter === "REMAINING" && rem <= 0) return false;
      if (statusFilter === "COMPLETED" && rem > 0) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        f.lender.toLowerCase().includes(q) ||
        f.contractNo.toLowerCase().includes(q)
      );
    });
  }, [facilities, activeCategory, searchQuery, statusFilter]);

  const selectedFacility = useMemo(
    () => facilities.find((f) => f.id === selectedFacilityId) ?? null,
    [facilities, selectedFacilityId]
  );

  const handleCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    onAddCategory(trimmed);
    setNewCategoryName("");
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFacility) return;
    const amt = r2(payAmount);
    if (amt <= 0) return;

    onRecordPayment(selectedFacility.id, {
      mode: payMode,
      ref: payRef.trim() || "REF-001",
      amount: amt,
      date: payDate || new Date().toISOString().split("T")[0],
    });
    setPayRef("");
    setPayAmount("");
  };

  const handleOpenAddInstallment = () => {
    if (!selectedFacility) return;
    const nextNum =
      selectedFacility.schedule.reduce((m, r) => Math.max(m, r.inst), 0) + 1;
    const defaultRowMode =
      selectedFacility.schedule.find((r) => r.paymentMode)?.paymentMode ||
      "STANDING_ORDER";
    setNewInstNo(String(nextNum));
    setNewInstDue(new Date().toISOString().split("T")[0]);
    setNewInstCap("");
    setNewInstInt("");
    setNewInstMode(defaultRowMode);
    setNewInstChequeNo("");
    setShowAddInstForm(true);
  };

  const handleOpenInstChequeEditor = (idx: number) => {
    if (!selectedFacility) return;
    const row = selectedFacility.schedule[idx];
    if (!row) return;
    setEditingInstIdx(idx);
    setInstChqNo(row.chequeNo || "");
    setInstChqDate(row.chequeDate || row.due || new Date().toISOString().split("T")[0]);
    setInstPayMode(
      row.paymentMode || (row.chequeNo ? "PDC_CHEQUE" : "STANDING_ORDER")
    );
  };

  const handleAddInstallmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFacility) return;
    const cap = r2(newInstCap);
    const interest = r2(newInstInt);
    if (cap <= 0 && interest <= 0) return;

    const lastBal =
      selectedFacility.schedule.length > 0
        ? selectedFacility.schedule[selectedFacility.schedule.length - 1]
            .balance
        : selectedFacility.remainingCapital;
    const nextBal = r2(Math.max(0, lastBal - cap));

    onAddInstallment(selectedFacility.id, {
      inst: Math.max(1, parseInt(newInstNo || "1", 10)),
      due: newInstDue || new Date().toISOString().split("T")[0],
      capital: cap,
      interest,
      balance: nextBal,
      paymentMode: newInstMode,
      chequeNo: newInstChequeNo.trim() || undefined,
      chequeDate: newInstChequeNo.trim()
        ? newInstDue || new Date().toISOString().split("T")[0]
        : undefined,
    });
    setShowAddInstForm(false);
    setNewInstCap("");
    setNewInstInt("");
    setNewInstChequeNo("");
  };

  const remSelected = selectedFacility
    ? r2(selectedFacility.remainingCapital + selectedFacility.remainingInterest)
    : 0;
  const isSelectedDone = remSelected <= 0;

  const capProgressPct =
    selectedFacility && selectedFacility.principal > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((selectedFacility.principal -
                selectedFacility.remainingCapital) /
                selectedFacility.principal) *
                100
            )
          )
        )
      : 100;

  return (
    <div className="space-y-4">
      {/* Category & Filter Bar */}
      <div className="bg-white/95 border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-[#F2F7FE] border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#DCE8F7] rounded-lg"
            role="tablist"
            aria-label="Facility categories"
          >
            {categories.map((cat) => {
              const count = facilities.filter(
                (f) => f.category === cat.code
              ).length;
              const isActive = cat.code === activeCategory;
              return (
                <button
                  key={cat.code}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectCategory(cat.code)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    isActive
                      ? "bg-[#0F2547] text-white shadow-xs"
                      : "text-[#0F2547] hover:bg-white/80"
                  }`}
                >
                  {cat.name}{" "}
                  <span
                    className={`font-mono tabular-nums ml-1 ${
                      isActive ? "text-emerald-300" : "text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {canEdit && (
          <form
            onSubmit={handleCategorySubmit}
            className="flex items-center gap-2"
          >
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Add category (e.g. Hire Purchase)"
            aria-label="New category name"
            className="w-56 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Category
          </button>
          </form>
        )}
      </div>

      {/* Master-Detail Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 space-y-3 bg-gradient-to-r from-[#0F2547] to-[#1E3A8A] text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">
                  {activeCategoryObj?.name ?? activeCategory} Facilities
                </h2>
                <span className="text-xs text-sky-200 font-mono tabular-nums">
                  ({filteredFacilities.length})
                </span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={onGoToNewFacility}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-500 rounded-md hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                  title={`Add a new ${activeCategoryObj?.name ?? "Facility"}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add {activeCategoryObj?.name ?? "New"}
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, ID, bank..."
                  aria-label="Search facilities"
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-white/20 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              </div>
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-white/15 rounded-lg shrink-0">
                {(["ALL", "REMAINING", "COMPLETED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === st
                        ? "bg-white text-[#0F2547]"
                        : "text-sky-100 hover:text-white"
                    }`}
                  >
                    {st === "ALL"
                      ? "All"
                      : st === "REMAINING"
                        ? "Rem"
                        : "Done"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredFacilities.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                No {activeCategoryObj?.name ?? activeCategory} facilities match
                this view.
              </p>
              {canEdit && <button
                type="button"
                onClick={onGoToNewFacility}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add {activeCategoryObj?.name ?? "Facility"}
              </button>}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredFacilities.map((f) => {
                const rem = r2(f.remainingCapital + f.remainingInterest);
                const done = rem <= 0;
                const isSelected = f.id === selectedFacilityId;

                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectFacility(f.id)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                      isSelected
                        ? "bg-[#132F57] text-white"
                        : "bg-white hover:bg-[#F0F6FE]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-semibold truncate ${
                          isSelected ? "text-white" : "text-[#0F2547]"
                        }`}
                      >
                        {f.name}
                      </div>
                      <div
                        className={`text-xs mt-0.5 flex items-center gap-1.5 truncate ${
                          isSelected ? "text-sky-200" : "text-slate-500"
                        }`}
                      >
                        <span className="font-mono">{f.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{f.lender}</span>
                        {f.rate ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{f.rate}%</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {done ? (
                        <div
                          className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                            isSelected ? "text-emerald-300" : "text-emerald-700"
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </div>
                      ) : (
                        <>
                          <div
                            className={`text-xs font-semibold font-mono tabular-nums ${
                              isSelected ? "text-white" : "text-[#0F2547]"
                            }`}
                          >
                            {fmtRs(rem)}
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-medium mt-0.5 whitespace-nowrap ${
                              isSelected ? "text-amber-300" : "text-amber-700"
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>Remaining</span>
                          </div>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          {!selectedFacility ? (
            <div className="px-6 py-16 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Select a Loan, Lease, or facility from the list
              </p>
              {canEdit && <button
                type="button"
                onClick={onGoToNewFacility}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New Facility
              </button>}
            </div>
          ) : (
            <div>
              {/* Colorful Executive Header */}
              <div className="px-6 py-4 bg-gradient-to-r from-[#0F2547] via-[#173564] to-[#065F46] text-white flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold truncate">
                    {selectedFacility.name}
                  </h2>
                  <div className="text-xs text-sky-100 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono font-semibold text-emerald-300">
                      {selectedFacility.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedFacility.lender}</span>
                    {selectedFacility.rate ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          Rate {selectedFacility.rate}%
                        </span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span>Start {selectedFacility.startDate}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEdit && <button
                    type="button"
                    onClick={() => {
                      setEditName(selectedFacility.name);
                      setEditCategory(selectedFacility.category);
                      setEditLender(selectedFacility.lender);
                      setEditContractNo(selectedFacility.contractNo);
                      setEditRate(String(selectedFacility.rate ?? 0));
                      setIsEditingDetails((v) => !v);
                      setConfirmDeleteId(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    title="Edit facility name, bank, category, or rate"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>}

                  {canEdit && confirmDeleteId === selectedFacility.id ? (
                    <div className="inline-flex items-center gap-1 bg-red-600/90 rounded-lg px-2 py-1">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteFacility(selectedFacility.id);
                          setConfirmDeleteId(null);
                        }}
                        className="text-[11px] font-bold text-white px-1.5 hover:underline"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[11px] text-red-100 px-1 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedFacility.id)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-red-200 hover:text-white hover:bg-red-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      title="Delete this facility"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => onPrintStatement(selectedFacility)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-white hover:bg-sky-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Statement
                  </button>

                  <div className="text-right ml-1">
                    {isSelectedDone ? (
                      <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Completed</span>
                      </div>
                    ) : (
                      <div>
                        <div className="text-[11px] text-sky-200">
                          Total Remaining
                        </div>
                        <div className="text-base font-bold font-mono tabular-nums text-amber-300">
                          {fmtRs(remSelected)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {canEdit && isEditingDetails && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateFacilityDetails(selectedFacility.id, {
                      name: editName.trim() || selectedFacility.name,
                      category: editCategory || selectedFacility.category,
                      lender: editLender.trim() || selectedFacility.lender,
                      contractNo:
                        editContractNo.trim() || selectedFacility.contractNo,
                      rate: Number(editRate || 0),
                    });
                    setIsEditingDetails(false);
                  }}
                  className="px-6 py-4 bg-[#EDF3FA] border-b border-blue-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
                >
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Facility Name
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Bank / Lender
                    </label>
                    <input
                      type="text"
                      value={editLender}
                      onChange={(e) => setEditLender(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Contract No
                    </label>
                    <input
                      type="text"
                      value={editContractNo}
                      onChange={(e) => setEditContractNo(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Rate (%)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={editRate}
                        onChange={(e) => setEditRate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {/* Metadata & Balances */}
              <div className="px-6 py-4 bg-[#F2F7FE] border-b border-slate-200 space-y-3.5">
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Contract No</dt>
                    <dd className="font-mono font-semibold text-slate-900 mt-1 break-all">
                      {selectedFacility.contractNo}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-slate-500">Capital Remaining</dt>
                    <dd className="font-mono font-bold text-[#0F2547] tabular-nums mt-1">
                      {fmtRs(selectedFacility.remainingCapital)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-slate-500">Interest Remaining</dt>
                    <dd className="font-mono font-bold text-amber-700 tabular-nums mt-1">
                      {fmtRs(selectedFacility.remainingInterest)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-slate-500">Supporting Document</dt>
                    <dd className="mt-1 flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(selectedFacility)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] hover:text-emerald-700 hover:underline text-left truncate"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {selectedFacility.doc.name}
                        </span>
                      </button>
                      {canEdit && <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer w-fit">
                        <Plus className="w-3 h-3" />
                        <span>Add / Replace Document</span>
                        <input
                          type="file"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) onUploadDoc(selectedFacility.id, file);
                            e.target.value = "";
                          }}
                        />
                      </label>}
                    </dd>
                  </div>
                </dl>

                {/* Capital Repayment Progress */}
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1.5">
                    <span>
                      Principal Paid:{" "}
                      <span className="font-mono tabular-nums text-emerald-800 font-semibold">
                        {fmtRs(
                          Math.max(
                            0,
                            selectedFacility.principal -
                              selectedFacility.remainingCapital
                          )
                        )}
                      </span>{" "}
                      of{" "}
                      <span className="font-mono tabular-nums text-[#0F2547] font-semibold">
                        {fmtRs(selectedFacility.principal)}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#0F2547]">
                      {capProgressPct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        isSelectedDone ? "bg-emerald-600" : "bg-[#1D4ED8]"
                      }`}
                      style={{ width: `${capProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Record Payment Bar */}
              {canEdit && <form
                onSubmit={handlePaymentSubmit}
                className="px-6 py-3.5 border-b border-slate-200 bg-[#ECFDF5] space-y-2"
              >
                <div className="text-xs font-semibold text-[#065F46]">
                  Record Payment (Standing Order / PDC Cheque / Cash)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    aria-label="Payment mode"
                    className="px-3 py-1.5 text-xs border border-emerald-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="STANDING_ORDER">Standing Order</option>
                    <option value="PDC_CHEQUE">PDC Cheque</option>
                    <option value="CASH">Cash</option>
                  </select>

                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    aria-label="Payment date"
                    className="px-3 py-1.5 text-xs font-mono border border-emerald-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Ref / Cheque / SO No"
                    aria-label="Payment reference"
                    className="w-40 px-3 py-1.5 text-xs border border-emerald-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <input
                    ref={payAmountInputRef}
                    type="number"
                    step="0.01"
                    min="0"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount (Rs.)"
                    aria-label="Payment amount"
                    className="w-36 px-3 py-1.5 text-xs font-mono tabular-nums text-right border border-emerald-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <button
                    type="submit"
                    disabled={r2(payAmount) <= 0}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Payment
                  </button>
                </div>
              </form>}

              {/* Schedule Table (Matching User's Real CSV Columns + Cheque/PDC Tracking) */}
              <div className="px-6 py-4 border-b border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-[#0F2547]">
                      Repayment Schedule (Installment · Interest · Capital ·
                      Balance · Mode)
                    </h3>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ({selectedFacility.schedule.length})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit &&
                      selectedFacility.schedule.some(
                        (r) =>
                          r.status === "PENDING" &&
                          r.paymentMode !== "STANDING_ORDER"
                      ) && (
                      <button
                        type="button"
                        onClick={() =>
                          onSetAllInstallmentsMode(
                            selectedFacility.id,
                            "STANDING_ORDER"
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                        title="Set all pending installments to Standing Order"
                      >
                        Pending → Standing Order
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={downloadInstallmentScheduleTemplate}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                      title="Download Excel schedule template (.xlsx)"
                    >
                      <Download className="w-3 h-3" />
                      Template
                    </button>

                    {canEdit && <button
                      type="button"
                      onClick={() => onFeedExcelToFacility(selectedFacility.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                      title="Import or paste installments from Excel into this facility"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      Feed Excel / CSV
                    </button>}

                    {canEdit && <button
                      type="button"
                      onClick={handleOpenAddInstallment}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A8A] hover:bg-[#0F2547] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3 text-emerald-300" />
                      Add Installment
                    </button>}
                  </div>
                </div>

                {canEdit && showAddInstForm && (
                  <form
                    onSubmit={handleAddInstallmentSubmit}
                    className="p-3 bg-[#EDF3FA] border border-blue-200 rounded-lg flex flex-wrap items-end gap-2"
                  >
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Inst #
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={newInstNo}
                        onChange={(e) => setNewInstNo(e.target.value)}
                        className="w-16 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Installment Date
                      </label>
                      <input
                        type="date"
                        value={newInstDue}
                        onChange={(e) => setNewInstDue(e.target.value)}
                        className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Capital (Rs.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newInstCap}
                        onChange={(e) => setNewInstCap(e.target.value)}
                        placeholder="0.00"
                        className="w-28 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Interest (Rs.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newInstInt}
                        onChange={(e) => setNewInstInt(e.target.value)}
                        placeholder="0.00"
                        className="w-28 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Payment Mode
                      </label>
                      <select
                        value={newInstMode}
                        onChange={(e) =>
                          setNewInstMode(e.target.value as PaymentMode)
                        }
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="STANDING_ORDER">Standing Order</option>
                        <option value="PDC_CHEQUE">PDC Cheque</option>
                        <option value="CASH">Cash</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Ref / Cheque No
                      </label>
                      <input
                        type="text"
                        value={newInstChequeNo}
                        onChange={(e) => setNewInstChequeNo(e.target.value)}
                        placeholder={
                          newInstMode === "STANDING_ORDER"
                            ? "Optional SO-"
                            : "Optional CHQ-"
                        }
                        className="w-28 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => setShowAddInstForm(false)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={r2(newInstCap) <= 0 && r2(newInstInt) <= 0}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded"
                      >
                        <Plus className="w-3 h-3" />
                        Save Row
                      </button>
                    </div>
                  </form>
                )}

                {canEdit && editingInstIdx !== null &&
                  selectedFacility.schedule[editingInstIdx] && (
                    <div className="p-3 bg-[#ECFDF5] border border-emerald-300 rounded-lg flex flex-wrap items-end gap-2">
                      <div className="text-xs font-semibold text-[#065F46] mr-2 self-center">
                        Inst #{selectedFacility.schedule[editingInstIdx].inst} ·{" "}
                        {fmtRs(
                          selectedFacility.schedule[editingInstIdx].installment
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Mode
                        </label>
                        <select
                          value={instPayMode}
                          onChange={(e) =>
                            setInstPayMode(e.target.value as PaymentMode)
                          }
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        >
                          <option value="PDC_CHEQUE">PDC Cheque</option>
                          <option value="STANDING_ORDER">Standing Order</option>
                          <option value="CASH">Cash</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Ref / Cheque No
                        </label>
                        <input
                          type="text"
                          value={instChqNo}
                          onChange={(e) => setInstChqNo(e.target.value)}
                          placeholder={
                            instPayMode === "STANDING_ORDER"
                              ? "Optional SO-001"
                              : instPayMode === "PDC_CHEQUE"
                                ? "CHQ-445012"
                                : "Optional Ref"
                          }
                          className="w-32 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Payment / Cheque Date
                        </label>
                        <input
                          type="date"
                          value={instChqDate}
                          onChange={(e) => setInstChqDate(e.target.value)}
                          className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => setEditingInstIdx(null)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={
                            instPayMode === "PDC_CHEQUE" && !instChqNo.trim()
                          }
                          onClick={() => {
                            onAssignInstallmentMode(
                              selectedFacility.id,
                              editingInstIdx,
                              {
                                mode: instPayMode,
                                ref: instChqNo.trim() || undefined,
                                date:
                                  instChqDate ||
                                  selectedFacility.schedule[editingInstIdx].due,
                              }
                            );
                            setEditingInstIdx(null);
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-[#0F2547] bg-amber-300 hover:bg-amber-200 disabled:opacity-40 rounded whitespace-nowrap"
                          title="Save payment mode (Standing Order / PDC / Cash) without marking paid yet"
                        >
                          {instPayMode === "STANDING_ORDER"
                            ? "Save Standing Order"
                            : instPayMode === "PDC_CHEQUE"
                              ? "Save PDC"
                              : "Save Cash"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleInstallment(
                              selectedFacility.id,
                              editingInstIdx,
                              {
                                mode: instPayMode,
                                ref:
                                  instChqNo.trim() ||
                                  (instPayMode === "STANDING_ORDER"
                                    ? `SO-${selectedFacility.schedule[editingInstIdx].inst}`
                                    : `INST-${selectedFacility.schedule[editingInstIdx].inst}`),
                                date:
                                  instChqDate ||
                                  new Date().toISOString().split("T")[0],
                              }
                            );
                            setEditingInstIdx(null);
                          }}
                          className="px-3 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded whitespace-nowrap"
                        >
                          Mark Paid
                        </button>
                      </div>
                    </div>
                  )}

                <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-[360px] overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#0F2547] text-white">
                      <tr>
                        <th className="py-2 px-3 text-left font-semibold">
                          Inst
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Installment Date
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Installment
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Interest
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Capital
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Balance
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Mode / Ref
                        </th>
                        <th className="py-2 px-3 text-center font-semibold">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {selectedFacility.schedule.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-6 px-3 text-center text-slate-500"
                          >
                            No schedule rows yet.
                            {canEdit && (
                              <>
                                {" "}
                                Click{" "}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onFeedExcelToFacility(selectedFacility.id)
                                  }
                                  className="font-semibold text-emerald-700 hover:underline"
                                >
                                  Feed Excel / CSV
                                </button>{" "}
                                or + Add Installment above.
                              </>
                            )}
                          </td>
                        </tr>
                      ) : (
                        selectedFacility.schedule.map((row, idx) => (
                          <tr
                            key={`${row.inst}-${row.due}-${idx}`}
                            className={`transition-colors ${
                              row.status === "PAID"
                                ? "bg-emerald-50/75 hover:bg-emerald-100/60"
                                : "odd:bg-white even:bg-[#F3F7FD] hover:bg-blue-50"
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
                                  {row.status === "PENDING" ? (
                                    <span className="text-[10px] font-sans font-semibold text-amber-700 ml-1">
                                      · PDC
                                    </span>
                                  ) : null}
                                </span>
                              ) : row.paymentMode === "CASH" ? (
                                <span className="font-medium text-slate-700">
                                  Cash
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-1.5 px-3 text-center whitespace-nowrap">
                              {row.status === "PAID" ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  PAID
                                </span>
                              ) : canEdit ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenInstChequeEditor(idx)
                                    }
                                    className="px-2 py-1 text-[11px] font-semibold text-[#0F2547] bg-slate-100 hover:bg-amber-200 rounded transition-colors whitespace-nowrap shrink-0"
                                    title="Set Standing Order, PDC Cheque, or Cash mode"
                                  >
                                    Mode
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onToggleInstallment(
                                        selectedFacility.id,
                                        idx
                                      )
                                    }
                                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded transition-colors whitespace-nowrap shrink-0"
                                    title={
                                      row.paymentMode === "STANDING_ORDER"
                                        ? "Confirm Standing Order paid"
                                        : row.chequeNo
                                          ? `Clear cheque ${row.chequeNo} and mark paid`
                                          : "Mark installment as paid"
                                    }
                                  >
                                    {row.paymentMode !== "STANDING_ORDER" &&
                                    row.chequeNo
                                      ? "Clear"
                                      : "Mark Paid"}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] font-semibold text-amber-700">
                                  PENDING
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment & Cheque Log */}
              <div className="px-6 py-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-[#0F2547]">
                      Payment &amp; Cheque Log
                    </h3>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ({selectedFacility.payments.length})
                    </span>
                  </div>
                  {canEdit && <button
                    type="button"
                    onClick={() => payAmountInputRef.current?.focus()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    Add Payment
                  </button>}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-[240px] overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#065F46] text-white">
                      <tr>
                        <th className="py-2 px-3 text-left font-semibold">
                          Date
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Mode
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Reference
                        </th>
                        <th className="py-2 px-3 text-right font-semibold">
                          Amount
                        </th>
                        <th className="py-2 px-3 text-left font-semibold">
                          Note
                        </th>
                        <th className="py-2 px-3 text-center font-semibold">
                          Voucher
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {selectedFacility.payments.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-4 px-3 text-center text-slate-500"
                          >
                            No payments recorded yet.
                          </td>
                        </tr>
                      ) : (
                        selectedFacility.payments.map((p) => (
                          <tr
                            key={p.id}
                            className="odd:bg-white even:bg-[#ECFDF5]/50 hover:bg-emerald-50 transition-colors"
                          >
                            <td className="py-1.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {p.date}
                            </td>
                            <td className="py-1.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              {formatPaymentModeLabel(p.mode)}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {p.ref}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800 whitespace-nowrap">
                              {fmtRs(p.amount)}
                            </td>
                            <td className="py-1.5 px-3 text-slate-600">
                              {p.note || "—"}
                            </td>
                            <td className="py-1.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  onPrintPaymentSlip(selectedFacility, p)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F2547] hover:bg-emerald-100 rounded transition-colors"
                                title="Print payment voucher slip"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Slip</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
