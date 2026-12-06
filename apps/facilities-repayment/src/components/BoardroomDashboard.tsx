import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Landmark,
  Plus,
  Printer,
} from "lucide-react";
import { Category, Facility } from "../types/finance";
import { fmtRs, r2 } from "../utils/finance";

interface BoardroomDashboardProps {
  categories: Category[];
  facilities: Facility[];
  canEdit: boolean;
  onInspectFacility: (facilityId: string, categoryCode: string) => void;
  onGoToNewFacility: (categoryCode?: string) => void;
  onOpenCombinedCheque: () => void;
  onPrintBoardBrief: () => void;
}

type DrilldownCardKey = "CAPITAL" | "PAID" | "REMAINING" | "DUE30" | null;

export const BoardroomDashboard: React.FC<BoardroomDashboardProps> = ({
  categories,
  facilities,
  canEdit,
  onInspectFacility,
  onGoToNewFacility,
  onOpenCombinedCheque,
  onPrintBoardBrief,
}) => {
  const [showAllFacilities, setShowAllFacilities] = useState(false);
  const [exposureMode, setExposureMode] = useState<"BANK" | "CATEGORY">("BANK");
  const [activeCardDrilldown, setActiveCardDrilldown] =
    useState<DrilldownCardKey>(null);

  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);

  const summary = useMemo(() => {
    const activeFacilities = facilities.filter(
      (f) => r2(f.remainingCapital + f.remainingInterest) > 0
    );
    const closedCount = facilities.length - activeFacilities.length;

    const totalPrincipal = r2(
      facilities.reduce((s, f) => s + f.principal, 0)
    );
    const activeCapital = r2(
      activeFacilities.reduce((s, f) => s + f.principal, 0)
    );
    const remainingCapital = r2(
      activeFacilities.reduce((s, f) => s + f.remainingCapital, 0)
    );
    const remainingInterest = r2(
      activeFacilities.reduce((s, f) => s + f.remainingInterest, 0)
    );
    const remainingTotal = r2(remainingCapital + remainingInterest);

    const paidToDate = r2(
      facilities.reduce(
        (sum, f) =>
          sum + f.payments.reduce((pSum, p) => pSum + p.amount, 0),
        0
      )
    );
    const totalPayable = r2(paidToDate + remainingTotal);
    const paidPctOfPayable =
      totalPayable > 0
        ? Math.min(100, Math.round((paidToDate / totalPayable) * 1000) / 10)
        : 0;

    const weightedRateNum = activeFacilities.reduce(
      (s, f) => s + (f.rate || 0) * f.remainingCapital,
      0
    );
    const avgRate =
      remainingCapital > 0
        ? r2(weightedRateNum / remainingCapital)
        : activeFacilities.length > 0
          ? r2(
              activeFacilities.reduce((s, f) => s + (f.rate || 0), 0) /
                activeFacilities.length
            )
          : 0;

    const refTime = new Date(`${todayStr}T00:00:00Z`).getTime();
    let dueNext30Total = 0;
    let dueNext30Count = 0;
    let pdcCoveredCount = 0;
    let soCoveredCount = 0;

    const upcomingItems: {
      facilityId: string;
      facilityName: string;
      category: string;
      lender: string;
      inst: number;
      due: string;
      amount: number;
      daysDiff: number;
      chequeNo?: string;
      paymentMode?: Facility["schedule"][number]["paymentMode"];
    }[] = [];

    const due30ByCategory = new Map<
      string,
      { total: number; count: number; pdcCount: number; soCount: number }
    >();

    activeFacilities.forEach((f) => {
      f.schedule.forEach((row) => {
        if (row.status !== "PENDING") return;
        const dueTime = new Date(`${row.due}T00:00:00Z`).getTime();
        if (!Number.isFinite(dueTime)) return;
        const daysDiff = Math.round((dueTime - refTime) / 86400000);

        const isSo = row.paymentMode === "STANDING_ORDER";
        const isPdc =
          !isSo && (row.paymentMode === "PDC_CHEQUE" || Boolean(row.chequeNo));

        if (daysDiff <= 30) {
          dueNext30Total = r2(dueNext30Total + row.installment);
          dueNext30Count += 1;
          if (isSo) soCoveredCount += 1;
          else if (isPdc) pdcCoveredCount += 1;

          const curr = due30ByCategory.get(f.category) || {
            total: 0,
            count: 0,
            pdcCount: 0,
            soCount: 0,
          };
          curr.total = r2(curr.total + row.installment);
          curr.count += 1;
          if (isSo) curr.soCount += 1;
          else if (isPdc) curr.pdcCount += 1;
          due30ByCategory.set(f.category, curr);
        }
        if (daysDiff <= 60) {
          upcomingItems.push({
            facilityId: f.id,
            facilityName: f.name,
            category: f.category,
            lender: f.lender,
            inst: row.inst,
            due: row.due,
            amount: row.installment,
            daysDiff,
            chequeNo: row.chequeNo,
            paymentMode: row.paymentMode,
          });
        }
      });
    });

    upcomingItems.sort((a, b) => a.daysDiff - b.daysDiff);

    const categoryBreakdown = categories.map((cat) => {
      const catAll = facilities.filter((f) => f.category === cat.code);
      const catActive = catAll.filter(
        (f) => r2(f.remainingCapital + f.remainingInterest) > 0
      );
      const principalAll = r2(catAll.reduce((s, f) => s + f.principal, 0));
      const principalActive = r2(
        catActive.reduce((s, f) => s + f.principal, 0)
      );
      const remCap = r2(
        catActive.reduce((s, f) => s + f.remainingCapital, 0)
      );
      const remInt = r2(
        catActive.reduce((s, f) => s + f.remainingInterest, 0)
      );
      const remTotal = r2(remCap + remInt);
      const paid = r2(
        catAll.reduce(
          (sum, f) => sum + f.payments.reduce((ps, p) => ps + p.amount, 0),
          0
        )
      );
      const payable = r2(paid + remTotal);
      const paidPct =
        payable > 0 ? Math.min(100, Math.round((paid / payable) * 1000) / 10) : 0;
      const due30 = due30ByCategory.get(cat.code) || {
        total: 0,
        count: 0,
        pdcCount: 0,
        soCount: 0,
      };

      const facilityDetails = catAll.map((f) => {
        const fPaid = r2(f.payments.reduce((ps, p) => ps + p.amount, 0));
        const fRemCap = r2(f.remainingCapital);
        const fRemInt = r2(f.remainingInterest);
        const fRemTotal = r2(fRemCap + fRemInt);
        const fPayable = r2(fPaid + fRemTotal);
        const fPaidPct =
          fPayable > 0
            ? Math.min(100, Math.round((fPaid / fPayable) * 1000) / 10)
            : 0;
        const fDue30 = f.schedule
          .filter((row) => {
            if (row.status !== "PENDING") return false;
            const dueTime = new Date(`${row.due}T00:00:00Z`).getTime();
            if (!Number.isFinite(dueTime)) return false;
            return Math.round((dueTime - refTime) / 86400000) <= 30;
          })
          .reduce((s, row) => r2(s + row.installment), 0);

        return {
          facility: f,
          isActive: fRemTotal > 0,
          paid: fPaid,
          payable: fPayable,
          paidPct: fPaidPct,
          remCap: fRemCap,
          remInt: fRemInt,
          remTotal: fRemTotal,
          due30: fDue30,
        };
      });

      return {
        category: cat,
        totalCount: catAll.length,
        activeCount: catActive.length,
        principalAll,
        principalActive,
        remCap,
        remInt,
        remTotal,
        paid,
        payable,
        paidPct,
        due30Total: due30.total,
        due30Count: due30.count,
        due30PdcCount: due30.pdcCount,
        due30SoCount: due30.soCount,
        facilityDetails,
      };
    });

    return {
      activeCount: activeFacilities.length,
      closedCount,
      totalPrincipal,
      activeCapital,
      remainingCapital,
      remainingInterest,
      remainingTotal,
      paidToDate,
      totalPayable,
      paidPctOfPayable,
      avgRate,
      dueNext30Total,
      dueNext30Count,
      pdcCoveredCount,
      soCoveredCount,
      upcomingItems,
      categoryBreakdown,
    };
  }, [facilities, categories, todayStr]);

  // Group facilities cleanly by Category (e.g. Loan -> named loans, Lease -> named leases)
  const groupedByCategory = useMemo(() => {
    const mapRow = (f: Facility) => {
      const remTotal = r2(f.remainingCapital + f.remainingInterest);
      const isDone = remTotal <= 0;
      const paidAmount = r2(f.payments.reduce((s, p) => s + p.amount, 0));
      const paidInstCount = f.schedule.filter(
        (s) => s.status === "PAID"
      ).length;
      const totalInstCount = f.schedule.length;
      const nextDue = f.schedule.find((s) => s.status === "PENDING") ?? null;
      const maturityDate =
        f.schedule.length > 0
          ? f.schedule[f.schedule.length - 1].due
          : f.startDate;
      const progressPct =
        f.principal > 0
          ? Math.min(
              100,
              Math.max(
                0,
                Math.round(
                  ((f.principal - f.remainingCapital) / f.principal) * 100
                )
              )
            )
          : 100;

      return {
        facility: f,
        remTotal,
        isDone,
        paidAmount,
        paidInstCount,
        totalInstCount,
        nextDue,
        maturityDate,
        progressPct,
      };
    };

    return categories.map((cat) => {
      const allInCat = facilities.filter((f) => f.category === cat.code);
      const visibleInCat = showAllFacilities
        ? allInCat
        : allInCat.filter(
            (f) => r2(f.remainingCapital + f.remainingInterest) > 0
          );

      const items = visibleInCat.map(mapRow);
      const subtotalPaid = r2(
        allInCat.reduce(
          (sum, f) => sum + f.payments.reduce((ps, p) => ps + p.amount, 0),
          0
        )
      );
      const subtotalRemaining = r2(
        allInCat.reduce(
          (sum, f) => sum + f.remainingCapital + f.remainingInterest,
          0
        )
      );

      return {
        category: cat,
        items,
        totalCountInCat: allInCat.length,
        subtotalPaid,
        subtotalRemaining,
      };
    });
  }, [categories, facilities, showAllFacilities]);

  const exposureRows = useMemo(() => {
    if (exposureMode === "BANK") {
      const map = new Map<
        string,
        {
          label: string;
          remaining: number;
          principal: number;
          count: number;
          weightedRateSum: number;
          firstFacilityId: string;
          firstCategory: string;
        }
      >();
      facilities.forEach((f) => {
        const key = f.lender.trim() || "Unspecified";
        const rem = r2(f.remainingCapital + f.remainingInterest);
        if (rem <= 0) return;
        const curr = map.get(key);
        if (curr) {
          curr.remaining = r2(curr.remaining + rem);
          curr.principal = r2(curr.principal + f.principal);
          curr.count += 1;
          curr.weightedRateSum += (f.rate || 0) * rem;
        } else {
          map.set(key, {
            label: key,
            remaining: rem,
            principal: r2(f.principal),
            count: 1,
            weightedRateSum: (f.rate || 0) * rem,
            firstFacilityId: f.id,
            firstCategory: f.category,
          });
        }
      });
      return Array.from(map.values())
        .map((x) => ({
          ...x,
          avgRate: x.remaining > 0 ? r2(x.weightedRateSum / x.remaining) : 0,
        }))
        .sort((a, b) => b.remaining - a.remaining);
    }

    return categories
      .map((c) => {
        const items = facilities.filter(
          (f) =>
            f.category === c.code &&
            r2(f.remainingCapital + f.remainingInterest) > 0
        );
        const remaining = r2(
          items.reduce(
            (s, f) => s + f.remainingCapital + f.remainingInterest,
            0
          )
        );
        const principal = r2(items.reduce((s, f) => s + f.principal, 0));
        const weightedRateSum = items.reduce(
          (s, f) =>
            s + (f.rate || 0) * (f.remainingCapital + f.remainingInterest),
          0
        );
        return {
          label: c.name,
          remaining,
          principal,
          count: items.length,
          avgRate: remaining > 0 ? r2(weightedRateSum / remaining) : 0,
          firstFacilityId: items[0]?.id || "",
          firstCategory: c.code,
        };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.remaining - a.remaining);
  }, [facilities, categories, exposureMode]);

  const totalActiveExposure = useMemo(
    () =>
      Math.max(
        1,
        exposureRows.reduce((s, r) => s + r.remaining, 0)
      ),
    [exposureRows]
  );

  const toggleDrilldown = (key: Exclude<DrilldownCardKey, null>) => {
    setActiveCardDrilldown((prev) => (prev === key ? null : key));
  };

  const loanSummary = summary.categoryBreakdown.find(
    (c) => c.category.code === "LOAN"
  );
  const leaseSummary = summary.categoryBreakdown.find(
    (c) => c.category.code === "LEASE"
  );

  return (
    <div className="space-y-5">
      {/* Executive Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0F2547]">
            Executive Loan &amp; Lease Summary
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Portfolio position as of{" "}
            <span className="font-mono font-semibold text-slate-800">
              {todayStr}
            </span>{" "}
            · {summary.activeCount} active facilit
            {summary.activeCount === 1 ? "y" : "ies"} · Weighted avg. rate{" "}
            <span className="font-mono font-semibold text-[#065F46]">
              {summary.avgRate}%
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrintBoardBrief}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2547] bg-[#F2F7FE] border border-blue-200 rounded-lg hover:bg-blue-100/70 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Board Brief
          </button>

          {canEdit && <button
            type="button"
            onClick={onOpenCombinedCheque}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2547] bg-amber-300 rounded-lg hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Combined Cheque
          </button>}

          {canEdit && <button
            type="button"
            onClick={() => onGoToNewFacility()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Loan / Lease
          </button>}
        </div>
      </div>

      {/* 4 Interactive Executive KPI Cards (Click any card to inspect Loan vs Lease & Category Breakdown) */}
      <section aria-label="Key executive figures" className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: Loan & Lease Capital Amount */}
          <button
            type="button"
            onClick={() => toggleDrilldown("CAPITAL")}
            aria-expanded={activeCardDrilldown === "CAPITAL"}
            className={`text-left bg-white rounded-xl px-5 py-4 shadow-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeCardDrilldown === "CAPITAL"
                ? "border-2 border-[#0F2547] bg-[#F8FBFF]"
                : "border border-slate-200 hover:border-blue-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Loan &amp; Lease Capital Amount
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1E3A8A]">
                {activeCardDrilldown === "CAPITAL" ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#0F2547] truncate">
              {fmtRs(summary.activeCapital)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums">
              <span>
                Loan {fmtRs(loanSummary?.principalActive ?? 0)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Lease {fmtRs(leaseSummary?.principalActive ?? 0)}
              </span>
            </div>
          </button>

          {/* Card 2: Paid Out of Total Payable */}
          <button
            type="button"
            onClick={() => toggleDrilldown("PAID")}
            aria-expanded={activeCardDrilldown === "PAID"}
            className={`text-left bg-white rounded-xl px-5 py-4 shadow-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeCardDrilldown === "PAID"
                ? "border-2 border-emerald-700 bg-[#F4FBF8]"
                : "border border-slate-200 hover:border-emerald-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Paid of Total Payable
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                {activeCardDrilldown === "PAID" ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#065F46] truncate">
              {fmtRs(summary.paidToDate)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600 truncate font-mono tabular-nums">
              <span className="font-semibold text-emerald-700">
                {summary.paidPctOfPayable}%
              </span>{" "}
              of {fmtRs(summary.totalPayable)}
            </div>
          </button>

          {/* Card 3: Active Loan & Lease Remaining Balance */}
          <button
            type="button"
            onClick={() => toggleDrilldown("REMAINING")}
            aria-expanded={activeCardDrilldown === "REMAINING"}
            className={`text-left bg-white rounded-xl px-5 py-4 shadow-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeCardDrilldown === "REMAINING"
                ? "border-2 border-[#0F2547] bg-[#F8FBFF]"
                : "border border-slate-200 hover:border-blue-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Active Remaining Balance
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1E3A8A]">
                {activeCardDrilldown === "REMAINING" ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#0F2547] truncate">
              {fmtRs(summary.remainingTotal)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600 font-mono tabular-nums truncate">
              Loan {fmtRs(loanSummary?.remTotal ?? 0)} · Lease{" "}
              {fmtRs(leaseSummary?.remTotal ?? 0)}
            </div>
          </button>

          {/* Card 4: Due Within 30 Days */}
          <button
            type="button"
            onClick={() => toggleDrilldown("DUE30")}
            aria-expanded={activeCardDrilldown === "DUE30"}
            className={`text-left bg-white rounded-xl px-5 py-4 shadow-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              activeCardDrilldown === "DUE30"
                ? "border-2 border-amber-600 bg-amber-50/40"
                : "border border-slate-200 hover:border-amber-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Due Within 30 Days
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700">
                {activeCardDrilldown === "DUE30" ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-700 truncate">
              {fmtRs(summary.dueNext30Total)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                {summary.dueNext30Count} inst.
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-sky-700">
                {summary.soCoveredCount} SO
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-emerald-700">
                {summary.pdcCoveredCount} PDC
              </span>
            </div>
          </button>
        </div>

        {/* Interactive Category Breakdown Panel (Loans vs Leases vs Custom Categories Separately) */}
        {activeCardDrilldown && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3 bg-[#0F2547] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">
                  {activeCardDrilldown === "CAPITAL" &&
                    "Loan & Lease Capital Breakdown by Category"}
                  {activeCardDrilldown === "PAID" &&
                    "Paid vs Total Payable Breakdown by Category"}
                  {activeCardDrilldown === "REMAINING" &&
                    "Active Remaining Balance — Loan & Lease Breakdown"}
                  {activeCardDrilldown === "DUE30" &&
                    "Due Within 30 Days — Breakdown by Category"}
                </h3>
                <p className="text-[11px] text-sky-200 mt-0.5">
                  Showing each category separately with its individual named
                  facilities. Click any facility to open its schedule.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveCardDrilldown(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-lg transition-colors shrink-0 whitespace-nowrap"
                aria-label="Back to dashboard cards"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-[#F4F8FD]">
              {summary.categoryBreakdown.map((catBlock) => {
                const catMetricValue =
                  activeCardDrilldown === "CAPITAL"
                    ? catBlock.principalActive
                    : activeCardDrilldown === "PAID"
                      ? catBlock.paid
                      : activeCardDrilldown === "REMAINING"
                        ? catBlock.remTotal
                        : catBlock.due30Total;

                return (
                  <div
                    key={catBlock.category.code}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="px-4 py-3 bg-[#EDF3FA] border-b border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-[#0F2547]">
                          {catBlock.category.name}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {catBlock.activeCount} active · {catBlock.totalCount}{" "}
                          total
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-[#0F2547]">
                          {fmtRs(catMetricValue)}
                        </div>
                        {activeCardDrilldown === "REMAINING" && (
                          <div className="text-[11px] text-slate-600">
                            Cap {fmtRs(catBlock.remCap)} · Int{" "}
                            {fmtRs(catBlock.remInt)}
                          </div>
                        )}
                        {activeCardDrilldown === "PAID" && (
                          <div className="text-[11px] text-emerald-700 font-semibold">
                            {catBlock.paidPct}% of {fmtRs(catBlock.payable)}
                          </div>
                        )}
                        {activeCardDrilldown === "DUE30" && (
                          <div className="text-[11px] text-amber-700">
                            {catBlock.due30Count} inst · {catBlock.due30SoCount}{" "}
                            SO · {catBlock.due30PdcCount} PDC
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 flex-1">
                      {catBlock.facilityDetails.length === 0 ? (
                        <div className="px-4 py-5 text-center text-xs text-slate-500">
                          No {catBlock.category.name.toLowerCase()} facilities
                          yet.{" "}
                          {canEdit && <button
                            type="button"
                            onClick={() =>
                              onGoToNewFacility(catBlock.category.code)
                            }
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            + Add {catBlock.category.name}
                          </button>}
                        </div>
                      ) : (
                        catBlock.facilityDetails.map((item) => (
                          <button
                            key={item.facility.id}
                            type="button"
                            onClick={() =>
                              onInspectFacility(
                                item.facility.id,
                                item.facility.category
                              )
                            }
                            className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F2F7FE] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F2547] truncate">
                                {item.facility.name}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                {item.facility.lender}
                                {item.facility.rate
                                  ? ` · ${item.facility.rate}%`
                                  : ""}
                                {!item.isActive ? " · Settled" : ""}
                              </div>
                            </div>

                            <div className="text-right shrink-0 font-mono tabular-nums">
                              {activeCardDrilldown === "CAPITAL" && (
                                <div className="text-xs font-bold text-[#0F2547]">
                                  {fmtRs(item.facility.principal)}
                                </div>
                              )}
                              {activeCardDrilldown === "PAID" && (
                                <>
                                  <div className="text-xs font-bold text-emerald-700">
                                    {fmtRs(item.paid)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {item.paidPct}% of {fmtRs(item.payable)}
                                  </div>
                                </>
                              )}
                              {activeCardDrilldown === "REMAINING" && (
                                <>
                                  <div className="text-xs font-bold text-[#0F2547]">
                                    {fmtRs(item.remTotal)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Cap {fmtRs(item.remCap)} · Int{" "}
                                    {fmtRs(item.remInt)}
                                  </div>
                                </>
                              )}
                              {activeCardDrilldown === "DUE30" && (
                                <div className="text-xs font-bold text-amber-700">
                                  {fmtRs(item.due30)}
                                </div>
                              )}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Category-Grouped Facilities Overview (Loan -> Named Loans, Lease -> Named Leases) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F2547]">
              Running Facilities by Category
            </h3>
            <p className="text-xs text-slate-600">
              Each Loan, Lease, or custom category lists its individual named
              facilities below. Click any row to manage its schedule &amp;
              cheques.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-lg shadow-xs">
            <button
              type="button"
              onClick={() => setShowAllFacilities(false)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                !showAllFacilities
                  ? "bg-[#0F2547] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Active Only ({summary.activeCount})
            </button>
            <button
              type="button"
              onClick={() => setShowAllFacilities(true)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                showAllFacilities
                  ? "bg-[#0F2547] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All ({facilities.length})
            </button>
          </div>
        </div>

        {groupedByCategory.map(
          ({
            category,
            items,
            totalCountInCat,
            subtotalPaid,
            subtotalRemaining,
          }) => (
            <div
              key={category.code}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
            >
              <div className="px-5 py-3 bg-[#0F2547] text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold">{category.name}</span>
                  <span className="text-xs font-mono text-sky-200">
                    {items.length} shown · {totalCountInCat} total
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="font-mono tabular-nums">
                    <span className="text-sky-200 mr-1.5">Paid:</span>
                    <span className="font-semibold text-emerald-300">
                      {fmtRs(subtotalPaid)}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums">
                    <span className="text-sky-200 mr-1.5">Remaining:</span>
                    <span className="font-semibold text-amber-300">
                      {fmtRs(subtotalRemaining)}
                    </span>
                  </div>
                  {canEdit && <button
                    type="button"
                    onClick={() => onGoToNewFacility(category.code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add {category.name}
                  </button>}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F2F7FE] border-b border-slate-200 text-[#0F2547]">
                      <th className="py-2 px-4 text-left font-semibold">
                        {category.name} Name &amp; Bank / Institution
                      </th>
                      <th className="py-2 px-3 text-right font-semibold">
                        Rate
                      </th>
                      <th className="py-2 px-4 text-right font-semibold">
                        Paid to Date
                      </th>
                      <th className="py-2 px-4 text-right font-semibold">
                        Remaining Balance
                      </th>
                      <th className="py-2 px-4 text-left font-semibold">
                        Next Due &amp; Mode
                      </th>
                      <th className="py-2 px-3 text-left font-semibold">
                        Finishes
                      </th>
                      <th className="py-2 px-4 text-right font-semibold">
                        Progress
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-6 px-4 text-center text-slate-500"
                        >
                          No {showAllFacilities ? "" : "active "}
                          {category.name.toLowerCase()} facilities yet.{" "}
                          {canEdit && <button
                            type="button"
                            onClick={() => onGoToNewFacility(category.code)}
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            + Add {category.name}
                          </button>}
                        </td>
                      </tr>
                    ) : (
                      items.map(
                        ({
                          facility: f,
                          remTotal,
                          isDone,
                          paidAmount,
                          paidInstCount,
                          totalInstCount,
                          nextDue,
                          maturityDate,
                          progressPct,
                        }) => (
                          <tr
                            key={f.id}
                            onClick={() => onInspectFacility(f.id, f.category)}
                            className="hover:bg-[#F2F7FE] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#0F2547] text-sm">
                                {f.name}
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1.5">
                                <span className="font-semibold text-slate-800">
                                  {f.lender}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-slate-500">
                                  {f.id}
                                </span>
                                {f.contractNo && f.contractNo !== "-" && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-slate-500">
                                      {f.contractNo}
                                    </span>
                                  </>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0F2547] whitespace-nowrap">
                              {f.rate ? `${f.rate}%` : "—"}
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="font-mono tabular-nums font-semibold text-emerald-800">
                                {fmtRs(paidAmount)}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {paidInstCount} / {totalInstCount} inst.
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isDone ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Settled
                                </span>
                              ) : (
                                <>
                                  <div className="font-mono tabular-nums font-bold text-[#0F2547]">
                                    {fmtRs(remTotal)}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    Cap {fmtRs(f.remainingCapital)}
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              {isDone ? (
                                <span className="text-slate-400">
                                  Completed
                                </span>
                              ) : nextDue ? (
                                <div>
                                  <div className="font-mono tabular-nums font-semibold text-slate-900">
                                    {nextDue.due} ·{" "}
                                    {fmtRs(nextDue.installment)}
                                  </div>
                                  <div className="text-[11px] mt-0.5">
                                    {nextDue.paymentMode === "STANDING_ORDER" ? (
                                      <span className="font-semibold text-sky-700">
                                        Standing Order
                                        {nextDue.chequeNo
                                          ? ` · ${nextDue.chequeNo}`
                                          : ""}
                                      </span>
                                    ) : nextDue.chequeNo ? (
                                      <span className="font-mono font-semibold text-emerald-700">
                                        PDC Ready: {nextDue.chequeNo}
                                      </span>
                                    ) : nextDue.paymentMode === "CASH" ? (
                                      <span className="font-semibold text-slate-700">
                                        Cash
                                      </span>
                                    ) : (
                                      <span className="text-amber-700 font-medium">
                                        Set SO / PDC
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {maturityDate}
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-2">
                                <div className="w-16 h-2 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${
                                      isDone ? "bg-emerald-600" : "bg-[#1D4ED8]"
                                    }`}
                                    style={{ width: `${progressPct}%` }}
                                  />
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-slate-800 w-9 text-right">
                                  {progressPct}%
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                              </div>
                            </td>
                          </tr>
                        )
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}
      </section>

      {/* Bottom 2-Column Executive Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-5 py-3 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#0F2547]" />
              <h3 className="text-sm font-semibold text-[#0F2547]">
                Where We Owe (Exposure Breakdown)
              </h3>
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-md">
              <button
                type="button"
                onClick={() => setExposureMode("BANK")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                  exposureMode === "BANK"
                    ? "bg-[#0F2547] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                By Bank
              </button>
              <button
                type="button"
                onClick={() => setExposureMode("CATEGORY")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                  exposureMode === "CATEGORY"
                    ? "bg-[#0F2547] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                By Category
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4 flex-1">
            {exposureRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No remaining exposure across active facilities.
              </p>
            ) : (
              exposureRows.map((item) => {
                const sharePct = Math.round(
                  (item.remaining / totalActiveExposure) * 100
                );
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      if (item.firstFacilityId) {
                        onInspectFacility(
                          item.firstFacilityId,
                          item.firstCategory
                        );
                      }
                    }}
                    className="w-full text-left group space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 truncate">
                        <span className="font-semibold text-slate-900 group-hover:text-emerald-700">
                          {item.label}
                        </span>
                        <span className="text-slate-500 ml-1.5">
                          · {item.count} facilit{item.count === 1 ? "y" : "ies"}{" "}
                          · {item.avgRate}% avg
                        </span>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-[#0F2547] shrink-0">
                        {fmtRs(item.remaining)}{" "}
                        <span className="text-slate-400 font-normal">
                          ({sharePct}%)
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1E3A8A] group-hover:bg-emerald-600 transition-colors rounded-full"
                        style={{ width: `${Math.max(4, sharePct)}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-5 py-3 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#065F46]" />
              <h3 className="text-sm font-semibold text-[#0F2547]">
                Upcoming Payments (Next 60 Days)
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-500">
              Standing Order · PDC · Cash
            </span>
          </div>

          <div className="divide-y divide-slate-200 flex-1">
            {summary.upcomingItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No installments due within the next 60 days.
              </div>
            ) : (
              summary.upcomingItems.slice(0, 5).map((item) => (
                <button
                  key={`${item.facilityId}-${item.inst}`}
                  type="button"
                  onClick={() =>
                    onInspectFacility(item.facilityId, item.category)
                  }
                  className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F2F7FE] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {item.facilityName}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="font-mono text-slate-700">
                        {item.due}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Inst #{item.inst}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.daysDiff < 0
                          ? `${Math.abs(item.daysDiff)}d overdue`
                          : item.daysDiff === 0
                            ? "Due today"
                            : `In ${item.daysDiff}d`}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono tabular-nums font-bold text-[#0F2547]">
                      {fmtRs(item.amount)}
                    </div>
                    <div className="text-[11px] mt-0.5">
                      {item.paymentMode === "STANDING_ORDER" ? (
                        <span className="font-semibold text-sky-700">
                          Standing Order
                          {item.chequeNo ? ` · ${item.chequeNo}` : ""}
                        </span>
                      ) : item.chequeNo ? (
                        <span className="font-mono font-semibold text-emerald-700">
                          PDC {item.chequeNo}
                        </span>
                      ) : item.paymentMode === "CASH" ? (
                        <span className="font-semibold text-slate-700">
                          Cash
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">
                          Set SO / PDC
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
