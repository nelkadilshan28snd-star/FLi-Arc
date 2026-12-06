import React from 'react';
import { getEmployeeInitials, getPresenceLabel, PRESENCE_COLORS } from './staffDirectoryModel.js';

const BRAIN_COLORS = {
  Red: '#b94f58',
  Green: '#4f8d68',
  Purple: '#7963a9',
  Blue: '#4b83b6'
};

export default function BubbleNode({ employee, selected, onClick, onDoubleClick }) {
  const ringColor = PRESENCE_COLORS[employee.presence] || PRESENCE_COLORS.offline;

  return (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      aria-label={`${employee.name}, ${employee.roleTitle}, ${employee.department}, ${getPresenceLabel(employee.presence)}. Press Enter to open profile.`}
      aria-pressed={selected}
      title={`${employee.name} • ${employee.roleTitle} • ${employee.department} • ${getPresenceLabel(employee.presence)}`}
      className={`relative flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        selected
          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
      } ${employee.isMatch === false ? 'opacity-35' : ''}`}
    >
      <span className="relative shrink-0">
        <span
          className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-[3px] bg-[#153682] text-sm font-black text-white"
          style={{ borderColor: BRAIN_COLORS[employee.brainColor] || '#54718c' }}
        >
          {employee.photoUrl
            ? <img src={employee.photoUrl} alt="" className="h-full w-full object-cover" />
            : getEmployeeInitials(employee.name)}
        </span>
        {employee.unreadCount > 0 && (
          <span className="staff-unread-badge" aria-label={`${employee.unreadCount} unread messages`}>
            {employee.unreadCount > 9 ? '9+' : employee.unreadCount}
          </span>
        )}
        <span
          className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white"
          style={{ backgroundColor: ringColor }}
          title={getPresenceLabel(employee.presence)}
          aria-label={getPresenceLabel(employee.presence)}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-black text-[#0D2B5B] dark:text-slate-100">{employee.name}</span>
        <span className="mt-0.5 block truncate text-[11px] text-slate-600 dark:text-slate-300">{employee.roleTitle}</span>
        <span className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ringColor }} />
          {getPresenceLabel(employee.presence)}
        </span>
      </span>
    </button>
  );
}
