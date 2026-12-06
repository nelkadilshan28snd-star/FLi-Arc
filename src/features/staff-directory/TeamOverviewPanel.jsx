import React, { useMemo } from 'react';
import { CalendarDays, Megaphone, Users, UserCheck, Coffee, UserX, ArrowRight } from 'lucide-react';
import { getEmployeeAvatarUrl } from '../profile/employeeAvatar.js';
import { getPresenceLabel, PRESENCE_COLORS } from './staffDirectoryModel.js';

function nextOccurrence(monthDay) {
  if (!monthDay) return null;
  const [month, day] = monthDay.split('-').map(Number);
  if (!month || !day) return null;
  const now = new Date();
  let date = new Date(now.getFullYear(), month - 1, day);
  if (date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
    date = new Date(now.getFullYear() + 1, month - 1, day);
  }
  return date;
}

export default function TeamOverviewPanel({
  users,
  birthdays = [],
  calendarEvents = [],
  onNavigate,
  onViewMembers,
  style
}) {
  const stats = useMemo(() => {
    const presenceOf = user => user.onLeave
      ? 'leave'
      : String(user.presence || user.status || (user.id ? 'offline' : '')).toLowerCase();
    const online = users.filter(user => presenceOf(user) === 'online').length;
    const busy = users.filter(user => presenceOf(user) === 'away').length;
    const offline = users.filter(user => presenceOf(user) === 'offline').length;
    const onLeave = users.filter(user => presenceOf(user) === 'leave').length;
    return { total: users.length, online, busy, offline, onLeave };
  }, [users]);

  const upcomingBirthdays = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const limit = new Date(today);
    limit.setDate(limit.getDate() + 7);
    return birthdays
      .map(birthday => ({ ...birthday, date: nextOccurrence(birthday.monthDay) }))
      .filter(birthday => birthday.date && birthday.date >= today && birthday.date <= limit)
      .sort((a, b) => a.date - b.date)
      .slice(0, 4);
  }, [birthdays]);

  const upcomingEvents = useMemo(() => {
    const now = new Date();
    return calendarEvents
      .filter(event => event?.date)
      .map(event => ({ ...event, dateTime: new Date(`${event.date}T${event.time || '23:59'}`) }))
      .filter(event => !Number.isNaN(event.dateTime.getTime()) && event.dateTime >= now)
      .sort((a, b) => a.dateTime - b.dateTime)
      .slice(0, 3);
  }, [calendarEvents]);

  const formatDate = date => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <section
      style={style}
      className="staff-quick-profile absolute z-20 w-[min(22rem,calc(100%-1rem))] rounded-3xl border border-slate-200 bg-white p-4 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-[#0F1B33] dark:text-slate-100"
      aria-label="Team overview"
    >
      <header className="border-b border-slate-200 pb-3 dark:border-slate-700">
        <h3 className="text-sm font-black text-[#0D2B5B] dark:text-amber-300">Team Overview</h3>
        <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">Live department availability and upcoming team information.</p>
      </header>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><Users className="h-3.5 w-3.5 text-blue-700" /><b className="block text-lg">{stats.total}</b><span className="text-[9px]">Team Members</span></div>
        <div className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><UserCheck className="h-3.5 w-3.5 text-emerald-600" /><b className="block text-lg">{stats.online}</b><span className="text-[9px]">Available</span></div>
        <div className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><Coffee className="h-3.5 w-3.5 text-amber-500" /><b className="block text-lg">{stats.busy}</b><span className="text-[9px]">Busy / Away</span></div>
        <div className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><UserX className="h-3.5 w-3.5 text-blue-600" /><b className="block text-lg">{stats.onLeave}</b><span className="text-[9px]">On Leave</span></div>
      </div>

      <div className="mt-3">
        <h4 className="text-[10px] font-black uppercase tracking-wide text-[#0D2B5B] dark:text-amber-300">Team Availability</h4>
        <div className="mt-2 flex flex-wrap gap-2 text-[9px]">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: '#22c55e' }} />Available {stats.online}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: '#eab308' }} />Busy {stats.busy}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRESENCE_COLORS.offline }} />Offline {stats.offline}</span>
        </div>
      </div>

      <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
        <h4 className="text-[10px] font-black uppercase tracking-wide text-[#0D2B5B] dark:text-amber-300">Upcoming Birthdays</h4>
        {upcomingBirthdays.length ? (
          <div className="mt-2 space-y-2">
            {upcomingBirthdays.map(birthday => {
              const user = users.find(item => item.id === birthday.userId);
              return (
                <div key={birthday.userId} className="flex items-center gap-2">
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full border-2 border-amber-300 bg-slate-100">
                    {user?.photoUrl ? <img src={getEmployeeAvatarUrl(user)} alt="" className="h-full w-full object-cover" /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[10px] font-bold">{birthday.name || user?.name}</span>
                  <span className="text-[9px] text-slate-500">{formatDate(birthday.date)}</span>
                </div>
              );
            })}
          </div>
        ) : <p className="mt-2 text-[10px] text-slate-500">No birthdays in the next 7 days.</p>}
      </div>

      <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
        <h4 className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-[#0D2B5B] dark:text-amber-300"><CalendarDays className="h-3 w-3" />Upcoming Activities</h4>
        {upcomingEvents.length ? (
          <div className="mt-2 space-y-1.5">
            {upcomingEvents.map(event => (
              <button key={event.id} type="button" onClick={() => onNavigate?.('calendar')} className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-2 py-1.5 text-left text-[9px] hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700">
                <span className="min-w-0 truncate font-bold">{event.title}</span>
                <span className="ml-2 shrink-0 text-slate-500">{formatDate(event.dateTime)}</span>
              </button>
            ))}
          </div>
        ) : <p className="mt-2 text-[10px] text-slate-500">No upcoming team activities.</p>}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-1.5 border-t border-slate-200 pt-3 dark:border-slate-700">
        <button type="button" onClick={onViewMembers} className="flex min-h-8 items-center justify-between rounded-lg border border-slate-200 px-2 text-[10px] font-bold hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800">View All Members<ArrowRight className="h-3 w-3" /></button>
        <button type="button" onClick={() => onNavigate?.('calendar')} className="flex min-h-8 items-center justify-between rounded-lg border border-slate-200 px-2 text-[10px] font-bold hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800">Open Team Calendar<CalendarDays className="h-3 w-3" /></button>
        <button type="button" onClick={() => onNavigate?.('announcements')} className="flex min-h-8 items-center justify-between rounded-lg border border-slate-200 px-2 text-[10px] font-bold hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800">View Announcements<Megaphone className="h-3 w-3" /></button>
      </div>
    </section>
  );
}
