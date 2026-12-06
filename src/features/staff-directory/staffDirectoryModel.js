export const PRESENCE_COLORS = {
  online: '#22c55e',
  away: '#eab308',
  offline: '#94a3b8',
  leave: '#3b82f6'
};

export function getDirectConversationId(firstUserId, secondUserId) {
  return `dm-${[firstUserId, secondUserId].sort().join('-')}`;
}

export function getSubordinateIds(managerId, users) {
  const subordinateIds = [];
  const visited = new Set([managerId]);
  const managers = [managerId];

  while (managers.length) {
    const currentManagerId = managers.shift();
    for (const employee of users) {
      if (employee.supervisorId !== currentManagerId || visited.has(employee.id)) continue;
      visited.add(employee.id);
      subordinateIds.push(employee.id);
      managers.push(employee.id);
    }
  }

  return subordinateIds;
}

export function getStaffPresence(user, currentUser) {
  if (user.onLeave) return 'leave';
  const explicitPresence = String(user.presence || user.status || '').toLowerCase();
  if (['online', 'away', 'offline'].includes(explicitPresence)) return explicitPresence;
  return user.id === currentUser.id ? 'online' : 'offline';
}

export function getPresenceLabel(presence) {
  return presence === 'leave'
    ? 'On Leave'
    : presence.charAt(0).toUpperCase() + presence.slice(1);
}

export function getEmployeeInitials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0].toUpperCase())
    .join('');
}

export function getDepartment(user) {
  return user.department || 'Finance';
}

export function getBranch(user) {
  return user.branch || 'Not specified';
}

export function getStaffRoleGroup(user) {
  if (user.isSuperUser || user.role === 'Super User') return 'Super User';
  return user.isAdmin || /\bHOD\b/i.test(user.roleTitle || '') ? 'HOD' : 'Staff';
}

export function getStaffGroupKey(user, groupBy) {
  if (groupBy === 'branch') return getBranch(user);
  if (groupBy === 'role') return getStaffRoleGroup(user);
  return getDepartment(user);
}

export function matchesStaffSearch(user, query) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;
  return [
    user.name,
    user.empCode,
    user.employeeNo,
    getDepartment(user),
    getBranch(user),
    user.roleTitle
  ].some(value => String(value || '').toLocaleLowerCase().includes(normalizedQuery));
}

export function getStaffMetric(user, metric, tasks, now = new Date()) {
  if (metric === 'designation') {
    const roleTitle = String(user.roleTitle || '');
    if (user.isSuperUser || user.role === 'Super User' || /\b(chief|ceo|director|general manager)\b/i.test(roleTitle)) return 6;
    if (/\b(assistant manager|deputy manager|asst\.?\s+manager)\b/i.test(roleTitle)) return 4;
    if (user.isAdmin || /\b(manager|hod|head of|controller)\b/i.test(roleTitle)) return 5;
    if (/\bsenior\b/i.test(roleTitle)) return 3;
    if (/\bjunior\b/i.test(roleTitle)) return 1;
    if (/\b(executive|officer|assistant)\b/i.test(roleTitle)) return 2;
    return 0;
  }

  if (metric === 'seniority') {
    const joined = new Date(user.joiningDate || now);
    if (Number.isNaN(joined.getTime())) return 0;
    return Math.max(0, (now.getTime() - joined.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  }

  const staffTasks = tasks.filter(task => task.userId === user.id);
  if (!staffTasks.length) return 0;
  const completedTasks = staffTasks.filter(task =>
    ['approved', 'completed_pending_approval', 'completed'].includes(task.status)
  ).length;

  return metric === 'kpi'
    ? (completedTasks / staffTasks.length) * 100
    : staffTasks.filter(task => task.status !== 'pending').length;
}

export function getBubbleRadius(user, metric, tasks, now = new Date()) {
  const values = INITIAL_SIZE_VALUES[metric] || [];
  const value = getStaffMetric(user, metric, tasks, now);
  const min = values[0] ?? 0;
  const max = values[1] ?? 1;
  const ratio = max === min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  return 27 + ratio * 17;
}

const INITIAL_SIZE_VALUES = {
  designation: [0, 6],
  seniority: [0, 12],
  kpi: [0, 100],
  activity: [0, 12]
};

export function canManageStaffActions(user, target, users = []) {
  if (!user) return false;
  const isSuperUser = Boolean(user.isSuperUser || user.role === 'Super User');
  const isHod = Boolean(user.isAdmin || /\bHOD\b/i.test(user.roleTitle || ''));
  if (!isSuperUser && !isHod) return false;
  if (!target) return true;
  if (target.id === user.id) return false;
  if (isSuperUser) return true;

  const visited = new Set();
  let employee = target;
  while (employee?.supervisorId) {
    if (employee.supervisorId === user.id) return true;
    if (visited.has(employee.supervisorId)) return false;
    visited.add(employee.supervisorId);
    employee = users.find(candidate => candidate.id === employee.supervisorId);
  }
  return false;
}

export function getDirectUnreadCount(messages, channelId, currentUserId, readChannels) {
  if (readChannels.includes(channelId)) return 0;
  return messages.filter(message =>
    message.channelId === channelId && message.senderId !== currentUserId
  ).length;
}
