import assert from 'node:assert/strict';
import test from 'node:test';
import { getDueJobScheduleNotifications } from './jobSchedule.js';

test('job schedule notifications trigger at Colombo start and end times for the assigned employee', () => {
  const tasks = [
    { id: 'job-1', userId: 'shani', title: 'Cash entries', timeSlot: '08:30 AM - 08:50 AM' },
    { id: 'job-2', userId: 'rangika', title: 'Manager review', timeSlot: '08:30 AM - 08:50 AM' }
  ];

  assert.deepEqual(
    getDueJobScheduleNotifications(tasks, 'shani', new Date('2026-12-05T03:00:00.000Z')),
    [{
      type: 'job_started',
      title: 'Scheduled job starting now',
      message: 'Cash entries starts now (08:30 AM - 08:50 AM).',
      entityId: 'job-1:2026-12-05:start'
    }]
  );
  assert.deepEqual(
    getDueJobScheduleNotifications(tasks, 'shani', new Date('2026-12-05T03:20:00.000Z')),
    [{
      type: 'job_ended',
      title: 'Scheduled job time ending now',
      message: 'Cash entries ends now (08:30 AM - 08:50 AM).',
      entityId: 'job-1:2026-12-05:end'
    }]
  );
});

test('job schedule notifications ignore other users, invalid slots, and non-matching times', () => {
  const tasks = [
    { id: 'job-1', userId: 'rangika', title: 'Manager review', timeSlot: '08:30 AM - 08:50 AM' },
    { id: 'job-2', userId: 'shani', title: 'Month-end task', timeSlot: 'Month-End Schedule' },
    { id: 'job-3', userId: 'shani', title: 'Bad slot', timeSlot: '13:70 PM - 02:00 PM' }
  ];

  assert.deepEqual(
    getDueJobScheduleNotifications(tasks, 'shani', new Date('2026-12-05T03:00:00.000Z')),
    []
  );
  assert.deepEqual(
    getDueJobScheduleNotifications(tasks, 'shani', new Date('2026-12-05T03:01:00.000Z')),
    []
  );
});
