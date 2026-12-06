import { canManageReportingTarget, getVisibleReportingIds } from '../src/features/staff-directory/reportingTree.js';

export const WORKSPACE_SHARED_DATA_KEYS = new Set([
  'tasks',
  'bankRecs',
  'allocatedEntries',
  'pledgeRatings',
  'chatGroups',
  'chatMessages',
  'ideas',
  'ideaCategories',
  'feedbacks',
  'feedbackCategories',
  'collectionPulseReport',
  'waterGlassesByUser',
  'facilitiesState'
]);

export const WORKSPACE_USER_DATA_KEYS = new Set([
  'notesByUser',
  'readChatChannels'
]);

export const WORKSPACE_DATA_KEYS = new Set([
  ...WORKSPACE_SHARED_DATA_KEYS,
  ...WORKSPACE_USER_DATA_KEYS
]);

const RECORD_KEYS = new Set([
  'tasks',
  'bankRecs',
  'allocatedEntries',
  'pledgeRatings',
  'chatGroups',
  'chatMessages',
  'ideas',
  'feedbacks'
]);
const MANAGER_IDS = new Set(['rangika']);
const FACILITIES_EDITOR_IDS = new Set(['nayomi', 'mahasen', 'kanishka', 'hansi', 'rangika']);
const MAX_WORKSPACE_RECORDS = 10000;
const MAX_TEXT_LENGTH = 20000;
const RECONCILIATION_TAGS = new Set([
  'Matched',
  'Timing Difference',
  'Missing Slip',
  'CRO / Bank Query'
]);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasValidRecords(value) {
  return Array.isArray(value) &&
    value.length <= MAX_WORKSPACE_RECORDS &&
    value.every(item => isRecord(item) && typeof item.id === 'string' && item.id.length <= 200);
}

function visibleRecordIds(userId, isSuperUser) {
  return getVisibleReportingIds(userId, isSuperUser);
}

function recordTarget(key, record) {
  if (key === 'tasks' || key === 'bankRecs') return record.userId;
  if (key === 'allocatedEntries') return record.assigneeId;
  return null;
}

function isManager(userId, isSuperUser) {
  return isSuperUser || MANAGER_IDS.has(userId);
}

function canSeeMessage(message, userId, isSuperUser) {
  const channelId = message.channelId;
  if (typeof channelId !== 'string') return false;
  if (isSuperUser || ['grp-general', 'grp-recs', 'grp-entries'].includes(channelId)) return true;
  const directParticipants = channelId.startsWith('dm-')
    ? channelId.slice(3).split('-')
    : channelId.startsWith('grp-dir-')
      ? channelId.slice(8).split('-')
      : [];
  return directParticipants.includes(userId);
}

function canCreateGroup(groupId, userId, isSuperUser) {
  if (['grp-general', 'grp-recs', 'grp-entries'].includes(groupId)) return true;
  if (!isManager(userId, isSuperUser) || !groupId.startsWith('grp-dir-')) return false;
  const participants = groupId.slice(8).split('-');
  const visibleIds = visibleRecordIds(userId, isSuperUser);
  return participants.includes(userId) && participants.every(id => visibleIds.has(id));
}

export function filterWorkspaceDataValue(key, value, userId, isSuperUser = false) {
  if (key === 'notesByUser') {
    return { [userId]: Array.isArray(value?.[userId]) ? value[userId] : [] };
  }
  if (key === 'readChatChannels') {
    return Array.isArray(value) ? value.filter(channel => typeof channel === 'string') : [];
  }
  if (key === 'waterGlassesByUser') {
    const visibleIds = visibleRecordIds(userId, isSuperUser);
    return Object.fromEntries(
      Object.entries(isRecord(value) ? value : {}).filter(([id]) => visibleIds.has(id))
    );
  }
  if (!Array.isArray(value)) return value;
  if (['tasks', 'bankRecs', 'allocatedEntries'].includes(key)) {
    const visibleIds = visibleRecordIds(userId, isSuperUser);
    return value.filter(record => visibleIds.has(recordTarget(key, record)));
  }
  if (key === 'pledgeRatings') {
    const visibleIds = visibleRecordIds(userId, isSuperUser);
    return value.filter(record => visibleIds.has(record.fromUserId) && visibleIds.has(record.toUserId));
  }
  if (key === 'chatMessages') return value.filter(message => canSeeMessage(message, userId, isSuperUser));
  if (key === 'chatGroups') {
    return value.filter(group =>
      ['grp-general', 'grp-recs', 'grp-entries'].includes(group.id) ||
      canSeeMessage({ channelId: group.id }, userId, isSuperUser)
    );
  }
  return value;
}

export function normalizeWorkspaceDataValue(key, value, userId) {
  if (WORKSPACE_USER_DATA_KEYS.has(key)) {
    if (key === 'notesByUser') {
      if (!isRecord(value) || (value[userId] !== undefined && !Array.isArray(value[userId]))) {
        throw new Error('Personal notes must be a list for the signed-in user.');
      }
      return { [userId]: (value[userId] || []).slice(0, MAX_WORKSPACE_RECORDS) };
    }
    if (!Array.isArray(value) || !value.every(channel => typeof channel === 'string' && channel.length <= 200)) {
      throw new Error('Read chat channels have an invalid format.');
    }
    return [...new Set(value)];
  }

  if (RECORD_KEYS.has(key)) {
    if (!hasValidRecords(value)) throw new Error(`${key} must be a list of records with IDs.`);
    if (key === 'pledgeRatings' && value.some(rating =>
      typeof rating.fromUserId !== 'string' ||
      typeof rating.toUserId !== 'string' ||
      !isRecord(rating.scores) ||
      Object.values(rating.scores).some(score =>
        !Number.isInteger(score) || score < -3 || score > 5
      ) ||
      (rating.comment !== undefined && (typeof rating.comment !== 'string' || rating.comment.length > 5000))
    )) {
      throw new Error('Pledge ratings have an invalid format.');
    }
    if (key === 'chatMessages' && value.some(message =>
      typeof message.channelId !== 'string' ||
      typeof message.senderId !== 'string' ||
      typeof message.text !== 'string' ||
      message.text.length === 0 ||
      message.text.length > 4000
    )) {
      throw new Error('Chat messages have an invalid format.');
    }
    if (key === 'ideas' && value.some(idea =>
      typeof idea.authorId !== 'string' ||
      typeof idea.title !== 'string' ||
      idea.title.length > 500 ||
      !Number.isInteger(idea.votes) ||
      (idea.voterIds !== undefined &&
        (!Array.isArray(idea.voterIds) || idea.voterIds.some(id => typeof id !== 'string')))
    )) {
      throw new Error('Ideas have an invalid format.');
    }
    return value.map(record => {
      const serialized = JSON.stringify(record);
      if (serialized.length > MAX_TEXT_LENGTH) throw new Error(`${key} contains an oversized record.`);
      return record;
    });
  }
  if (key === 'ideaCategories' || key === 'feedbackCategories') {
    if (!Array.isArray(value) || value.length > 500 || !value.every(item => typeof item === 'string' && item.length <= 100)) {
      throw new Error(`${key} must be a list of short text values.`);
    }
    return [...new Set(value.map(item => item.trim()).filter(Boolean))];
  }
  if (key === 'waterGlassesByUser') {
    if (!isRecord(value) || Object.entries(value).some(([id, count]) =>
      typeof id !== 'string' || !Number.isInteger(count) || count < 0 || count > 10000
    )) {
      throw new Error('Hydration totals have an invalid format.');
    }
    return value;
  }
  if (key === 'collectionPulseReport') {
    if (value !== null && (!isRecord(value) || !Array.isArray(value.branches))) {
      throw new Error('CollectionPulse report has an invalid format.');
    }
    return value;
  }
  if (key === 'facilitiesState') {
    if (!isRecord(value) || !Array.isArray(value.categories) || !Array.isArray(value.facilities)) {
      throw new Error('Facilities data has an invalid format.');
    }
    return value;
  }
  throw new Error('Unsupported workspace data.');
}

const TASK_OWNER_FIELDS = [
  'status',
  'accepted',
  'actualMinutes',
  'remark',
  'handoverAcknowledged',
  'completedAt',
  'subItems'
];
const REC_OWNER_FIELDS = ['status', 'tag', 'remark'];
const ALLOCATION_OWNER_FIELDS = [
  'status',
  'acknowledged',
  'ackAt'
];

function mergeOwnedRecord(key, existing, incoming, userId) {
  const targetId = recordTarget(key, existing);
  if (targetId !== userId) return existing;
  const allowedFields = key === 'tasks'
    ? TASK_OWNER_FIELDS
    : key === 'bankRecs'
      ? REC_OWNER_FIELDS
      : ALLOCATION_OWNER_FIELDS;
  const merged = { ...existing };
  for (const field of allowedFields) {
    if (!Object.hasOwn(incoming, field)) continue;
    const value = incoming[field];
    if (field === 'status') {
      if (key === 'tasks') {
        if (
          value !== existing.status &&
          !(value === 'completed_pending_approval' && ['pending', 'rejected'].includes(existing.status))
        ) continue;
      } else if (key === 'bankRecs') {
        if (!['pending', 'completed'].includes(value)) continue;
      } else if (!['acknowledged', 'completed'].includes(value)) {
        continue;
      }
    }
    if (['accepted', 'handoverAcknowledged', 'acknowledged'].includes(field)) {
      if (typeof value !== 'boolean') continue;
      if (existing[field] === true && value !== true) continue;
    }
    if (field === 'actualMinutes' && (!Number.isFinite(value) || value < 0 || value > 1440)) continue;
    if (field === 'tag' && !RECONCILIATION_TAGS.has(value)) continue;
    if (field === 'remark' && (typeof value !== 'string' || value.length > 5000)) continue;
    if (field === 'ackAt' && value !== null && (typeof value !== 'string' || value.length > 40)) continue;
    if (field === 'subItems' && !Array.isArray(value)) continue;
    merged[field] = value;
  }
  return merged;
}

function mergeRecordCollection(key, previous, incoming, userId, isSuperUser) {
  const records = new Map(previous.map(record => [record.id, record]));
  const existingById = new Map(previous.map(record => [record.id, record]));
  for (const record of incoming) {
    const existing = existingById.get(record.id);
    if (existing) {
      if (JSON.stringify(existing) === JSON.stringify(record)) continue;
      if (key === 'ideas') {
        const oldVoters = Array.isArray(existing.voterIds) ? existing.voterIds : [];
        const nextVoters = Array.isArray(record.voterIds) ? record.voterIds : [];
        const addedVoters = nextVoters.filter(voterId => !oldVoters.includes(voterId));
        const oldFields = { ...existing, voterIds: oldVoters };
        const nextFields = { ...record, voterIds: oldVoters, votes: existing.votes };
        if (
          addedVoters.length === 1 &&
          addedVoters[0] === userId &&
          !oldVoters.includes(userId) &&
          record.votes === existing.votes + 1 &&
          JSON.stringify(oldFields) === JSON.stringify(nextFields)
        ) {
          records.set(record.id, { ...existing, votes: record.votes, voterIds: nextVoters });
        }
        continue;
      }
      const targetId = recordTarget(key, existing);
      if (canManageReportingTarget(userId, targetId, isSuperUser)) {
        records.set(record.id, record);
      } else {
        records.set(record.id, mergeOwnedRecord(key, existing, record, userId));
      }
      continue;
    }
    const targetId = recordTarget(key, record);
    if (
      (key === 'pledgeRatings' && record.fromUserId === userId) ||
      (key === 'chatMessages' && record.senderId === userId && canSeeMessage(record, userId, isSuperUser)) ||
      (key === 'ideas' && record.authorId === userId) ||
      (key === 'feedbacks' && record.authorId === userId) ||
      (key === 'chatGroups' && canCreateGroup(record.id, userId, isSuperUser)) ||
      (['tasks', 'bankRecs', 'allocatedEntries'].includes(key) && canManageReportingTarget(userId, targetId, isSuperUser))
    ) {
      records.set(record.id, key === 'ideas'
        ? { ...record, votes: 1, voterIds: [userId] }
        : record);
    }
  }
  return [...records.values()];
}

export function mergeWorkspaceDataValue(key, previous, incoming, userId, isSuperUser = false) {
  if (RECORD_KEYS.has(key)) {
    return mergeRecordCollection(
      key,
      Array.isArray(previous) ? previous : [],
      incoming,
      userId,
      isSuperUser
    );
  }
  if (key === 'notesByUser') {
    return { ...(isRecord(previous) ? previous : {}), [userId]: incoming[userId] };
  }
  if (key === 'readChatChannels') return incoming;
  if (key === 'waterGlassesByUser') {
    return {
      ...(isRecord(previous) ? previous : {}),
      [userId]: incoming[userId] ?? (previous?.[userId] || 0)
    };
  }
  if (key === 'facilitiesState') {
    if (!isSuperUser && !FACILITIES_EDITOR_IDS.has(userId)) {
      throw new Error('You are not authorized to update Facilities data.');
    }
    return incoming;
  }
  if (key === 'collectionPulseReport') return incoming;
  if (key === 'ideaCategories' || key === 'feedbackCategories') {
    return [...new Set([...(Array.isArray(previous) ? previous : []), ...incoming])];
  }
  return incoming;
}
