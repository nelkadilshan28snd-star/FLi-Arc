import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canManageStaffActions,
  getBubbleRadius,
  getDirectConversationId,
  getDirectUnreadCount,
  getSubordinateIds,
  getStaffGroupKey,
  getStaffPresence,
  matchesStaffSearch
} from './staffDirectoryModel.js';

test('directory searches employee number, name, department and branch', () => {
  const employee = {
    id: 'staff-1',
    name: 'Kanishka Chathuranga',
    empCode: 'FLI-FIN-003',
    department: 'Finance',
    branch: 'Colombo'
  };
  assert.equal(matchesStaffSearch(employee, 'kanishka'), true);
  assert.equal(matchesStaffSearch(employee, 'FLI-FIN-003'), true);
  assert.equal(matchesStaffSearch(employee, 'Colombo'), true);
  assert.equal(matchesStaffSearch(employee, 'Human Resources'), false);
});

test('presence prioritizes leave and assigns a green online state to the active user', () => {
  const activeUser = { id: 'staff-1' };
  assert.equal(getStaffPresence({ id: 'staff-1' }, activeUser), 'online');
  assert.equal(getStaffPresence({ id: 'staff-2', presence: 'away' }, activeUser), 'away');
  assert.equal(getStaffPresence({ id: 'staff-3', onLeave: true, presence: 'online' }, activeUser), 'leave');
  assert.equal(getStaffPresence({ id: 'staff-4' }, activeUser), 'offline');
});

test('grouping labels reflect role and avoid inventing branch information', () => {
  assert.equal(getStaffGroupKey({ id: 'hod', isAdmin: true }, 'role'), 'HOD');
  assert.equal(getStaffGroupKey({ id: 'super', isSuperUser: true }, 'role'), 'Super User');
  assert.equal(getStaffGroupKey({ id: 'staff' }, 'role'), 'Staff');
  assert.equal(getStaffGroupKey({ id: 'staff' }, 'branch'), 'Not specified');
});

test('bubble size changes with selected relative size metric', () => {
  const now = new Date('2026-12-02T00:00:00Z');
  const senior = { id: 'senior', joiningDate: '2010-01-01' };
  const recent = { id: 'recent', joiningDate: '2025-01-01' };
  assert.ok(getBubbleRadius(senior, 'seniority', [], now) > getBubbleRadius(recent, 'seniority', [], now));
  assert.ok(getBubbleRadius({ id: 'done' }, 'kpi', [
    { userId: 'done', status: 'approved' }
  ], now) > getBubbleRadius({ id: 'pending' }, 'kpi', [
    { userId: 'pending', status: 'pending' }
  ], now));
});

test('designation hierarchy sets progressively larger bubble sizes', () => {
  const radius = user => getBubbleRadius(user, 'designation', [], new Date('2026-12-02T00:00:00Z'));
  assert.ok(radius({ roleTitle: 'Finance Manager (HOD)', isAdmin: true }) >
    radius({ roleTitle: 'Assistant Manager' }));
  assert.ok(radius({ roleTitle: 'Assistant Manager' }) >
    radius({ roleTitle: 'Senior Finance Executive' }));
  assert.ok(radius({ roleTitle: 'Senior Finance Executive' }) >
    radius({ roleTitle: 'Finance Executive' }));
  assert.ok(radius({ roleTitle: 'Finance Executive' }) >
    radius({ roleTitle: 'Junior Finance Executive' }));
  assert.ok(radius({ role: 'Super User' }) >
    radius({ roleTitle: 'Finance Manager (HOD)', isAdmin: true }));
});

test('direct message ids are stable and unread counts respect read channels', () => {
  const channelId = getDirectConversationId('rangika', 'mahasen');
  assert.equal(channelId, getDirectConversationId('mahasen', 'rangika'));
  const messages = [
    { channelId, senderId: 'mahasen' },
    { channelId, senderId: 'rangika' },
    { channelId: 'dm-other-users', senderId: 'mahasen' }
  ];
  assert.equal(getDirectUnreadCount(messages, channelId, 'rangika', []), 1);
  assert.equal(getDirectUnreadCount(messages, channelId, 'rangika', [channelId]), 0);
});

test('manager actions are limited to HOD reporting trees and Super Users', () => {
  assert.equal(canManageStaffActions({ id: 'rangika', isAdmin: true }), true);
  assert.equal(canManageStaffActions({ id: 'super', role: 'Super User' }), true);
  assert.equal(canManageStaffActions({ id: 'staff', isAdmin: false }), false);

  const users = [
    { id: 'rangika', isAdmin: true },
    { id: 'mahasen', supervisorId: 'rangika' },
    { id: 'kanishka', supervisorId: 'mahasen' },
    { id: 'other-hod', roleTitle: 'Operations HOD' },
    { id: 'other-staff', supervisorId: 'other-hod' }
  ];
  assert.equal(canManageStaffActions(users[0], users[2], users), true);
  assert.equal(canManageStaffActions(users[0], users[4], users), false);
  assert.equal(canManageStaffActions(users[3], users[4], users), true);
  assert.equal(canManageStaffActions(
    { id: 'super', role: 'Super User' },
    users[4],
    users
  ), true);
});

test('subordinate lookup includes the full reporting tree and safely ignores cycles', () => {
  const users = [
    { id: 'rangika', supervisorId: null },
    { id: 'mahasen', supervisorId: 'rangika' },
    { id: 'kanishka', supervisorId: 'mahasen' },
    { id: 'hansi', supervisorId: 'kanishka' },
    { id: 'unrelated', supervisorId: 'other' },
    { id: 'cycle-a', supervisorId: 'cycle-b' },
    { id: 'cycle-b', supervisorId: 'cycle-a' }
  ];
  assert.deepEqual(getSubordinateIds('rangika', users), ['mahasen', 'kanishka', 'hansi']);
  assert.deepEqual(getSubordinateIds('missing', users), []);
  assert.deepEqual(getSubordinateIds('cycle-a', users), ['cycle-b']);
});
