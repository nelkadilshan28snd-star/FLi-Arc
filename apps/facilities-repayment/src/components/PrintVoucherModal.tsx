import React, { useEffect } from "react";
import { Printer, X } from "lucide-react";
import { PrintDocumentRequest } from "../types/finance";
import { fmtRs, formatPaymentModeLabel, r2 } from "../utils/finance";

interface PrintVoucherModalProps {
  request: PrintDocumentRequest | null;
  onClose: () => void;
}

export const PrintVoucherModal: React.FC<PrintVoucherModalProps> = ({
  request,
  onClose,
}) => {
  useEffect(() => {
    if (!request) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [request, onClose]);

  if (!request) return null;

  const todayStr = new Date().toISOString().split("T")[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print-only-container"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Printable finance document"
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl shadow-xl overflow-hidden flex flex-col max-h-[92vh] print-only-container"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Screen-only toolbar */}
        <div className="flex items-center justify-between gap-4 px-6 py-3.5 border-b border-slate-200 bg-[#0B1F3A] text-white no-print">
          <span className="text-xs font-semibold">
            Print Preview (A4 Ready)
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="p-8 overflow-y-auto space-y-6 text-slate-900">
          {/* Company Letterhead */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-[#0F2547]">
            <div>
              <div className="text-lg font-bold tracking-tight text-[#0F2547]">
                Future Life Investments Limited
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                FLi Finance · Facilities &amp; Repayment Management
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold text-[#0F2547]">
                {request.type === "FACILITY_STATEMENT"
                  ? "FACILITY ACCOUNT STATEMENT"
                  : request.type === "BOARD_BRIEF"
                    ? "EXECUTIVE BOARD PORTFOLIO BRIEF"
                    : "PAYMENT & CHEQUE VOUCHER"}
              </div>
              <div className="font-mono text-slate-500 mt-0.5">
                As of: {todayStr}
              </div>
            </div>
          </div>

          {request.type === "FACILITY_STATEMENT" && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <div className="text-slate-500">Facility Name</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {request.facility.name}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Facility ID</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {request.facility.id}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Contract No</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {request.facility.contractNo}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Lender / Bank</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {request.facility.lender}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Opening Principal</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {fmtRs(request.facility.principal)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Remaining Total</div>
                  <div className="font-mono tabular-nums font-bold text-[#0F2547] mt-0.5">
                    {fmtRs(
                      request.facility.remainingCapital +
                        request.facility.remainingInterest
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-[#0F2547] mb-2">
                  Repayment Schedule
                </h3>
                <table className="w-full text-xs border-collapse border border-slate-200">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="py-2 px-3 text-left">Inst</th>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-right">Installment</th>
                      <th className="py-2 px-3 text-right">Interest</th>
                      <th className="py-2 px-3 text-right">Capital</th>
                      <th className="py-2 px-3 text-right">Balance</th>
                      <th className="py-2 px-3 text-left">Mode / Ref</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {request.facility.schedule.map((s) => (
                      <tr key={s.inst}>
                        <td className="py-1.5 px-3 font-mono">#{s.inst}</td>
                        <td className="py-1.5 px-3 font-mono">{s.due}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {fmtRs(s.installment)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          {fmtRs(s.interest)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          {fmtRs(s.capital)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          {fmtRs(s.balance)}
                        </td>
                        <td className="py-1.5 px-3">
                          {s.paymentMode === "STANDING_ORDER" ? (
                            <span>
                              Standing Order
                              {s.chequeNo ? ` · ${s.chequeNo}` : ""}
                            </span>
                          ) : s.chequeNo ? (
                            <span className="font-mono">
                              {s.chequeNo}
                              {s.status === "PENDING" ? " (PDC)" : ""}
                            </span>
                          ) : s.paymentMode === "CASH" ? (
                            "Cash"
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-center font-semibold">
                          {s.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="text-xs font-bold text-[#0F2547] mb-2">
                  Payment History
                </h3>
                <table className="w-full text-xs border-collapse border border-slate-200">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Mode</th>
                      <th className="py-2 px-3 text-left">Reference</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3 text-left">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {request.facility.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 px-3 font-mono">{p.date}</td>
                        <td className="py-1.5 px-3">
                          {formatPaymentModeLabel(p.mode)}
                        </td>
                        <td className="py-1.5 px-3 font-mono">{p.ref}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {fmtRs(p.amount)}
                        </td>
                        <td className="py-1.5 px-3">{p.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {request.type === "PAYMENT_VOUCHER" && (
            <>
              <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <div className="text-slate-500">Payment Reference</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {request.payment.ref}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Date</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {request.payment.date}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Mode</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {formatPaymentModeLabel(request.payment.mode)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Lender / Institution</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {request.facility.lender}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="py-2 px-3 text-left">Facility ID</th>
                    <th className="py-2 px-3 text-left">Facility Name</th>
                    <th className="py-2 px-3 text-left">Contract No</th>
                    <th className="py-2 px-3 text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-2.5 px-3 font-mono">
                      {request.facility.id}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      {request.facility.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {request.facility.contractNo}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                      {fmtRs(request.payment.amount)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                    <td colSpan={3} className="py-2.5 px-3 text-right">
                      Total Voucher Amount
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F2547]">
                      {fmtRs(request.payment.amount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}

          {request.type === "COMBINED_CHEQUE_VOUCHER" && (
            <>
              <div className="grid grid-cols-3 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <div className="text-slate-500">Cheque No</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {request.chequeNo}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Cheque Date</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {request.chequeDate}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Issuing Bank</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {request.bank || "—"}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="py-2 px-3 text-left">Facility ID</th>
                    <th className="py-2 px-3 text-left">Facility Name</th>
                    <th className="py-2 px-3 text-left">Lender</th>
                    <th className="py-2 px-3 text-left">Contract No</th>
                    <th className="py-2 px-3 text-right">Allocated Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {request.items.map((item) => (
                    <tr key={item.facilityId}>
                      <td className="py-2 px-3 font-mono">{item.facilityId}</td>
                      <td className="py-2 px-3 font-semibold">
                        {item.facilityName}
                      </td>
                      <td className="py-2 px-3">{item.lender}</td>
                      <td className="py-2 px-3 font-mono">{item.contractNo}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {fmtRs(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      Total Combined Cheque Value
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F2547]">
                      {fmtRs(
                        r2(
                          request.items.reduce((s, it) => s + it.amount, 0)
                        )
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}

          {request.type === "BOARD_BRIEF" && (
            <>
              <div className="grid grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <div className="text-slate-500">Total Principal</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                    {fmtRs(
                      r2(
                        request.facilities.reduce((s, f) => s + f.principal, 0)
                      )
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Paid to Date</div>
                  <div className="font-mono tabular-nums font-bold text-emerald-700 mt-0.5">
                    {fmtRs(
                      r2(
                        request.facilities.reduce(
                          (s, f) =>
                            s + f.payments.reduce((ps, p) => ps + p.amount, 0),
                          0
                        )
                      )
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Remaining Capital</div>
                  <div className="font-mono tabular-nums font-bold text-[#0F2547] mt-0.5">
                    {fmtRs(
                      r2(
                        request.facilities.reduce(
                          (s, f) => s + f.remainingCapital,
                          0
                        )
                      )
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Remaining Interest</div>
                  <div className="font-mono tabular-nums font-bold text-amber-700 mt-0.5">
                    {fmtRs(
                      r2(
                        request.facilities.reduce(
                          (s, f) => s + f.remainingInterest,
                          0
                        )
                      )
                    )}
                  </div>
                </div>
              </div>

              {request.categories.map((cat) => {
                const items = request.facilities.filter(
                  (f) => f.category === cat.code
                );
                if (items.length === 0) return null;
                return (
                  <div key={cat.code} className="space-y-1.5">
                    <div className="text-xs font-bold text-[#0F2547]">
                      {cat.name} ({items.length})
                    </div>
                    <table className="w-full text-xs border-collapse border border-slate-200">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-2 px-3 text-left">
                            {cat.name} Name &amp; Bank
                          </th>
                          <th className="py-2 px-2 text-right">Rate</th>
                          <th className="py-2 px-3 text-right">Paid to Date</th>
                          <th className="py-2 px-3 text-right">
                            Remaining Total
                          </th>
                          <th className="py-2 px-3 text-left">Next Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {items.map((f) => {
                          const paidAmt = r2(
                            f.payments.reduce((s, p) => s + p.amount, 0)
                          );
                          const remAmt = r2(
                            f.remainingCapital + f.remainingInterest
                          );
                          const nextRow = f.schedule.find(
                            (s) => s.status === "PENDING"
                          );

                          return (
                            <tr key={f.id}>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">
                                  {f.name}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {f.lender} · {f.id}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">
                                {f.rate ? `${f.rate}%` : "—"}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-800 font-semibold">
                                {fmtRs(paidAmt)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#0F2547]">
                                {remAmt <= 0 ? "Settled" : fmtRs(remAmt)}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px]">
                                {remAmt <= 0
                                  ? "Completed"
                                  : nextRow
                                    ? `${nextRow.due} (${fmtRs(nextRow.installment)})`
                                    : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </>
          )}

          {/* Sign-off Lines */}
          <div className="grid grid-cols-3 gap-8 pt-10 text-xs text-slate-600">
            <div className="border-t border-slate-400 pt-2">Prepared By</div>
            <div className="border-t border-slate-400 pt-2">Checked By</div>
            <div className="border-t border-slate-400 pt-2">
              Authorized Signatory
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
