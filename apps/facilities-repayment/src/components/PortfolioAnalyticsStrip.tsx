import React, { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Plus } from "lucide-react";
import { Category, Facility } from "../types/finance";
import { fmtRs, getUpcomingDueAlerts, r2 } from "../utils/finance";

interface PortfolioAnalyticsStripProps {
  categories: Category[];
  facilities: Facility[];
  onInspectFacility: (facilityId: string, categoryCode: string) => void;
  onGoToNewFacility: () => void;
}

const BAR_COLORS = [
  "bg-[#1D4ED8]",
  "bg-[#059669]",
  "bg-[#0D9488]",
  "bg-[#D97706]",
];

export const PortfolioAnalyticsStrip: React.FC<PortfolioAnalyticsStripProps> = ({
  categories,
  facilities,
  onInspectFacility,
  onGoToNewFacility,
}) => {
  const [chartTab, setChartTab] = useState<"BANK" | "CATEGORY">("BANK");

  const stats = useMemo(() => {
    const totalPrincipal = r2(
      facilities.reduce((s, f) => s + f.principal, 0)
    );
    const remainingCapital = r2(
      facilities.reduce((s, f) => s + f.remainingCapital, 0)
    );
    const remainingInterest = r2(
      facilities.reduce((s, f) => s + f.remainingInterest, 0)
    );
    const paidCapital = r2(Math.max(0, totalPrincipal - remainingCapital));
    const paidPct =
      totalPrincipal > 0
        ? Math.min(100, Math.round((paidCapital / totalPrincipal) * 100))
        : 0;

    return {
      totalPrincipal,
      paidCapital,
      remainingCapital,
      remainingInterest,
      paidPct,
    };
  }, [facilities]);

  const bankBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        label: string;
        principal: number;
        remaining: number;
        count: number;
        firstFacilityId: string;
        firstCategory: string;
      }
    >();

    facilities.forEach((f) => {
      const key = f.lender.trim() || "Unspecified";
      const rem = r2(f.remainingCapital + f.remainingInterest);
      const curr = map.get(key);
      if (curr) {
        curr.principal = r2(curr.principal + f.principal);
        curr.remaining = r2(curr.remaining + rem);
        curr.count += 1;
      } else {
        map.set(key, {
          label: key,
          principal: r2(f.principal),
          remaining: rem,
          count: 1,
          firstFacilityId: f.id,
          firstCategory: f.category,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.remaining - a.remaining);
  }, [facilities]);

  const categoryBreakdown = useMemo(() => {
    return categories
      .map((cat) => {
        const items = facilities.filter((f) => f.category === cat.code);
        const principal = r2(items.reduce((s, f) => s + f.principal, 0));
        const remaining = r2(
          items.reduce(
            (s, f) => s + f.remainingCapital + f.remainingInterest,
            0
          )
        );
        return {
          label: cat.name,
          code: cat.code,
          principal,
          remaining,
          count: items.length,
          firstFacilityId: items[0]?.id || "",
          firstCategory: cat.code,
        };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.remaining - a.remaining);
  }, [categories, facilities]);

  const activeBars = chartTab === "BANK" ? bankBreakdown : categoryBreakdown;
  const maxBarValue = useMemo(() => {
    const max = Math.max(
      ...activeBars.map((b) => Math.max(b.principal, b.remaining)),
      1
    );
    return max;
  }, [activeBars]);

  const dueAlerts = useMemo(
    () => getUpcomingDueAlerts(facilities).slice(0, 5),
    [facilities]
  );

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (stats.paidPct / 100) * circumference;

  return (
    <section
      aria-label="Portfolio analytics and upcoming dues"
      className="grid grid-cols-1 lg:grid-cols-12 gap-4"
    >
      {/* 1. Repayment Progress Ring */}
      <div className="lg:col-span-4 bg-[#F2F7FE] border border-blue-200/80 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between">
        <div className="px-5 py-3 bg-[#0F2547] text-white flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Capital Repayment Progress</h2>
          <span className="text-xs font-mono tabular-nums text-emerald-300 font-semibold">
            {stats.paidPct}% Settled
          </span>
        </div>

        <div className="p-5 flex items-center gap-5">
          <div className="relative w-24 h-24 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="11"
              />
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#059669"
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-base font-bold font-mono tabular-nums text-[#0F2547]">
                {stats.paidPct}%
              </span>
            </div>
          </div>

          <dl className="flex-1 min-w-0 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 shrink-0" />
                <span>Capital Paid</span>
              </dt>
              <dd className="font-mono tabular-nums font-semibold text-emerald-800 truncate">
                {fmtRs(stats.paidCapital)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#1E3A8A] shrink-0" />
                <span>Capital Left</span>
              </dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0F2547] truncate">
                {fmtRs(stats.remainingCapital)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-blue-200/70">
              <dt className="text-slate-600">Interest Left</dt>
              <dd className="font-mono tabular-nums font-semibold text-amber-700 truncate">
                {fmtRs(stats.remainingInterest)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* 2. Bank-Wise & Category Exposure Chart */}
      <div className="lg:col-span-4 bg-[#EFFAF5] border border-emerald-200/80 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between">
        <div className="px-5 py-2.5 bg-[#065F46] text-white flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Exposure Breakdown</h2>
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-white/15 rounded-md">
            <button
              type="button"
              onClick={() => setChartTab("BANK")}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                chartTab === "BANK"
                  ? "bg-white text-[#065F46]"
                  : "text-emerald-100 hover:text-white"
              }`}
            >
              By Bank
            </button>
            <button
              type="button"
              onClick={() => setChartTab("CATEGORY")}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                chartTab === "CATEGORY"
                  ? "bg-white text-[#065F46]"
                  : "text-emerald-100 hover:text-white"
              }`}
            >
              By Category
            </button>
          </div>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-center">
          {activeBars.length === 0 ? (
            <div className="py-4 text-center space-y-2">
              <p className="text-xs text-slate-600">No portfolio data to chart.</p>
              <button
                type="button"
                onClick={onGoToNewFacility}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Facility
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeBars.slice(0, 4).map((item, idx) => {
                const principalPct = Math.max(
                  4,
                  Math.round((item.principal / maxBarValue) * 100)
                );
                const remainingPct = Math.round(
                  (item.remaining / maxBarValue) * 100
                );
                const barColor = BAR_COLORS[idx % BAR_COLORS.length];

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
                    className="w-full text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md"
                  >
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="font-semibold text-slate-800 group-hover:text-[#065F46] truncate">
                        {item.label}{" "}
                        <span className="text-[11px] text-slate-500 font-mono">
                          ({item.count})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#0F2547] shrink-0">
                        {fmtRs(item.remaining)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-emerald-100/90 rounded-full overflow-hidden relative">
                      <div
                        className="h-full bg-slate-300/70 rounded-full"
                        style={{ width: `${principalPct}%` }}
                      />
                      <div
                        className={`h-full ${barColor} transition-all rounded-full absolute top-0 left-0`}
                        style={{ width: `${Math.min(100, remainingPct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Upcoming Due Installment Alerts */}
      <div className="lg:col-span-4 bg-[#FFFBEB] border border-amber-200/80 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between">
        <div className="px-5 py-3 bg-[#92400E] text-white flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Upcoming Due Alerts</h2>
          <span className="text-xs font-mono tabular-nums text-amber-200 font-medium">
            Next 45 days
          </span>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-center">
          {dueAlerts.length === 0 ? (
            <div className="py-3 flex items-center justify-between gap-3 text-xs text-emerald-700">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>No installments due within 45 days.</span>
              </div>
              <button
                type="button"
                onClick={onGoToNewFacility}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          ) : (
            <div className="divide-y divide-amber-200/60">
              {dueAlerts.slice(0, 3).map((alert) => {
                const urgencyLabel =
                  alert.urgency === "OVERDUE"
                    ? `${Math.abs(alert.daysDiff)}d Overdue`
                    : alert.urgency === "DUE_TODAY"
                      ? "Due Today"
                      : `In ${alert.daysDiff}d`;

                const urgencyTextClass =
                  alert.urgency === "OVERDUE"
                    ? "text-red-700"
                    : alert.urgency === "DUE_TODAY"
                      ? "text-amber-800"
                      : "text-emerald-700";

                return (
                  <button
                    key={`${alert.facilityId}-${alert.inst}`}
                    type="button"
                    onClick={() =>
                      onInspectFacility(alert.facilityId, alert.category)
                    }
                    className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:bg-amber-100/60 rounded-md px-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {alert.facilityName}
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono">{alert.dueDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>Inst #{alert.inst}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono tabular-nums font-semibold text-[#0F2547]">
                        {fmtRs(alert.amount)}
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${urgencyTextClass}`}
                      >
                        {alert.urgency === "OVERDUE" ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <CalendarClock className="w-3 h-3" />
                        )}
                        <span>{urgencyLabel}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
