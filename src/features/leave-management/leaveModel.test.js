import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCalendarItemsForDate,
  isDateWithinRange,
  isValidIsoDate,
  LEAVE_STATUSES
} from './leaveModel.js';

test('validates real ISO dates and inclusive leave ranges', () => {
  assert.equal(isValidIsoDate('2026-02-28'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isDateWithinRange('2026-03-02', '2026-03-01', '2026-03-03'), true);
  assert.equal(isDateWithinRange('2026-03-04', '2026-03-01', '2026-03-03'), false);
});

test('calendar includes only approved leave and recurring birthday month/day', () => {
  const items = getCalendarItemsForDate({
    date: '2026-04-14',
    leaveRequests: [
      {
        id: 'approved',
        status: LEAVE_STATUSES.APPROVED,
        startDate: '2026-04-14',
        endDate: '2026-04-16',
        employeeName: 'A. Employee',
        leaveType: 'Annual'
      },
      {
        id: 'pending',
        status: LEAVE_STATUSES.PENDING_MANAGER,
        startDate: '2026-04-14',
        endDate: '2026-04-14',
        employeeName: 'B. Employee',
        leaveType: 'Casual'
      }
    ],
    birthdays: [{ userId: 'staff-1', name: 'C. Employee', monthDay: '04-14' }],
    holidays: [{ date: '2026-04-14', title: 'Sinhala and Tamil New Year', category: 'Public holiday' }],
    events: [{ id: 'event-1', date: '2026-04-14', type: 'reminder', title: 'Close reports', status: 'approved' }]
  });

  assert.deepEqual(items.map(item => item.type), ['holiday', 'birthday', 'leave', 'reminder']);
  assert.equal(items.find(item => item.type === 'leave').title, 'A. Employee');
});
