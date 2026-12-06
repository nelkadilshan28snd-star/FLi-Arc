import React, { useEffect, useMemo, useState } from "react";
import { Printer, X } from "lucide-react";
import { Facility } from "../types/finance";
import { fmtRs, r2 } from "../utils/finance";

interface CombinedChequeModalProps {
  isOpen: boolean;
  facilities: Facility[];
  onClose: () => void;
  onApply: (payload: {
    chequeNo: string;
    chequeDate: string;
    bank: string;
    allocations: Record<string, number>;
    openPrintAfter?: boolean;
  }) => void;
}

export const CombinedChequeModal: React.FC<CombinedChequeModalProps> = ({
  isOpen,
  facilities,
  onClose,
  onApply,
}) => {
  const [chequeNo, setChequeNo] = useState("");
  const [chequeDate, setChequeDate] = useState("2026-12-01");
  const [bank, setBank] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    setAmounts({});
    setChequeNo("");
    setBank("");
    setChequeDate(new Date().toISOString().split("T")[0]);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const totalCheque = useMemo(() => {
    return r2(
      Object.values(amounts).reduce((sum, val) => sum + r2(val), 0)
    );
  }, [amounts]);

  const allocatedCount = useMemo(() => {
    return Object.values(amounts).filter((val) => r2(val) > 0).length;
  }, [amounts]);

  if (!isOpen) return null;

  const submitAllocations = (openPrintAfter: boolean) => {
    const numericAllocations: Record<string, number> = {};
    Object.entries(amounts).forEach(([id, raw]) => {
      const val = r2(raw);
      if (val > 0) numericAllocations[id] = val;
    });
    if (Object.keys(numericAllocations).length === 0) return;

    onApply({
      chequeNo: chequeNo.trim() || "CHQ-MULTI",
      chequeDate: chequeDate || new Date().toISOString().split("T")[0],
      bank: bank.trim(),
      allocations: numericAllocations,
      openPrintAfter,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="combined-cheque-title"
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-[#0B1F3A] text-white">
          <div>
            <h2 id="combined-cheque-title" className="text-base font-semibold">
              Single Cheque Across Multiple Loans &amp; Leases
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Allocate portions of a single cheque across 2, 3, 4 or more active
              facilities.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label="Close combined cheque dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAllocations(false);
          }}
          className="flex flex-col min-h-0 flex-1"
        >
          <div className="p-6 overflow-y-auto space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="chq-no"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Cheque No
                </label>
                <input
                  id="chq-no"
                  type="text"
                  value={chequeNo}
                  onChange={(e) => setChequeNo(e.target.value)}
                  placeholder="CHQ-99210"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="chq-date"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Cheque Date
                </label>
                <input
                  id="chq-date"
                  type="date"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="chq-bank"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Issuing Bank
                </label>
                <input
                  id="chq-bank"
                  type="text"
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                  placeholder="BOC / Commercial Bank"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Facility Allocations ({facilities.length} available)
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {allocatedCount} selected
                </span>
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-[300px] overflow-y-auto">
                {facilities.map((f) => {
                  const rem = r2(f.remainingCapital + f.remainingInterest);
                  const nextPending = f.schedule.find(
                    (s) => s.status === "PENDING"
                  );

                  return (
                    <div
                      key={f.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 bg-white hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {f.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono">{f.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{f.lender}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Rem: {fmtRs(rem)}
                          </span>
                          {nextPending && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">
                                Next: {nextPending.due}
                              </span>
                            </>
                          )}
                          {nextPending?.chequeNo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-amber-700 font-semibold">
                                PDC {nextPending.chequeNo}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {nextPending && rem > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setAmounts((prev) => ({
                                ...prev,
                                [f.id]: nextPending.installment.toFixed(2),
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                            title={`Fill next installment (#${nextPending.inst})`}
                          >
                            Fill #{nextPending.inst}
                          </button>
                        )}
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={amounts[f.id] ?? ""}
                          onChange={(e) =>
                            setAmounts((prev) => ({
                              ...prev,
                              [f.id]: e.target.value,
                            }))
                          }
                          placeholder="0.00"
                          aria-label={`Amount for ${f.name}`}
                          className="w-36 px-3 py-1.5 text-sm text-right font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-t border-slate-200 bg-slate-50">
            <div>
              <span className="text-xs text-slate-500 block">
                Total Cheque Amount
              </span>
              <span className="text-lg font-semibold text-[#0F2547] font-mono tabular-nums">
                {fmtRs(totalCheque)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={totalCheque <= 0}
                onClick={() => submitAllocations(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F2547] bg-white border border-[#0F2547]/30 rounded-lg hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Save &amp; Print Voucher
              </button>
              <button
                type="submit"
                disabled={totalCheque <= 0}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                Save Single Cheque
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
