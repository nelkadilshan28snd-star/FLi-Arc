import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js';
import type { BranchMetric } from '../types/report';
import type { AggregatedMetrics } from '../utils/formatters';
import { formatAmount, formatCompactAmount, formatPercent } from '../utils/formatters';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  ArcElement,
  Tooltip,
  Legend
);

interface ChartsSectionProps {
  branches: BranchMetric[];
  totals: AggregatedMetrics;
  selectedBranch: string;
}

export function ChartsSection({ branches, totals, selectedBranch }: ChartsSectionProps) {
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const doughnutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barChartRef = useRef<Chart | null>(null);
  const doughnutChartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = barCanvasRef.current;
    if (!canvas) return;

    if (barChartRef.current) {
      barChartRef.current.destroy();
      barChartRef.current = null;
    }

    const isSingleBranch = selectedBranch !== 'ALL' && branches.length === 1;

    if (isSingleBranch) {
      const b = branches[0];
      barChartRef.current = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: ['Due Amount', 'Collected (No OP)', 'Underpaid Bal', 'Not Paid Amt'],
          datasets: [
            {
              label: b.branch,
              data: [b.dueAmt, b.paidAmt, b.underpaidBal, b.notPaidAmt],
              backgroundColor: ['#334155', '#059669', '#d97706', '#dc2626'],
              borderRadius: 6,
              barPercentage: 0.55,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#0f172a',
              padding: 10,
              cornerRadius: 8,
              callbacks: {
                label: (ctx) => ` ${formatAmount(Number(ctx.raw ?? 0))}`,
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: '#475569', font: { size: 12, family: 'DM Sans, sans-serif' } },
            },
            y: {
              beginAtZero: true,
              grid: { color: '#f1f5f9' },
              ticks: {
                color: '#64748b',
                font: { size: 11, family: 'JetBrains Mono, monospace' },
                callback: (val) => formatCompactAmount(Number(val)),
              },
            },
          },
        },
      });
    } else {
      const top12 = [...branches].sort((a, b) => b.dueAmt - a.dueAmt).slice(0, 12);
      const labels = top12.map((b) =>
        b.branch.length > 14 ? `${b.branch.slice(0, 13)}…` : b.branch
      );

      barChartRef.current = new Chart(canvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Due Amount',
              data: top12.map((b) => b.dueAmt),
              backgroundColor: '#cbd5e1',
              borderRadius: 4,
              barPercentage: 0.78,
              categoryPercentage: 0.72,
            },
            {
              label: 'Collected (Paid)',
              data: top12.map((b) => b.paidAmt),
              backgroundColor: '#059669',
              borderRadius: 4,
              barPercentage: 0.78,
              categoryPercentage: 0.72,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false,
          },
          plugins: {
            legend: {
              position: 'top',
              align: 'end',
              labels: {
                boxWidth: 10,
                boxHeight: 10,
                usePointStyle: true,
                pointStyle: 'rectRounded',
                color: '#475569',
                font: { size: 12, family: 'DM Sans, sans-serif' },
              },
            },
            tooltip: {
              backgroundColor: '#0f172a',
              padding: 10,
              cornerRadius: 8,
              callbacks: {
                title: (items) => {
                  const idx = items[0]?.dataIndex ?? 0;
                  return top12[idx]?.branch ?? '';
                },
                label: (ctx) => ` ${ctx.dataset.label}: ${formatAmount(Number(ctx.raw ?? 0))}`,
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex ?? 0;
                  const b = top12[idx];
                  if (!b) return '';
                  return `Col. Ratio (No OP): ${formatPercent(b.colRatioNoOP)}`;
                },
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: {
                color: '#475569',
                font: { size: 11, family: 'DM Sans, sans-serif' },
                maxRotation: 30,
              },
            },
            y: {
              beginAtZero: true,
              grid: { color: '#f1f5f9' },
              ticks: {
                color: '#64748b',
                font: { size: 11, family: 'JetBrains Mono, monospace' },
                callback: (val) => formatCompactAmount(Number(val)),
              },
            },
          },
        },
      });
    }

    return () => {
      if (barChartRef.current) {
        barChartRef.current.destroy();
        barChartRef.current = null;
      }
    };
  }, [branches, selectedBranch]);

  useEffect(() => {
    const canvas = doughnutCanvasRef.current;
    if (!canvas) return;

    if (doughnutChartRef.current) {
      doughnutChartRef.current.destroy();
      doughnutChartRef.current = null;
    }

    const collected = Math.max(0, totals.paidAmt);
    const underpaid = Math.max(0, totals.underpaidBal);
    const notPaid = Math.max(0, totals.notPaidAmt);
    const hasAny = collected + underpaid + notPaid > 0;

    doughnutChartRef.current = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: hasAny ? ['Collected', 'Underpaid Bal', 'Not Paid (Arrears)'] : ['No Data'],
        datasets: [
          {
            data: hasAny ? [collected, underpaid, notPaid] : [1],
            backgroundColor: hasAny ? ['#059669', '#d97706', '#dc2626'] : ['#e2e8f0'],
            borderWidth: 2,
            borderColor: '#ffffff',
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              padding: 12,
              usePointStyle: true,
              pointStyle: 'circle',
              color: '#475569',
              font: { size: 11, family: 'DM Sans, sans-serif' },
            },
          },
          tooltip: {
            enabled: hasAny,
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw ?? 0);
                const sum = collected + underpaid + notPaid;
                const pct = sum > 0 ? (val / sum) * 100 : 0;
                return ` ${ctx.label}: ${formatAmount(val)} (${pct.toFixed(1)}%)`;
              },
            },
          },
        },
      },
    });

    return () => {
      if (doughnutChartRef.current) {
        doughnutChartRef.current.destroy();
        doughnutChartRef.current = null;
      }
    };
  }, [totals]);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Main Bar Chart */}
      <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 flex flex-col">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h3 className="font-semibold text-slate-900 text-base">
            {selectedBranch === 'ALL'
              ? 'Top 12 Branches: Due vs. Collected Amount'
              : `Branch Breakdown: ${selectedBranch}`}
          </h3>
          <span className="text-xs text-slate-500">
            {selectedBranch === 'ALL'
              ? 'Sorted by Due Volume'
              : 'Due, Collected, Underpaid & Arrears'}
          </span>
        </div>
        <div className="h-72 w-full relative">
          <canvas ref={barCanvasRef} />
        </div>
      </div>

      {/* Portfolio Breakdown Doughnut & Leaderboards */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900 text-base mb-3">Due Portfolio Breakdown</h3>
          <div className="h-52 w-full relative flex items-center justify-center">
            <canvas ref={doughnutCanvasRef} />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-3">
          <div className="bg-emerald-50/70 p-3 rounded-lg border border-emerald-100">
            <span className="text-xs font-semibold text-emerald-800 block mb-1">
              Top Performer
            </span>
            {totals.topBranch ? (
              <div>
                <div className="text-sm font-semibold text-slate-900 truncate" title={totals.topBranch.branch}>
                  {totals.topBranch.branch}
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-700 font-medium mt-0.5">
                  {formatPercent(totals.topBranch.colRatioNoOP)} collected
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-400">-</div>
            )}
          </div>

          <div className="bg-rose-50/70 p-3 rounded-lg border border-rose-100">
            <span className="text-xs font-semibold text-rose-800 block mb-1">
              Needs Attention
            </span>
            {totals.bottomBranch ? (
              <div>
                <div className="text-sm font-semibold text-slate-900 truncate" title={totals.bottomBranch.branch}>
                  {totals.bottomBranch.branch}
                </div>
                <div className="text-xs font-mono tabular-nums text-rose-700 font-medium mt-0.5">
                  {formatPercent(totals.bottomBranch.colRatioNoOP)} collected
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-400">-</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
