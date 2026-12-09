import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, X } from 'lucide-react';
import {
  FREQUENCY_OPTIONS,
  PRIORITIES,
  STATUS_OPTIONS,
} from '../data/defaultGpsData';
import {
  ActivityStatus,
  FrequencyType,
  GpsActivity,
  PriorityCode,
} from '../types/gps';
import { getAllMembers, splitOwners } from '../utils/compliance';
import { StatusIndicator } from './StatusAndGrade';

export interface MasterFilters {
  priority: PriorityCode | 'ALL';
  member: string;
  freq: FrequencyType | 'ALL';
  status: ActivityStatus | 'ALL';
  search: string;
}

interface MasterTableViewProps {
  activities: GpsActivity[];
  filters: MasterFilters;
  onFiltersChange: (next: MasterFilters) => void;
  onUpdateActivity: (
    ref: string,
    patch: Partial<GpsActivity>
  ) => void;
  onAddActivity: (activity: GpsActivity) => void;
  onResetDefault: () => void;
}

export const MasterTableView: React.FC<MasterTableViewProps> = ({
  activities,
  filters,
  onFiltersChange,
  onUpdateActivity,
  onAddActivity,
  onResetDefault,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [newAct, setNewAct] = useState<{
    ref: string;
    p: PriorityCode;
    strategy: string;
    activity: string;
    owner: string;
    freq: FrequencyType;
    due: string;
    kpi: string;
    evidence: string;
  }>({
    ref: '',
    p: 'P1',
    strategy: PRIORITIES.P1.strategies[0],
    activity: '',
    owner: 'Kanishka',
    freq: 'Monthly',
    due: '2027-03-31',
    kpi: '',
    evidence: '',
  });
  const [formError, setFormError] = useState('');

  const members = useMemo(() => getAllMembers(activities), [activities]);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return activities.filter((a) => {
      if (filters.priority !== 'ALL' && a.p !== filters.priority) return false;
      if (
        filters.member !== 'ALL' &&
        !splitOwners(a.owner).includes(filters.member)
      ) {
        return false;
      }
      if (filters.freq !== 'ALL' && a.freq !== filters.freq) return false;
      if (filters.status !== 'ALL' && a.status !== filters.status) return false;
      if (q) {
        const haystack = [
          a.ref,
          a.strategy,
          a.activity,
          a.owner,
          a.kpi,
          a.evidence,
          a.evidenceRef,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activities, filters]);

  const hasActiveFilters =
    filters.priority !== 'ALL' ||
    filters.member !== 'ALL' ||
    filters.freq !== 'ALL' ||
    filters.status !== 'ALL' ||
    filters.search.trim() !== '';

  const clearFilters = () => {
    onFiltersChange({
      priority: 'ALL',
      member: 'ALL',
      freq: 'ALL',
      status: 'ALL',
      search: '',
    });
  };

  const handleCreateActivity = (e: React.FormEvent) => {
    e.preventDefault();
    const refTrim = newAct.ref.trim();
    if (!refTrim || !newAct.activity.trim() || !newAct.owner.trim()) {
      setFormError('Ref No, Activity Description, and Person Responsible are required.');
      return;
    }
    if (activities.some((a) => a.ref.toLowerCase() === refTrim.toLowerCase())) {
      setFormError(`Ref No "${refTrim}" already exists in the register.`);
      return;
    }

    onAddActivity({
      ref: refTrim,
      p: newAct.p,
      strategy: newAct.strategy,
      activity: newAct.activity.trim(),
      owner: newAct.owner.trim(),
      freq: newAct.freq,
      due: newAct.due || '2027-03-31',
      kpi: newAct.kpi.trim() || 'Target met on schedule',
      evidence: newAct.evidence.trim() || 'Supporting report',
      verified: false,
      evidenceRef: '',
      status: 'Not started',
      q3: 0,
      q4: 0,
    });

    setFormError('');
    setShowAddForm(false);
    setNewAct({
      ref: '',
      p: 'P1',
      strategy: PRIORITIES.P1.strategies[0],
      activity: '',
      owner: 'Kanishka',
      freq: 'Monthly',
      due: '2027-03-31',
      kpi: '',
      evidence: '',
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Finance 1414 GPS Master Register
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Showing {filtered.length} of {activities.length} activities{' '}
              <span aria-hidden="true">·</span> Inline edits save automatically
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-md hover:bg-[#172e6e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Activity
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                Reset Default Plan
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-50 border border-rose-200 rounded-md text-xs">
                <span className="text-rose-800 font-medium">
                  Restore defaults?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetDefault();
                    setConfirmReset(false);
                  }}
                  className="px-2 py-0.5 bg-rose-700 text-white font-semibold rounded hover:bg-rose-800 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-0.5 text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Add Activity Form */}
        {showAddForm && (
          <form
            onSubmit={handleCreateActivity}
            className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                New 1414 GPS Activity
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close add activity form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && (
              <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Ref No
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1.3.6"
                  value={newAct.ref}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, ref: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Priority
                </label>
                <select
                  value={newAct.p}
                  onChange={(e) => {
                    const p = e.target.value as PriorityCode;
                    setNewAct((s) => ({
                      ...s,
                      p,
                      strategy: PRIORITIES[p].strategies[0],
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  {(Object.keys(PRIORITIES) as PriorityCode[]).map((pk) => (
                    <option key={pk} value={pk}>
                      {pk} - {PRIORITIES[pk].shortTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Strategy
                </label>
                <select
                  value={newAct.strategy}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, strategy: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  {PRIORITIES[newAct.p].strategies.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Activity Description
                </label>
                <input
                  type="text"
                  placeholder="Describe the operational activity..."
                  value={newAct.activity}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, activity: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Person Responsible (use / for multiple)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Kanishka/Dilshan"
                  value={newAct.owner}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, owner: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Frequency
                  </label>
                  <select
                    value={newAct.freq}
                    onChange={(e) =>
                      setNewAct((s) => ({
                        ...s,
                        freq: e.target.value as FrequencyType,
                      }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {FREQUENCY_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={newAct.due}
                    onChange={(e) =>
                      setNewAct((s) => ({ ...s, due: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Measure / Target (KPI)
                </label>
                <input
                  type="text"
                  placeholder="Measurable KPI target..."
                  value={newAct.kpi}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, kpi: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Report / Evidence Required
                </label>
                <input
                  type="text"
                  placeholder="Required report or audit evidence..."
                  value={newAct.evidence}
                  onChange={(e) =>
                    setNewAct((s) => ({ ...s, evidence: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded hover:bg-[#172e6e] cursor-pointer"
              >
                Save Activity
              </button>
            </div>
          </form>
        )}

        {/* Filter Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by Priority"
            value={filters.priority}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                priority: e.target.value as PriorityCode | 'ALL',
              })
            }
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
          >
            <option value="ALL">All Priorities (P1–P4)</option>
            <option value="P1">P1 - Cash Flow &amp; Liquidity</option>
            <option value="P2">P2 - Cost of Funds &amp; Funding</option>
            <option value="P3">P3 - Profitability &amp; Cost Control</option>
            <option value="P4">P4 - Financial Position &amp; Rating</option>
          </select>

          <select
            aria-label="Filter by Team Member"
            value={filters.member}
            onChange={(e) =>
              onFiltersChange({ ...filters, member: e.target.value })
            }
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
          >
            <option value="ALL">All Employees ({members.length})</option>
            {members.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Frequency"
            value={filters.freq}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                freq: e.target.value as FrequencyType | 'ALL',
              })
            }
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
          >
            <option value="ALL">All Frequencies</option>
            {FREQUENCY_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={filters.status}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                status: e.target.value as ActivityStatus | 'ALL',
              })
            }
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
          >
            <option value="ALL">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search activities, KPIs, or evidence"
              value={filters.search}
              onChange={(e) =>
                onFiltersChange({ ...filters, search: e.target.value })
              }
              placeholder="Search ref, activity, KPI, evidence..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer whitespace-nowrap"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Master Data Grid */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="text-sm font-semibold text-slate-800">
              No matching 1414 GPS activities found
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your Priority, Member, Frequency, Status, or search filters to view activities.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-md hover:bg-[#172e6e] cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[660px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#0F2942] text-white">
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    Ref
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[200px]">
                    Priority &amp; Strategy
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[230px]">
                    Activity Description
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                    Person Responsible
                  </th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    Freq / Due
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[170px]">
                    Measure / Target (KPI)
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[150px]">
                    Required Report
                  </th>
                  <th className="py-2.5 px-3 font-semibold min-w-[170px]">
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
                {filtered.map((a) => (
                  <tr
                    key={a.ref}
                    className="hover:bg-slate-50/80 transition-colors align-top"
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {a.ref}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#1E3A8A]">{a.p}</div>
                      <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                        {a.strategy}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 leading-snug">
                      {a.activity}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {a.owner}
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
        )}
      </div>
    </div>
  );
};
