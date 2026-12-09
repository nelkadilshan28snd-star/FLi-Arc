import React, { useMemo } from 'react';
import { Download } from 'lucide-react';
import { PRIORITIES, STATUS_OPTIONS } from '../data/defaultGpsData';
import { ActivityStatus, GpsActivity } from '../types/gps';
import { calcMemberCompliance, getAllMembers } from '../utils/compliance';
import { exportSingleMemberCSV } from '../utils/csv';
import { GradeIndicator, StatusIndicator } from './StatusAndGrade';

interface MemberWorkplanViewProps {
  activities: GpsActivity[];
  selectedMember: string;
  onSelectMember: (member: string) => void;
  managerNotes: Record<string, string>;
  onUpdateNote: (member: string, note: string) => void;
  onUpdateActivity: (ref: string, patch: Partial<GpsActivity>) => void;
}

export const MemberWorkplanView: React.FC<MemberWorkplanViewProps> = ({
  activities,
  selectedMember,
  onSelectMember,
  managerNotes,
  onUpdateNote,
  onUpdateActivity,
}) => {
  const members = useMemo(() => getAllMembers(activities), [activities]);
  const activeMember = members.includes(selectedMember)
    ? selectedMember
    : members[0] || '';

  const comp = useMemo(
    () => calcMemberCompliance(activities, activeMember),
    [activities, activeMember]
  );

  return (
    <div className="space-y-4">
      {/* Selector & Scorecard Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="member-workplan-select"
              className="text-xs font-semibold text-slate-600"
            >
              Team Member:
            </label>
            <select
              id="member-workplan-select"
              value={activeMember}
              onChange={(e) => onSelectMember(e.target.value)}
              className="px-3 py-1.5 text-sm font-bold border border-slate-300 rounded-md bg-white text-slate-900 min-w-[230px] focus:outline-none focus:border-[#1E3A8A]"
            >
              {members.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => exportSingleMemberCSV(activities, activeMember)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-md hover:bg-[#1E3A8A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export {activeMember} Workplan (CSV)
          </button>
        </div>

        {/* Scorecard Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5">
            <h2 className="text-lg font-bold text-slate-900">
              {comp.member} — Strategy Compliance Scorecard
            </h2>
            <div className="mt-1 text-xs text-slate-600 tabular-nums">
              {comp.total} Assigned Activities <span aria-hidden="true">·</span>{' '}
              {comp.daily} Daily <span aria-hidden="true">/</span> {comp.weekly}{' '}
              Weekly <span aria-hidden="true">/</span> {comp.monthly} Monthly{' '}
              <span aria-hidden="true">/</span> {comp.oneoff} One-off &amp; LRA
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-3 gap-3 text-center border-y lg:border-y-0 lg:border-x border-slate-200 py-3 lg:py-0 lg:px-4">
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Status Weight (50%)
              </div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                {comp.avgStatusPoints}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Q3–Q4 Avg (30%)
              </div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                {comp.avgProg}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Evidence (20%)
              </div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                {comp.evRate}%
              </div>
            </div>
          </div>

          <div className="lg:col-span-3 flex flex-col lg:items-end gap-1.5">
            <div className="text-xs text-slate-500 font-medium">
              Weighted Score:{' '}
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {comp.score}%
              </span>
            </div>
            <GradeIndicator grade={comp.grade} label={comp.label} />
          </div>
        </div>

        {/* Finance Manager Review Remarks */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <label
            htmlFor="member-manager-note"
            className="text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            Finance Manager Review Remarks:
          </label>
          <input
            id="member-manager-note"
            type="text"
            value={managerNotes[activeMember] || ''}
            onChange={(e) => onUpdateNote(activeMember, e.target.value)}
            placeholder={`Record performance or compliance review note for ${activeMember}...`}
            className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>
      </div>

      {/* Member Activities Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F2942] text-white">
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Ref
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[180px]">
                  Priority &amp; Strategy
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[230px]">
                  Day-to-Day Activity
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Freq / Due
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[160px]">
                  KPI Measure
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                  Required Report
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[165px]">
                  Evidence Submitted
                </th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                  Status
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Q3 %
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Q4 %
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {comp.rows.map((a) => (
                <tr
                  key={a.ref}
                  className="hover:bg-slate-50/80 transition-colors align-top"
                >
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {a.ref}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-[#1E3A8A]">
                      {PRIORITIES[a.p].fullTitle}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {a.strategy}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 leading-snug">
                    {a.activity}
                    {a.owner.includes('/') && (
                      <div className="text-[11px] text-slate-500 mt-1">
                        Shared owners: {a.owner}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-medium text-slate-800">{a.freq}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                      {a.due}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 leading-snug">
                    {a.kpi}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 leading-snug">
                    {a.evidence}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={a.verified}
                          onChange={(e) =>
                            onUpdateActivity(a.ref, {
                              verified: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                        />
                        <span
                          className={`font-semibold ${
                            a.verified ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {a.verified ? 'Yes' : 'No'}
                        </span>
                      </label>
                      <input
                        type="text"
                        aria-label={`Evidence reference for ${a.ref}`}
                        value={a.evidenceRef}
                        onChange={(e) =>
                          onUpdateActivity(a.ref, {
                            evidenceRef: e.target.value,
                          })
                        }
                        placeholder="Doc / Ref #"
                        className="w-full px-2 py-1 text-[11px] font-mono border border-slate-200 rounded bg-white text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="space-y-1">
                      <select
                        aria-label={`Status for ${a.ref}`}
                        value={a.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as ActivityStatus;
                          onUpdateActivity(a.ref, {
                            status: nextStatus,
                            ...(nextStatus === 'Completed'
                              ? { q3: 100, q4: 100 }
                              : {}),
                          });
                        }}
                        className="px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <div>
                        <StatusIndicator status={a.status} />
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={`Q3 Progress % for ${a.ref}`}
                      value={a.q3}
                      onChange={(e) => {
                        const val = Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        );
                        onUpdateActivity(a.ref, { q3: val });
                      }}
                      className="w-14 px-1.5 py-1 text-right font-mono tabular-nums text-xs border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={`Q4 Progress % for ${a.ref}`}
                      value={a.q4}
                      onChange={(e) => {
                        const val = Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        );
                        onUpdateActivity(a.ref, { q4: val });
                      }}
                      className="w-14 px-1.5 py-1 text-right font-mono tabular-nums text-xs border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
