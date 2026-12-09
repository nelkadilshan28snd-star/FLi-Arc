import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronDown, ChevronRight } from 'lucide-react';
import { ActivityStatus, GpsActivity, PriorityCode } from '../types/gps';
import {
  calcGoalProgress,
  calcMemberCompliance,
  calcPriorityStats,
  calcStatusBreakdown,
  getAllMembers,
} from '../utils/compliance';
import { GradeIndicator } from './StatusAndGrade';

interface DashboardViewProps {
  activities: GpsActivity[];
  managerNotes: Record<string, string>;
  onUpdateNote: (member: string, note: string) => void;
  onSelectMember: (member: string) => void;
  onFilterMasterByStatus: (status: ActivityStatus) => void;
  onFilterMasterByPriority: (priority: PriorityCode) => void;
}

const STATUS_BAR_COLORS: Record<ActivityStatus, string> = {
  Completed: 'bg-emerald-600',
  'On track': 'bg-sky-600',
  'At risk': 'bg-amber-500',
  Delayed: 'bg-rose-600',
  'Not started': 'bg-slate-400',
};

const STATUS_TEXT_COLORS: Record<ActivityStatus, string> = {
  Completed: 'text-emerald-700',
  'On track': 'text-sky-700',
  'At risk': 'text-amber-700',
  Delayed: 'text-rose-700',
  'Not started': 'text-slate-600',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  activities,
  managerNotes,
  onUpdateNote,
  onSelectMember,
  onFilterMasterByStatus,
  onFilterMasterByPriority,
}) => {
  const [expandedPriority, setExpandedPriority] = useState<PriorityCode | null>(
    null
  );
  const [sortBy, setSortBy] = useState<'score' | 'member'>('score');

  const goalStats = useMemo(() => calcGoalProgress(activities), [activities]);
  const priorityStats = useMemo(
    () => calcPriorityStats(activities),
    [activities]
  );
  const statusBreakdown = useMemo(
    () => calcStatusBreakdown(activities),
    [activities]
  );

  const leaderboard = useMemo(() => {
    const members = getAllMembers(activities);
    const list = members.map((m) => calcMemberCompliance(activities, m));
    if (sortBy === 'score') {
      return [...list].sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.member.localeCompare(b.member)
      );
    }
    return [...list].sort((a, b) => a.member.localeCompare(b.member));
  }, [activities, sortBy]);

  const completedCount =
    statusBreakdown.find((s) => s.status === 'Completed')?.count ?? 0;
  const attentionCount =
    (statusBreakdown.find((s) => s.status === 'At risk')?.count ?? 0) +
    (statusBreakdown.find((s) => s.status === 'Delayed')?.count ?? 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            Overall Goal Progress
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {goalStats.statusAvg}%
          </div>
          <div className="mt-1 text-xs text-slate-600 tabular-nums">
            Q3 Avg: {goalStats.avgQ3}% <span aria-hidden="true">·</span> Q4 Avg:{' '}
            {goalStats.avgQ4}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            Dept Strategy Compliance
          </div>
          <div className="mt-1 text-2xl font-bold text-[#0F2942] font-mono tabular-nums">
            {goalStats.avgDeptCompliance}%
          </div>
          <div className="mt-1 text-xs text-slate-600 tabular-nums">
            Weighted across {goalStats.totalMembers} team members
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            1414 GPS Execution Scope
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {goalStats.totalActivities} Activities
          </div>
          <div className="mt-1 text-xs text-slate-600 tabular-nums">
            4 Priorities <span aria-hidden="true">·</span> 13 Strategies{' '}
            <span aria-hidden="true">·</span> {goalStats.totalMemberLinks} Links
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            Evidence &amp; Completion
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {goalStats.evidenceRate}% Verified
          </div>
          <div className="mt-1 text-xs text-slate-600 tabular-nums">
            {completedCount} Completed <span aria-hidden="true">·</span>{' '}
            {attentionCount} At Risk / Delayed
          </div>
        </div>
      </div>

      {/* Priority Breakdown & Status / Rating Criteria */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Priority-wise progress */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Priority-Wise Execution &amp; Strategy Rollup
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click a priority row to inspect strategy progress or drill into the master register.
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              P1–P4
            </span>
          </div>

          <div className="mt-4 space-y-4 flex-1">
            {priorityStats.map((ps) => {
              const isOpen = expandedPriority === ps.meta.code;
              return (
                <div
                  key={ps.meta.code}
                  className="border-b border-slate-100 last:border-b-0 pb-3.5 last:pb-0"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPriority(isOpen ? null : ps.meta.code)
                      }
                      className="flex items-start gap-2 text-left group cursor-pointer"
                    >
                      <span className="mt-0.5 text-slate-400 group-hover:text-slate-700">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 group-hover:text-[#1E3A8A] transition-colors">
                          {ps.meta.fullTitle}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {ps.total} activities{' '}
                          <span aria-hidden="true">·</span> {ps.completedCount}{' '}
                          completed <span aria-hidden="true">·</span>{' '}
                          {ps.verifiedCount}/{ps.total} evidence verified{' '}
                          <span aria-hidden="true">·</span> Q3/Q4 Avg:{' '}
                          {ps.q3q4Avg}%
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFilterMasterByPriority(ps.meta.code)}
                        className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        View rows
                      </button>
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums w-11 text-right">
                        {ps.statusAvg}%
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 ml-6 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#1E3A8A] rounded-full transition-all duration-200"
                      style={{ width: `${ps.statusAvg}%` }}
                    />
                  </div>

                  {isOpen && (
                    <div className="mt-3 ml-6 space-y-2 pt-2 border-t border-slate-100">
                      {ps.strategyBreakdown.map((sb) => (
                        <div
                          key={sb.strategy}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="text-slate-700">
                            {sb.strategy}{' '}
                            <span className="text-slate-400 tabular-nums">
                              ({sb.count})
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-slate-800 tabular-nums shrink-0">
                            {sb.progress}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Status Breakdown & Rating Rubric */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                Activity Status Breakdown
              </h2>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {activities.length} Total
              </span>
            </div>

            {/* Segmented overview bar */}
            <div className="mt-4 h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
              {statusBreakdown.map((item) =>
                item.count > 0 ? (
                  <div
                    key={item.status}
                    className={`${STATUS_BAR_COLORS[item.status]} h-full`}
                    style={{ width: `${(item.count / (activities.length || 1)) * 100}%` }}
                    title={`${item.status}: ${item.count} (${item.pct}%)`}
                  />
                ) : null
              )}
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {statusBreakdown.map((item) => (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => onFilterMasterByStatus(item.status)}
                  className="w-full py-2 flex items-center justify-between text-xs hover:bg-slate-50 px-1.5 rounded transition-colors cursor-pointer"
                >
                  <span
                    className={`font-semibold ${STATUS_TEXT_COLORS[item.status]}`}
                  >
                    {item.status}
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    <strong className="text-slate-900">{item.count}</strong>{' '}
                    <span className="text-slate-400">({item.pct}%)</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Strategy Compliance Rating Criteria
            </h3>
            <dl className="mt-2 space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-slate-700">
                  1. Activity Status (50% weight)
                </dt>
                <dd className="text-right font-mono tabular-nums text-slate-600">
                  100 / 80 / 45 / 20 / 0
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-slate-700">
                  2. Avg Q3 &amp; Q4 Progress (30% weight)
                </dt>
                <dd className="text-right font-mono tabular-nums text-slate-600">
                  0–100% Mean
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-slate-700">
                  3. Evidence Verification (20% weight)
                </dt>
                <dd className="text-right font-mono tabular-nums text-slate-600">
                  Submitted Rate %
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <GradeIndicator grade="A+" label="90–100% Exemplary" />
              <GradeIndicator grade="A" label="75–89% Compliant" />
              <GradeIndicator grade="B" label="60–74% Monitor" />
              <GradeIndicator grade="C" label="<60% Action Req." />
            </div>
          </div>
        </section>
      </div>

      {/* Employee Strategy Compliance Leaderboard */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Employee Strategy Compliance Leaderboard ({leaderboard.length}{' '}
              Members)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any member name to inspect their full activity workplan, or record Finance Manager review remarks inline.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setSortBy((prev) => (prev === 'score' ? 'member' : 'score'))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
            Sort by: {sortBy === 'score' ? 'Compliance Score' : 'Name (A–Z)'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F2942] text-white">
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Rank
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Employee
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Assigned
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Cadence (D / W / M / O)
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Completed
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Avg Q3–Q4
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Evidence
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Score
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Strategy Rating
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Manager Review Remarks
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {leaderboard.map((row, idx) => (
                <tr
                  key={row.member}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => onSelectMember(row.member)}
                      className="text-[#1E3A8A] hover:underline text-left cursor-pointer"
                    >
                      {row.member}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                    {row.total}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.daily}D / {row.weekly}W / {row.monthly}M / {row.oneoff}O
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.completed}/{row.total}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.avgProg}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.evRate}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                    {row.score}%
                  </td>
                  <td className="py-2.5 px-3">
                    <GradeIndicator grade={row.grade} label={row.label} />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      aria-label={`Manager review remarks for ${row.member}`}
                      value={managerNotes[row.member] || ''}
                      onChange={(e) => onUpdateNote(row.member, e.target.value)}
                      placeholder="Add review remark..."
                      className="w-52 px-2.5 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
