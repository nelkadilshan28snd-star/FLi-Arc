import React, { useMemo, useState } from 'react';
import { Activity, FileSpreadsheet, Users, BarChart3 } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { MasterFilters, MasterTableView } from './components/MasterTableView';
import { MemberWorkplanView } from './components/MemberWorkplanView';
import { ReportsCenterView } from './components/ReportsCenterView';
import { DEFAULT_ACTIVITIES, DEPARTMENT_GOAL } from './data/defaultGpsData';
import { ActivityStatus, GpsActivity, PriorityCode, TabKey } from './types/gps';
import { getAllMembers } from './utils/compliance';

const TABS: { key: TabKey; label: string; icon: typeof Activity }[] = [
  { key: 'dashboard', label: 'Executive Dashboard', icon: BarChart3 },
  { key: 'master', label: 'Finance 1414 GPS', icon: FileSpreadsheet },
  { key: 'member', label: 'Member Workplan', icon: Users },
  { key: 'reports', label: 'Reports & Import', icon: Activity },
];

interface FinanceGpsModuleProps {
  activities: GpsActivity[];
  onActivitiesChange: (activities: GpsActivity[]) => void;
  managerNotes: Record<string, string>;
  onManagerNotesChange: (notes: Record<string, string>) => void;
}

export default function FinanceGpsModule({
  activities,
  onActivitiesChange,
  managerNotes,
  onManagerNotesChange,
}: FinanceGpsModuleProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [selectedMember, setSelectedMember] = useState(
    () => getAllMembers(activities)[0] || 'Kanishka'
  );
  const [masterFilters, setMasterFilters] = useState<MasterFilters>({
    priority: 'ALL',
    member: 'ALL',
    freq: 'ALL',
    status: 'ALL',
    search: '',
  });

  const members = useMemo(() => getAllMembers(activities), [activities]);

  const handleUpdateActivity = (ref: string, patch: Partial<GpsActivity>) => {
    onActivitiesChange(
      activities.map((item) => (item.ref === ref ? { ...item, ...patch } : item))
    );
  };

  const handleAddActivity = (activity: GpsActivity) => {
    onActivitiesChange([...activities, activity]);
  };

  const handleResetDefault = () => {
    onActivitiesChange(DEFAULT_ACTIVITIES.map((activity) => ({ ...activity })));
    onManagerNotesChange({});
  };

  const handleJumpToMember = (member: string) => {
    setSelectedMember(member);
    setActiveTab('member');
  };

  const handleFilterMasterByStatus = (status: ActivityStatus) => {
    setMasterFilters({
      priority: 'ALL',
      member: 'ALL',
      freq: 'ALL',
      status,
      search: '',
    });
    setActiveTab('master');
  };

  const handleFilterMasterByPriority = (priority: PriorityCode) => {
    setMasterFilters({
      priority,
      member: 'ALL',
      freq: 'ALL',
      status: 'ALL',
      search: '',
    });
    setActiveTab('master');
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Finance Department 1414 GPS goal"
        className="rounded-3xl border border-[#17375D] bg-[#0F2942] px-5 py-4 text-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-100">
          <span className="font-black text-white">
            Finance Department 1414 GPS &amp; Strategy Compliance System
          </span>
          <span className="tabular-nums">
            {DEPARTMENT_GOAL.period} · Target: {DEPARTMENT_GOAL.targetDate} · Owner:{' '}
            {DEPARTMENT_GOAL.owner}
          </span>
        </div>
        <p className="mt-2 max-w-5xl text-sm leading-relaxed text-blue-50">
          <strong className="text-amber-300">Goal:</strong> {DEPARTMENT_GOAL.title}
        </p>
      </section>

      <nav
        aria-label="Finance GPS sections"
        className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-[#0F1B33]"
      >
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            aria-current={activeTab === key ? 'page' : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-black transition ${
              activeTab === key
                ? 'bg-[#0D2B5B] text-amber-300'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'dashboard' && (
        <DashboardView
          activities={activities}
          managerNotes={managerNotes}
          onUpdateNote={(member, note) =>
            onManagerNotesChange({ ...managerNotes, [member]: note })
          }
          onSelectMember={handleJumpToMember}
          onFilterMasterByStatus={handleFilterMasterByStatus}
          onFilterMasterByPriority={handleFilterMasterByPriority}
        />
      )}

      {activeTab === 'master' && (
        <MasterTableView
          activities={activities}
          filters={masterFilters}
          onFiltersChange={setMasterFilters}
          onUpdateActivity={handleUpdateActivity}
          onAddActivity={handleAddActivity}
          onResetDefault={handleResetDefault}
        />
      )}

      {activeTab === 'member' && (
        <MemberWorkplanView
          activities={activities}
          selectedMember={members.includes(selectedMember) ? selectedMember : members[0] || ''}
          onSelectMember={setSelectedMember}
          managerNotes={managerNotes}
          onUpdateNote={(member, note) =>
            onManagerNotesChange({ ...managerNotes, [member]: note })
          }
          onUpdateActivity={handleUpdateActivity}
        />
      )}

      {activeTab === 'reports' && (
        <ReportsCenterView
          activities={activities}
          managerNotes={managerNotes}
          onImportActivities={onActivitiesChange}
        />
      )}
    </div>
  );
}
