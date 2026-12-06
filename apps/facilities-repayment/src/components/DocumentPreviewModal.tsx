import React, { useEffect } from "react";
import { Download, FileText, X } from "lucide-react";
import { Facility } from "../types/finance";
import { fmtRs, r2 } from "../utils/finance";

interface DocumentPreviewModalProps {
  facility: Facility | null;
  onClose: () => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  facility,
  onClose,
}) => {
  useEffect(() => {
    if (!facility) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [facility, onClose]);

  if (!facility) return null;

  const isLocalUpload = facility.doc.url && facility.doc.url.startsWith("blob:");
  const isImage = facility.doc.type?.startsWith("image/");
  const isPdf =
    facility.doc.type === "application/pdf" ||
    facility.doc.name.toLowerCase().endsWith(".pdf");

  const handleDownloadSummary = () => {
    const rem = r2(facility.remainingCapital + facility.remainingInterest);
    const content = [
      "FUTURE LIFE INVESTMENTS LIMITED — FACILITY DOCUMENT RECORD",
      "============================================================",
      `Facility ID:         ${facility.id}`,
      `Facility Name:       ${facility.name}`,
      `Category:            ${facility.category}`,
      `Contract No:         ${facility.contractNo}`,
      `Lender / Bank:       ${facility.lender}`,
      `Start Date:          ${facility.startDate}`,
      `Document Filename:   ${facility.doc.name}`,
      `Principal Value:     ${fmtRs(facility.principal)}`,
      `Remaining Capital:   ${fmtRs(facility.remainingCapital)}`,
      `Remaining Interest:  ${fmtRs(facility.remainingInterest)}`,
      `Remaining Total:     ${fmtRs(rem)}`,
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${facility.id}_Document_Summary.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-modal-title"
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-[#0B1F3A] text-white">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3
                id="doc-modal-title"
                className="text-base font-semibold truncate"
              >
                {facility.doc.name}
              </h3>
              <p className="text-xs text-slate-300 truncate">
                {facility.id} · Contract {facility.contractNo} · {facility.lender}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label="Close document preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {isLocalUpload && isImage ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
              <img
                src={facility.doc.url}
                alt={facility.doc.name}
                referrerPolicy="no-referrer"
                className="w-full max-h-[420px] object-contain mx-auto"
              />
            </div>
          ) : isLocalUpload && isPdf ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 h-[420px]">
              <iframe
                src={facility.doc.url}
                title={facility.doc.name}
                className="w-full h-full border-0"
              />
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="text-sm font-medium text-slate-900">
                Supporting Agreement Reference
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                This facility record references{" "}
                <span className="font-mono font-medium text-slate-900">
                  {facility.doc.name}
                </span>
                . You can upload a replacement PDF or image file directly in the
                facility detail panel to preview it inline.
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-3 border-t border-slate-200 text-xs">
                <div>
                  <dt className="text-slate-500">Contract Number</dt>
                  <dd className="font-mono font-medium text-slate-900 mt-0.5">
                    {facility.contractNo}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Lender / Institution</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {facility.lender}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Original Principal</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums mt-0.5">
                    {fmtRs(facility.principal)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Remaining</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums mt-0.5">
                    {fmtRs(
                      facility.remainingCapital + facility.remainingInterest
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          {isLocalUpload ? (
            <a
              href={facility.doc.url}
              download={facility.doc.name}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download File
            </a>
          ) : (
            <button
              type="button"
              onClick={handleDownloadSummary}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Summary Sheet
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
