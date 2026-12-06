export const REPORTING_MANAGER_BY_ID = Object.freeze({
  rangika: null,
  mahasen: 'rangika',
  kanishka: 'mahasen',
  hansi: 'kanishka',
  nayomi: 'kanishka',
  dilshan: 'kanishka',
  nikeshala: 'hansi',
  shani: 'hansi',
  dinithi: 'hansi',
  charuka: 'nayomi',
  gayodya: 'nayomi',
  nelka: 'nayomi',
  dhanushka: 'nayomi'
});

export function getVisibleReportingIds(userId, isSuperUser = false) {
  if (isSuperUser) return new Set([...Object.keys(REPORTING_MANAGER_BY_ID), 'superuser']);
  const visibleIds = new Set([userId]);
  const managers = [userId];

  while (managers.length) {
    const managerId = managers.shift();
    for (const [employeeId, supervisorId] of Object.entries(REPORTING_MANAGER_BY_ID)) {
      if (supervisorId !== managerId || visibleIds.has(employeeId)) continue;
      visibleIds.add(employeeId);
      managers.push(employeeId);
    }
  }

  return visibleIds;
}

export function canManageReportingTarget(userId, targetId, isSuperUser = false) {
  if (isSuperUser) return targetId !== userId;
  return targetId !== userId && getVisibleReportingIds(userId).has(targetId);
}
