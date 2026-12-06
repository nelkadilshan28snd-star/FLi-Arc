import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Plus,
  Printer,
  Search,
} from "lucide-react";
import { Category, Facility } from "../types/finance";
import { fmtRs, r2 } from "../utils/finance";

interface SummaryReportViewProps {
  categories: Category[];
  facilities: Facility[];
  canEdit: boolean;
  onInspectFacility: (facility: Facility) => void;
  onPrintStatement: (facility: Facility) => void;
  onGoToNewFacility: () => void;
  onBack?: () => void;
}

export const SummaryReportView: React.FC<SummaryReportViewProps> = ({
  categories,
  facilities,
  canEdit,
  onInspectFacility,
  onPrintStatement,
  onGoToNewFacility,
  onBack,
}) => {
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "REMAINING" | "COMPLETED"
  >("ALL");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return facilities.filter((f) => {
      if (catFilter !== "ALL" && f.category !== catFilter) return false;
      const rem = r2(f.remainingCapital + f.remainingInterest);
      if (statusFilter === "REMAINING" && rem <= 0) return false;
      if (statusFilter === "COMPLETED" && rem > 0) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        f.contractNo.toLowerCase().includes(q) ||
        f.lender.toLowerCase().includes(q)
      );
    });
  }, [facilities, search, catFilter, statusFilter]);

  const totals = useMemo(() => {
    const principal = r2(filtered.reduce((s, f) => s + f.principal, 0));
    const remCap = r2(filtered.reduce((s, f) => s + f.remainingCapital, 0));
    const remInt = r2(filtered.reduce((s, f) => s + f.remainingInterest, 0));
    return {
      principal,
      remCap,
      remInt,
      remTotal: r2(remCap + remInt),
    };
  }, [filtered]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#EDF3FA]">
        <div className="flex items-start gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 mt-0.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <div>
            <h2 className="text-base font-semibold text-[#0F2547]">
              Loan &amp; Lease Summary Ledger
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Click any facility row to inspect its schedule, or print an account
              statement.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter facilities..."
              aria-label="Filter summary ledger"
              className="w-48 pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "ALL" | "REMAINING" | "COMPLETED"
              )
            }
            aria-label="Filter by status"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="ALL">All Statuses</option>
            <option value="REMAINING">Remaining</option>
            <option value="COMPLETED">Completed</option>
          </select>

          {canEdit && <button
            type="button"
            onClick={onGoToNewFacility}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Facility
          </button>}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#0B1F3A] text-white">
              <th className="py-2.5 px-4 text-left font-semibold">Category</th>
              <th className="py-2.5 px-4 text-left font-semibold">ID</th>
              <th className="py-2.5 px-4 text-left font-semibold">Name</th>
              <th className="py-2.5 px-4 text-left font-semibold">
                Contract No
              </th>
              <th className="py-2.5 px-4 text-right font-semibold">
                Principal
              </th>
              <th className="py-2.5 px-4 text-right font-semibold">
                Remaining Capital
              </th>
              <th className="py-2.5 px-4 text-right font-semibold">
                Remaining Interest
              </th>
              <th className="py-2.5 px-4 text-right font-semibold">
                Remaining Total
              </th>
              <th className="py-2.5 px-4 text-left font-semibold">Status</th>
              <th className="py-2.5 px-4 text-center font-semibold">Print</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="py-10 px-4 text-center text-slate-500"
                >
                  No facilities match the selected filters.
                </td>
              </tr>
            ) : (
              filtered.map((f) => {
                const rem = r2(f.remainingCapital + f.remainingInterest);
                const done = rem <= 0;
                const catName =
                  categories.find((c) => c.code === f.category)?.name ??
                  f.category;

                return (
                  <tr
                    key={f.id}
                    onClick={() => onInspectFacility(f)}
                    className="hover:bg-emerald-50/50 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-4 text-slate-600 whitespace-nowrap">
                      {catName}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {f.id}
                    </td>
                    <td className="py-2 px-4 font-semibold text-slate-900">
                      <div>{f.name}</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        {f.lender}
                      </div>
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {f.contractNo}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtRs(f.principal)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtRs(f.remainingCapital)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {fmtRs(f.remainingInterest)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#0F2547] whitespace-nowrap">
                      {fmtRs(rem)}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      {done ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Remaining
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2 px-4 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onPrintStatement(f)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F2547] hover:bg-slate-100 rounded transition-colors"
                        title="Print facility statement"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr className="bg-[#EDF3FA] border-t-2 border-[#0F2547]/20 font-semibold text-[#0F2547]">
                <td colSpan={4} className="py-3 px-4">
                  Portfolio Totals ({filtered.length} facilit
                  {filtered.length === 1 ? "y" : "ies"})
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {fmtRs(totals.principal)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {fmtRs(totals.remCap)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {fmtRs(totals.remInt)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {fmtRs(totals.remTotal)}
                </td>
                <td colSpan={2} className="py-3 px-4" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
