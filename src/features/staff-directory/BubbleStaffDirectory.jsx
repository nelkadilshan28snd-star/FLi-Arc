import React, { useMemo, useState } from 'react';
import BubbleCanvas from './BubbleCanvas.jsx';
import BubbleNode from './BubbleNode.jsx';
import QuickProfileCard from './QuickProfileCard.jsx';
import TeamOverviewPanel from './TeamOverviewPanel.jsx';
import {
  canManageStaffActions,
  getBranch,
  getBubbleRadius,
  getDepartment,
  getDirectConversationId,
  getDirectUnreadCount,
  getPresenceLabel,
  getStaffGroupKey,
  getStaffPresence,
  matchesStaffSearch,
  PRESENCE_COLORS
} from './staffDirectoryModel.js';
import { getEmployeeAvatarUrl } from '../profile/employeeAvatar.js';
import './staffDirectory.css';

const GROUP_OPTIONS = [
  { value: 'department', label: 'Department' },
  { value: 'branch', label: 'Branch' },
  { value: 'role', label: 'Role' }
];

const SIZE_OPTIONS = [
  { value: 'designation', label: 'Designation hierarchy' },
  { value: 'seniority', label: 'Seniority' },
  { value: 'kpi', label: 'KPI completion' },
  { value: 'activity', label: 'Activity' }
];

export default function BubbleStaffDirectory({
  currentUser,
  users,
  tasks = [],
  chatMessages = [],
  readChannels = [],
  calendarEvents = [],
  birthdays = [],
  darkMode,
  compact = false,
  allowGroupActions = true,
  widgetOrder,
  onNavigate,
  onOpenDirectChat,
  onStartGroupChat,
  onAssignTask
}) {
  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState('department');
  const [sizeBy, setSizeBy] = useState('designation');
  const [viewMode, setViewMode] = useState('bubbles');
  const [selectedIds, setSelectedIds] = useState([]);
  const [profileSelection, setProfileSelection] = useState(null);
  const [sizeReferenceDate] = useState(() => new Date());
  const canManage = canManageStaffActions(currentUser);

  const staff = useMemo(() => users.map(user => {
    const presence = getStaffPresence(user, currentUser);
    const channelId = getDirectConversationId(currentUser.id, user.id);
    return {
      ...user,
      photoUrl: getEmployeeAvatarUrl(user),
      presence,
      department: getDepartment(user),
      branch: getBranch(user),
      groupKey: getStaffGroupKey(user, groupBy),
      radius: getBubbleRadius(user, sizeBy, tasks, sizeReferenceDate) * (compact ? 0.7 : 1),
      unreadCount: user.id === currentUser.id
        ? 0
        : getDirectUnreadCount(chatMessages, channelId, currentUser.id, readChannels),
      isMatch: matchesStaffSearch(user, query),
      isSelf: user.id === currentUser.id,
      lastSeenLabel: user.id === currentUser.id
        ? 'Active now'
        : user.lastSeen
          ? new Date(user.lastSeen).toLocaleString()
          : 'Not available'
    };
  }), [users, currentUser, groupBy, sizeBy, tasks, chatMessages, readChannels, query, sizeReferenceDate, compact]);

  const groupedStaff = useMemo(() => staff.reduce((groups, employee) => {
    groups.set(employee.groupKey, (groups.get(employee.groupKey) || 0) + 1);
    return groups;
  }, new Map()), [staff]);

  const selectedEmployee = staff.find(employee => employee.id === profileSelection?.id);
  const groupTargets = selectedIds.filter(id => {
    const employee = users.find(user => user.id === id);
    return employee && canManageStaffActions(currentUser, employee, users);
  });
  const canAssignSelectedEmployee = selectedEmployee &&
    canManageStaffActions(currentUser, selectedEmployee, users);
  const cardWidth = 360;
  const profileStyle = viewMode === 'bubbles' && profileSelection?.point
    ? (() => {
        const point = profileSelection.point;
        const desiredLeft = point.x > point.width / 2 ? point.x - cardWidth - 12 : point.x + 12;
        const desiredTop = point.y > point.height / 2 ? point.y - 340 : point.y + 12;
        return {
          left: Math.max(8, Math.min(Math.max(8, point.width - cardWidth - 8), desiredLeft)),
          top: Math.max(8, Math.min(Math.max(8, point.height - 360), desiredTop))
        };
      })()
    : { position: 'relative', left: 'auto', top: 'auto', marginTop: '0.75rem' };

  const selectEmployee = (employee, point, keyboard = false) => {
    if (!employee) return;
    setSelectedIds([employee.id]);
    setProfileSelection(keyboard ? null : { id: employee.id, point });
  };

  const toggleSelection = id => {
    setProfileSelection(null);
    setSelectedIds(previous => previous.includes(id)
      ? previous.filter(selectedId => selectedId !== id)
      : [...previous, id]);
  };

  const openChat = employee => {
    if (!employee || employee.id === currentUser.id) return;
    setProfileSelection(null);
    onOpenDirectChat(employee.id);
  };

  return (
    <section
      className="space-y-5"
      style={widgetOrder === undefined ? undefined : { order: widgetOrder }}
      aria-labelledby="staff-directory-title"
    >
      <header className={`rounded-3xl border border-slate-200 bg-white ${compact ? 'p-4' : 'p-5'} shadow-sm dark:border-slate-800 dark:bg-[#0F1B33]`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {compact ? (
              <h2 id="staff-directory-title" className="text-lg font-black text-[#0D2B5B] dark:text-amber-300">
                Bubble Staff Directory
              </h2>
            ) : (
              <h1 id="staff-directory-title" className="text-xl font-black text-[#0D2B5B] dark:text-amber-300">
                Bubble Staff Directory
              </h1>
            )}
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {compact
                ? 'Select a colleague to view their profile or open a direct chat.'
                : 'Select a colleague to view their profile, or double-click a bubble to open the existing direct chat.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {compact && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('staff-directory')}
                className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[10px] font-black text-[#0D2B5B] hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Open full directory
              </button>
            )}
          {allowGroupActions && canManage && groupTargets.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                onStartGroupChat(groupTargets);
                setSelectedIds([]);
                setProfileSelection(null);
              }}
              className="min-h-10 rounded-xl bg-[#0D2B5B] px-4 py-2 text-xs font-black text-amber-300 hover:bg-[#153E82]"
            >
              Start Group Chat ({groupTargets.length})
            </button>
          )}
          </div>
        </div>

        {!compact && (
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <label className="relative sm:col-span-2 xl:col-span-1">
              <span className="sr-only">Search staff</span>
              <input
                type="search"
                value={query}
                onChange={event => setQuery(event.target.value)}
                list="bubble-staff-name-suggestions"
                placeholder="Search name, employee no. or department"
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
              />
              <datalist id="bubble-staff-name-suggestions">
                {users.map(user => (
                  <option key={user.id} value={user.name}>
                    {user.empCode || user.employeeNo || ''} - {user.roleTitle || ''}
                  </option>
                ))}
              </datalist>
            </label>
              <label className="flex items-center gap-2 text-xs font-bold">
                <span className="shrink-0">Group by</span>
                <select value={groupBy} onChange={event => setGroupBy(event.target.value)} className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900">
                  {GROUP_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold">
                <span className="shrink-0">Bubble size</span>
                <select aria-label="Bubble size metric" value={sizeBy} onChange={event => setSizeBy(event.target.value)} className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900">
                  {SIZE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <div className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 p-1 dark:border-slate-700" role="group" aria-label="Directory view">
                {[
                  ['bubbles', 'Bubbles'],
                  ['cards', 'Cards'],
                  ['table', 'Table']
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => setViewMode(value)}
                    aria-pressed={viewMode === value}
                    className={`min-h-8 flex-1 rounded-lg px-2 text-[10px] font-black ${
                      viewMode === value
                        ? 'bg-[#0D2B5B] text-amber-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] font-semibold text-slate-600 dark:text-slate-300" aria-label="Presence legend">
          {[
            ['online', 'Online'],
            ['away', 'Away'],
            ['offline', 'Offline'],
            ['leave', 'On Leave']
          ].map(([status, label]) => (
            <span key={status} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PRESENCE_COLORS[status] }} />
              {label}
            </span>
          ))}
          <span className="ml-auto">{staff.length} staff • {groupedStaff.size} {groupBy} groups</span>
        </div>
      </header>

      {viewMode === 'bubbles' && (
        <div className="relative">
          <div className="mb-2 flex flex-wrap gap-2" aria-label={`${GROUP_OPTIONS.find(option => option.value === groupBy)?.label} cluster labels`}>
            {[...groupedStaff].map(([group, count]) => (
              <span key={group} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {group} <span className="opacity-60">({count})</span>
              </span>
            ))}
          </div>
          <div className={compact ? 'grid h-[min(75vh,720px)] min-h-[420px] max-h-[720px] grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'relative'}>
            <BubbleCanvas
              employees={staff}
              groupBy={groupBy}
              selectedIds={selectedIds}
              darkMode={darkMode}
              compact={compact}
              onSelect={selectEmployee}
              onToggleSelection={toggleSelection}
              onOpenChat={id => openChat(staff.find(employee => employee.id === id))}
            />
            {compact && selectedEmployee && profileSelection ? (
              <QuickProfileCard
                employee={selectedEmployee}
                canAssign={canAssignSelectedEmployee}
                style={{ position: 'relative', left: 'auto', top: 'auto', marginTop: '0', width: '100%', maxWidth: 'none', height: '100%', maxHeight: 'none', minHeight: 0 }}
                onClose={() => setProfileSelection(null)}
                onChat={openChat}
                onAssignTask={onAssignTask}
              />
            ) : compact ? (
              <TeamOverviewPanel
                users={users}
                birthdays={birthdays}
                calendarEvents={calendarEvents}
                onNavigate={onNavigate}
                onViewMembers={() => onNavigate?.('staff-directory')}
                style={{ position: 'relative', left: 'auto', top: 'auto', marginTop: '0', width: '100%', maxWidth: 'none', height: '100%', maxHeight: 'none', minHeight: 0 }}
              />
            ) : (
              selectedEmployee && profileSelection && (
                <QuickProfileCard
                  employee={selectedEmployee}
                  canAssign={canAssignSelectedEmployee}
                  style={profileStyle}
                  onClose={() => setProfileSelection(null)}
                  onChat={openChat}
                  onAssignTask={onAssignTask}
                />
              )
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span>Drag bubbles to move • Drag empty space to pan • Scroll to zoom</span>
            <span>• Ctrl/Shift-click to multi-select</span>
          </div>
        </div>
      )}

      {viewMode === 'cards' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {staff.map(employee => (
            <div key={employee.id} className="relative">
              <BubbleNode
                employee={employee}
                selected={selectedIds.includes(employee.id)}
                onClick={() => selectEmployee(employee, null)}
                onDoubleClick={() => openChat(employee)}
              />
              <input
                type="checkbox"
                checked={selectedIds.includes(employee.id)}
                onChange={() => toggleSelection(employee.id)}
                aria-label={`Select ${employee.name} for group chat`}
                className="absolute right-2 top-2 h-4 w-4 accent-[#0D2B5B]"
              />
            </div>
          ))}
        </div>
      )}

      {viewMode === 'table' && (
        <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1B33]">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              <tr>
                <th className="p-3">Select</th>
                <th className="p-3">Employee</th>
                <th className="p-3">Employee No.</th>
                <th className="p-3">Position</th>
                <th className="p-3">Department / Branch</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {staff.map(employee => (
                <tr key={employee.id} className={`border-t border-slate-100 dark:border-slate-800 ${employee.isMatch === false ? 'opacity-35' : ''}`}>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(employee.id)}
                      onChange={() => toggleSelection(employee.id)}
                      aria-label={`Select ${employee.name} for group chat`}
                    />
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => selectEmployee(employee, null)}
                      onDoubleClick={() => openChat(employee)}
                      className="font-black text-[#0D2B5B] hover:underline dark:text-amber-300"
                    >
                      {employee.name}
                    </button>
                    {employee.unreadCount > 0 && <span className="ml-2 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white">{employee.unreadCount}</span>}
                  </td>
                  <td className="p-3">{employee.empCode || employee.employeeNo || '—'}</td>
                  <td className="p-3">{employee.roleTitle}</td>
                  <td className="p-3">{employee.department} / {employee.branch}</td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRESENCE_COLORS[employee.presence] }} />
                      {getPresenceLabel(employee.presence)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewMode !== 'bubbles' && selectedEmployee && (
        <QuickProfileCard
          employee={selectedEmployee}
          canAssign={canAssignSelectedEmployee}
          onClose={() => setProfileSelection(null)}
          onChat={openChat}
          onAssignTask={onAssignTask}
        />
      )}

      <div className="sr-only" aria-live="polite">
        {selectedIds.length > 0 ? `${selectedIds.length} staff selected.` : ''}
      </div>
    </section>
  );
}
