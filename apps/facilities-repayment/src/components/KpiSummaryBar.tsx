import React from "react";
import { Banknote, CheckCircle2, Landmark, Wallet } from "lucide-react";
import { Facility } from "../types/finance";
import { fmtRs, r2 } from "../utils/finance";

interface KpiSummaryBarProps {
  facilities: Facility[];
}

export const KpiSummaryBar: React.FC<KpiSummaryBarProps> = ({ facilities }) => {
  const totalPrincipal = r2(
    facilities.reduce((sum, f) => sum + f.principal, 0)
  );
  const remainingCapital = r2(
    facilities.reduce((sum, f) => sum + f.remainingCapital, 0)
  );
  const remainingInterest = r2(
    facilities.reduce((sum, f) => sum + f.remainingInterest, 0)
  );
  const remainingTotal = r2(remainingCapital + remainingInterest);
  const paidToDate = r2(
    facilities.reduce(
      (sum, f) =>
        sum + f.payments.reduce((pSum, p) => pSum + p.amount, 0),
      0
    )
  );
  const completedCount = facilities.filter(
    (f) => r2(f.remainingCapital + f.remainingInterest) <= 0
  ).length;
  const remainingCount = facilities.length - completedCount;

  const cards = [
    {
      label: "Total Facilities Value",
      value: fmtRs(totalPrincipal),
      sub: `${facilities.length} active & closed agreements`,
      icon: <Landmark className="w-4 h-4 text-sky-200" />,
      cardBg: "bg-gradient-to-br from-[#0B1F3A] via-[#132F57] to-[#1E3A8A]",
      subColor: "text-sky-200",
    },
    {
      label: "Paid to Date",
      value: fmtRs(paidToDate),
      sub: "Standing Order · PDC · Cash · Cheques",
      icon: <Banknote className="w-4 h-4 text-emerald-200" />,
      cardBg: "bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#059669]",
      subColor: "text-emerald-100",
    },
    {
      label: "Remaining Balance",
      value: fmtRs(remainingTotal),
      sub: `Cap ${fmtRs(remainingCapital)} · Int ${fmtRs(remainingInterest)}`,
      icon: <Wallet className="w-4 h-4 text-amber-200" />,
      cardBg: "bg-gradient-to-br from-[#78350F] via-[#92400E] to-[#D97706]",
      subColor: "text-amber-100",
    },
    {
      label: "Portfolio Status",
      value: `${remainingCount} Remaining`,
      sub: `${completedCount} Completed in full`,
      icon: <CheckCircle2 className="w-4 h-4 text-teal-200" />,
      cardBg: "bg-gradient-to-br from-[#134E4A] via-[#115E59] to-[#0D9488]",
      subColor: "text-teal-100",
    },
  ];

  return (
    <section
      aria-label="Portfolio summary metrics"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {cards.map((item) => (
        <div
          key={item.label}
          className={`${item.cardBg} text-white rounded-xl px-5 py-4 flex flex-col justify-between shadow-sm`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/85">
              {item.label}
            </span>
            {item.icon}
          </div>
          <div className="mt-2 text-xl font-bold font-mono tabular-nums tracking-tight truncate text-white">
            {item.value}
          </div>
          <div className={`mt-1 text-xs truncate tabular-nums ${item.subColor}`}>
            {item.sub}
          </div>
        </div>
      ))}
    </section>
  );
};
