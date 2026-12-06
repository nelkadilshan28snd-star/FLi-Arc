import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterWorkspaceDataValue,
  mergeWorkspaceDataValue,
  normalizeWorkspaceDataValue
} from './workspace-data.mjs';

test('reporting-tree reads include only the signed-in user and their reporting descendants', () => {
  const tasks = [
    { id: 'a', userId: 'kanishka' },
    { id: 'b', userId: 'hansi' },
    { id: 'c', userId: 'nikeshala' },
    { id: 'd', userId: 'rangika' }
  ];

  assert.deepEqual(
    filterWorkspaceDataValue('tasks', tasks, 'hansi'),
    [tasks[1], tasks[2]]
  );
  assert.deepEqual(
    filterWorkspaceDataValue('tasks', tasks, 'superuser', true),
    tasks
  );
});

test('junior updates cannot alter another employee bank reconciliation', () => {
  const existing = [{ id: 'rec-1', userId: 'mahasen', status: 'pending', remark: '' }];
  const incoming = [{ ...existing[0], status: 'completed', remark: 'forged' }];
  const merged = mergeWorkspaceDataValue('bankRecs', existing, incoming, 'dinithi');

  assert.deepEqual(merged, existing);
});

test('a supervisor can update a report but cannot manage outside their reporting tree', () => {
  const existing = [
    { id: 'rec-1', userId: 'hansi', status: 'pending', remark: '' },
    { id: 'rec-2', userId: 'rangika', status: 'pending', remark: '' }
  ];
  const incoming = existing.map(record => ({ ...record, status: 'completed' }));
  const merged = mergeWorkspaceDataValue('bankRecs', existing, incoming, 'kanishka');

  assert.equal(merged.find(record => record.id === 'rec-1').status, 'completed');
  assert.equal(merged.find(record => record.id === 'rec-2').status, 'pending');
});

test('a task owner can submit completion but cannot approve their own task', () => {
  const existing = [{ id: 'task-1', userId: 'dinithi', status: 'pending', remark: '' }];
  const submitted = mergeWorkspaceDataValue(
    'tasks',
    existing,
    [{ ...existing[0], status: 'completed_pending_approval', remark: 'Done' }],
    'dinithi'
  );
  assert.equal(submitted[0].status, 'completed_pending_approval');

  const attemptedApproval = mergeWorkspaceDataValue(
    'tasks',
    submitted,
    [{ ...submitted[0], status: 'approved' }],
    'dinithi'
  );
  assert.equal(attemptedApproval[0].status, 'completed_pending_approval');
});

test('chat messages are appended only for the authenticated sender and private channels', () => {
  const existing = [];
  const incoming = [
    { id: 'valid', channelId: 'dm-dinithi-hansi', senderId: 'dinithi', text: 'Hello' },
    { id: 'spoofed', channelId: 'grp-general', senderId: 'hansi', text: 'Forged sender' },
    { id: 'private', channelId: 'dm-rangika-mahasen', senderId: 'dinithi', text: 'Not a participant' }
  ];
  const merged = mergeWorkspaceDataValue('chatMessages', existing, incoming, 'dinithi');

  assert.deepEqual(merged, [incoming[0]]);
  assert.deepEqual(
    filterWorkspaceDataValue('chatMessages', [
      incoming[0],
      { id: 'other', channelId: 'dm-rangika-mahasen', senderId: 'mahasen' }
    ], 'dinithi'),
    [incoming[0]]
  );

  assert.deepEqual(
    mergeWorkspaceDataValue(
      'chatGroups',
      [],
      [{ id: 'grp-dir-rangika-dinithi', name: 'Unauthorized group' }],
      'dinithi'
    ),
    []
  );
});

test('personal notes are scoped to the signed-in account and Facilities writes are allowlisted', () => {
  assert.deepEqual(
    normalizeWorkspaceDataValue('notesByUser', { dinithi: [{ id: 'n1', text: 'private' }] }, 'dinithi'),
    { dinithi: [{ id: 'n1', text: 'private' }] }
  );
  assert.throws(
    () => mergeWorkspaceDataValue(
      'facilitiesState',
      null,
      { categories: [], facilities: [] },
      'dinithi'
    ),
    /not authorized/
  );
});

test('idea votes record an authenticated voter once and reject changes to the idea itself', () => {
  const existing = [{ id: 'idea-1', title: 'Automate reporting', votes: 1, voterIds: ['rangika'] }];
  const vote = [{
    ...existing[0],
    votes: 2,
    voterIds: ['rangika', 'dinithi']
  }];
  const merged = mergeWorkspaceDataValue('ideas', existing, vote, 'dinithi');
  assert.deepEqual(merged, vote);

  const repeat = mergeWorkspaceDataValue(
    'ideas',
    merged,
    [{ ...merged[0], votes: 3 }],
    'dinithi'
  );
  assert.deepEqual(repeat, merged);

  const changedTitle = mergeWorkspaceDataValue(
    'ideas',
    existing,
    [{ ...vote[0], title: 'Tampered title' }],
    'dinithi'
  );
  assert.deepEqual(changedTitle, existing);

  assert.deepEqual(
    mergeWorkspaceDataValue(
      'ideas',
      [],
      [{ id: 'forged', authorId: 'dinithi', title: 'Idea', votes: 999, voterIds: ['rangika'] }],
      'dinithi'
    ),
    [{ id: 'forged', authorId: 'dinithi', title: 'Idea', votes: 1, voterIds: ['dinithi'] }]
  );
});
