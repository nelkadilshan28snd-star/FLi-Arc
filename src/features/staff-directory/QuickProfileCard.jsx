import React, { useState } from 'react';
import { getEmployeeInitials, getPresenceLabel, PRESENCE_COLORS } from './staffDirectoryModel.js';

export default function QuickProfileCard({
  employee,
  canAssign,
  style,
  onClose,
  onChat,
  onAssignTask
}) {
  const [showProfile, setShowProfile] = useState(false);
  const [showAssignment, setShowAssignment] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const ringColor = PRESENCE_COLORS[employee.presence] || PRESENCE_COLORS.offline;
  const experiences = (employee.experiences || []).filter(item => item.status !== 'pending');
  const qualifications = (employee.qualifications || []).filter(item => item.status !== 'pending');

  const submitAssignment = event => {
    event.preventDefault();
    if (!taskTitle.trim() || !canAssign) return;
    onAssignTask(employee, taskTitle.trim(), timeSlot.trim());
    setTaskTitle('');
    setTimeSlot('');
    setShowAssignment(false);
  };

  return (
    <section
      role="dialog"
      aria-label={`${employee.name} quick profile`}
      style={style}
      className="staff-quick-profile absolute z-20 w-[min(22rem,calc(100%-1rem))] rounded-3xl border border-slate-200 bg-white p-4 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-[#0F1B33] dark:text-slate-100"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close quick profile"
        className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        ×
      </button>
      <div className="flex items-center gap-3 pr-7">
        <span
          className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 bg-[#153682] text-lg font-black text-white"
          style={{ borderColor: ringColor }}
        >
          {employee.photoUrl
            ? <img src={employee.photoUrl} alt="" className="h-full w-full object-cover" />
            : getEmployeeInitials(employee.name)}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-black text-[#0D2B5B] dark:text-amber-300">{employee.name}</h3>
          <p className="text-xs font-semibold">{employee.roleTitle}</p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">{employee.empCode || employee.employeeNo || 'Employee number not listed'}</p>
        </div>
      </div>

      <div className="mt-3 space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
        <p><strong>Department:</strong> {employee.department}</p>
        <p><strong>Branch:</strong> {employee.branch}</p>
        <p>
          <strong>Status:</strong>{' '}
          <span className="font-bold" style={{ color: ringColor }}>{getPresenceLabel(employee.presence)}</span>
          {employee.doNotDisturb && <span className="ml-1" title="Do Not Disturb">🔕</span>}
        </p>
        <p><strong>Last seen:</strong> {employee.lastSeenLabel}</p>
        <p className="break-all"><strong>Email:</strong> {employee.email || 'Not listed'}</p>
        {employee.onLeave && (
          <p className="rounded-lg bg-blue-50 px-2 py-1.5 font-semibold text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
            This colleague is on leave; replies may be delayed.
          </p>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChat(employee)}
          disabled={employee.isSelf}
          className="min-h-10 rounded-xl bg-[#0D2B5B] px-3 py-2 text-xs font-black text-amber-300 hover:bg-[#153E82] disabled:cursor-not-allowed disabled:opacity-50"
        >
          💬 Chat
        </button>
        <button
          type="button"
          onClick={() => setShowProfile(value => !value)}
          className="min-h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-black text-[#0D2B5B] hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          👤 {showProfile ? 'Hide Profile' : 'View Profile'}
        </button>
        {canAssign && (
          <button
            type="button"
            onClick={() => setShowAssignment(value => !value)}
            className="col-span-2 min-h-10 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-black text-[#0D2B5B] hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-950/60"
          >
            📋 {showAssignment ? 'Cancel Task Assignment' : 'Assign Task'}
          </button>
        )}
      </div>

      {showAssignment && canAssign && (
        <form onSubmit={submitAssignment} className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <label className="block text-[11px] font-bold">
            Task title
            <input
              required
              maxLength={120}
              value={taskTitle}
              onChange={event => setTaskTitle(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-600"
            />
          </label>
          <label className="block text-[11px] font-bold">
            Time slot (optional)
            <input
              maxLength={60}
              value={timeSlot}
              onChange={event => setTimeSlot(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-600"
              placeholder="e.g. 09:00 AM - 10:00 AM"
            />
          </label>
          <button type="submit" className="w-full rounded-xl bg-[#0D2B5B] px-3 py-2 text-xs font-black text-amber-300">
            Assign to {employee.name.split(' ')[0]}
          </button>
        </form>
      )}

      {showProfile && (
        <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-[11px] dark:border-slate-700">
          <p className="text-slate-700 dark:text-slate-200">{employee.bio || 'No profile summary has been added.'}</p>
          {experiences.length > 0 && (
            <div>
              <h4 className="font-black text-[#0D2B5B] dark:text-amber-300">Experience</h4>
              {experiences.map(item => (
                <p key={item.id}>{item.role} • {item.company} • {item.period}</p>
              ))}
            </div>
          )}
          {qualifications.length > 0 && (
            <div>
              <h4 className="font-black text-[#0D2B5B] dark:text-amber-300">Qualifications</h4>
              {qualifications.map(item => (
                <p key={item.id}>{item.title} • {item.institute} ({item.year})</p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
