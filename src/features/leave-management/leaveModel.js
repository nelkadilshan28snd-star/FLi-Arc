export const LEAVE_TYPES = ['Annual', 'Casual', 'Medical', 'Other'];

export const LEAVE_STATUSES = {
  PENDING_COVERING: 'pending_covering',
  PENDING_MANAGER: 'pending_manager',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled'
};

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isDateWithinRange(date, startDate, endDate) {
  return isValidIsoDate(date) &&
    isValidIsoDate(startDate) &&
    isValidIsoDate(endDate) &&
    startDate <= date &&
    date <= endDate;
}

export function getCalendarItemsForDate({
  date,
  events = [],
  leaveRequests = [],
  birthdays = [],
  holidays = [],
  userId
}) {
  const dateKey = date.slice(5);
  const items = [
    ...holidays
      .filter(holiday => holiday.date === date)
      .map(holiday => ({
        id: `holiday-${holiday.date}-${holiday.title}`,
        type: 'holiday',
        title: holiday.title,
        detail: holiday.category || 'Sri Lankan public holiday'
      })),
    ...birthdays
      .filter(birthday => birthday.monthDay === dateKey)
      .map(birthday => ({
        id: `birthday-${birthday.userId}-${date}`,
        type: 'birthday',
        title: birthday.name,
        detail: 'Birthday'
      })),
    ...leaveRequests
      .filter(request =>
        request.status === LEAVE_STATUSES.APPROVED &&
        isDateWithinRange(date, request.startDate, request.endDate)
      )
      .map(request => ({
        id: `leave-${request.id}`,
        type: 'leave',
        title: request.employeeName,
        detail: `${request.leaveType} leave`
      })),
    ...events
      .filter(event =>
        event.date === date &&
        (event.status === 'approved' ||
          event.createdById === userId ||
          event.assignedToId === userId)
      )
      .map(event => ({
        id: event.id,
        type: event.type === 'scheduled_job' ? 'task' : event.type,
        title: event.title,
        detail: event.status === 'approved' ? '' : event.status
      }))
  ];

  return items;
}
