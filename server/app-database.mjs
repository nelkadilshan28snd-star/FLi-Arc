import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import {
  canEditFinanceGps,
  canManageMonthEndItems,
  sanitizeMonthEndItems,
  sanitizePettyCashState,
  sanitizeQuickLinks,
  sanitizeWidgetPreferences,
  validateMonthEndTransition
} from '../src/appSecurity.js';
import {
  authorizeAppDataChannel,
  getPusherStatus,
  publishAppDataUpdate
} from './pusher-realtime.mjs';
import {
  isValidIsoDate,
  LEAVE_STATUSES,
  LEAVE_TYPES
} from '../src/features/leave-management/leaveModel.js';
import {
  getInitialAccountPassword,
  validateSuperuserInitialPassword
} from './initial-credentials.mjs';
import {
  filterWorkspaceDataValue,
  mergeWorkspaceDataValue,
  normalizeWorkspaceDataValue,
  WORKSPACE_DATA_KEYS,
  WORKSPACE_SHARED_DATA_KEYS,
  WORKSPACE_USER_DATA_KEYS
} from './workspace-data.mjs';

const SESSION_COOKIE = 'fli_session';
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 5 * 1024 * 1024;
const PASSWORD_MIN_LENGTH = 8;
const APP_DATA_KEYS = new Set([
  'pettyCashState',
  'monthEndItems',
  'financeGpsActivities',
  'financeGpsMonthlyActivities',
  'financeGpsSettings',
  'financeGpsManagerNotes',
  'avatarGenders',
  'quickLinks',
  'dashboardPreferences',
  ...WORKSPACE_DATA_KEYS
]);
const SHARED_APP_DATA_KEYS = new Set([
  'pettyCashState',
  'monthEndItems',
  'financeGpsActivities',
  'financeGpsMonthlyActivities',
  'financeGpsSettings',
  'financeGpsManagerNotes',
  'avatarGenders',
  'quickLinks',
  ...WORKSPACE_SHARED_DATA_KEYS
]);
const ACCOUNTS = [
  { id: 'rangika', empCode: 'FLI-FIN-001', email: 'rangikae@fli.lk' },
  { id: 'mahasen', empCode: 'FLI-FIN-002', email: 'mahasenw@fli.lk' },
  { id: 'kanishka', empCode: 'FLI-FIN-003', email: 'kanishkac@fli.lk' },
  { id: 'hansi', empCode: 'FLI-FIN-004', email: 'thamashah@fli.lk' },
  { id: 'nayomi', empCode: 'FLI-FIN-005', email: 'nayomie@fli.lk' },
  { id: 'dilshan', empCode: 'FLI-FIN-006', email: 'dilshank@fli.lk' },
  { id: 'nikeshala', empCode: 'FLI-FIN-007', email: 'nikeshalac@fli.lk' },
  { id: 'shani', empCode: 'FLI-FIN-008', email: 'shanip@fli.lk' },
  { id: 'dinithi', empCode: 'FLI-FIN-009', email: 'dinithip@fli.lk' },
  { id: 'charuka', empCode: 'FLI-FIN-010', email: 'charukaw@fli.lk' },
  { id: 'gayodya', empCode: 'FLI-FIN-011', email: 'gayodhyaa@fli.lk' },
  { id: 'nelka', empCode: 'FLI-FIN-012', email: 'dilshann@fli.lk' },
  { id: 'dhanushka', empCode: 'FLI-FIN-013', email: 'dhanushkac@fli.lk' }
];

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  response.end(JSON.stringify(value));
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return {
    salt,
    hash: scryptSync(password, salt, 64).toString('hex')
  };
}

function passwordMatches(password, salt, storedHash) {
  const actualHash = scryptSync(password, salt, 64);
  const expectedHash = Buffer.from(storedHash, 'hex');
  return actualHash.length === expectedHash.length && timingSafeEqual(actualHash, expectedHash);
}

function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function parseCookies(request) {
  return Object.fromEntries(
    (request.headers.cookie || '')
      .split(';')
      .map(cookie => cookie.trim())
      .filter(Boolean)
      .map(cookie => {
        const separator = cookie.indexOf('=');
        return separator === -1
          ? [cookie, '']
          : [cookie.slice(0, separator), decodeURIComponent(cookie.slice(separator + 1))];
      })
  );
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers['content-length'] || 0);
  if (declaredLength > MAX_JSON_BYTES) {
    request.resume();
    throw new ApiError(413, 'Request is too large.');
  }

  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_JSON_BYTES) {
      throw new ApiError(413, 'Request is too large.');
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString('utf8');
  if (String(request.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(body));
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON.');
  }
}

function cookieHeader(request, token, maxAge) {
  const secure = request.socket.encrypted || request.headers['x-forwarded-proto'] === 'https';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function normalizeAppDataValue(key, value, userId, isSuperUser = false) {
  if (key === 'pettyCashState') {
    if (userId !== 'dinithi' && !isSuperUser) {
      throw new ApiError(403, 'You are not authorized to access this private data.');
    }
    return sanitizePettyCashState(value);
  }
  if (key === 'monthEndItems') {
    if (!Array.isArray(value)) throw new ApiError(400, 'Month-end data must be a list.');
    return sanitizeMonthEndItems(value);
  }
  if (key === 'financeGpsActivities') {
    if (!Array.isArray(value)) {
      throw new ApiError(400, 'Finance GPS activities must be a list.');
    }
    return value;
  }
  if (key === 'financeGpsMonthlyActivities') {
    const priorities = ['P1', 'P2', 'P3', 'P4'];
    const statuses = ['Not started', 'On track', 'At risk', 'Delayed', 'Completed'];
    const frequencies = ['Daily', 'Weekly', 'Monthly', 'One-off', 'As per LRA schedule'];
    const isNullableNumber = item => item === null || Number.isFinite(item);
    if (!Array.isArray(value) || !value.every(activity =>
      activity &&
      typeof activity.ref === 'string' &&
      priorities.includes(activity.p) &&
      typeof activity.strategy === 'string' &&
      typeof activity.activity === 'string' &&
      typeof activity.owner === 'string' &&
      (activity.ownerDetail === undefined || typeof activity.ownerDetail === 'string') &&
      frequencies.includes(activity.freq) &&
      typeof activity.due === 'string' &&
      typeof activity.kpi === 'string' &&
      typeof activity.evidence === 'string' &&
      Number.isFinite(activity.target) &&
      ['%', 'LKR Mn', 'Count'].includes(activity.unit) &&
      ['latest', 'cumulative', 'average'].includes(activity.calcMode) &&
      ['dec', 'jan', 'feb', 'mar'].every(month => isNullableNumber(activity[month])) &&
      (activity.verified === undefined || typeof activity.verified === 'boolean') &&
      statuses.includes(activity.status)
    )) {
      throw new ApiError(400, 'Finance GPS monthly activities have an invalid shape.');
    }
    return value;
  }
  if (key === 'financeGpsSettings') {
    const priorities = ['P1', 'P2', 'P3', 'P4'];
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      !Array.isArray(value.customEmployees) ||
      !value.customEmployees.every(name => typeof name === 'string') ||
      !value.customStrategies ||
      typeof value.customStrategies !== 'object' ||
      Array.isArray(value.customStrategies) ||
      (value.planVersion !== undefined &&
        value.planVersion !== null &&
        typeof value.planVersion !== 'string') ||
      !priorities.every(priority =>
        Array.isArray(value.customStrategies[priority]) &&
        value.customStrategies[priority].every(strategy => typeof strategy === 'string')
      )
    ) {
      throw new ApiError(400, 'Finance GPS settings have an invalid shape.');
    }
    return value;
  }
  if (key === 'financeGpsManagerNotes') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError(400, 'Finance GPS review notes must be an object.');
    }
    return Object.fromEntries(
      Object.entries(value).filter(([id, note]) =>
        typeof id === 'string' && typeof note === 'string' && note.length <= 5000
      )
    );
  }
  if (key === 'avatarGenders') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError(400, 'Avatar preferences must be an object.');
    }
    const allowed = new Set(['unspecified', 'female', 'male', 'prefer-not-to-say']);
    return Object.fromEntries(
      Object.entries(value).filter(([id, gender]) =>
        typeof id === 'string' && allowed.has(gender)
      )
    );
  }
  if (key === 'quickLinks') {
    try {
      return sanitizeQuickLinks(value);
    } catch (error) {
      throw new ApiError(400, error.message);
    }
  }
  if (key === 'dashboardPreferences') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError(400, 'Dashboard preferences must be an object.');
    }
    return sanitizeWidgetPreferences({ id: userId }, value);
  }
  if (WORKSPACE_DATA_KEYS.has(key)) {
    try {
      return normalizeWorkspaceDataValue(key, value, userId);
    } catch (error) {
      throw new ApiError(400, error.message);
    }
  }
  throw new ApiError(400, 'Unsupported application data.');
}

function validateMonthEndWrite(database, userId, items, initialize) {
  const actor = { id: userId, isSuperUser: userId === 'superuser' };
  if (canManageMonthEndItems(actor)) return;
  const stored = database.prepare(`
    SELECT value_json FROM app_data WHERE scope = 'shared' AND data_key = 'monthEndItems'
  `).get();
  if (!stored || initialize) {
    throw new ApiError(403, 'Only an authorized manager can initialize month-end assignments.');
  }
  const previous = sanitizeMonthEndItems(JSON.parse(stored.value_json));
  const nextById = new Map(items.map(item => [item.id, item]));
  if (nextById.size !== previous.length || previous.length !== items.length) {
    throw new ApiError(403, 'You are not authorized to change month-end assignments.');
  }

  for (const oldItem of previous) {
    const nextItem = nextById.get(oldItem.id);
    if (!nextItem) throw new ApiError(403, 'You are not authorized to remove month-end assignments.');
    if (JSON.stringify(oldItem) === JSON.stringify(nextItem)) continue;
    const assignmentFieldsUnchanged = [
      'id',
      'title',
      'ownerId',
      'assignmentDate',
      'deadlineDate',
      'approverId',
      'dependency'
    ].every(field => oldItem[field] === nextItem[field]);
    const validSubmission = oldItem.ownerId === userId &&
      ['pending', 'rejected'].includes(oldItem.status) &&
      nextItem.status === 'submitted' &&
      assignmentFieldsUnchanged &&
      nextItem.audit.length === oldItem.audit.length + 1 &&
      oldItem.audit.every((entry, index) => JSON.stringify(entry) === JSON.stringify(nextItem.audit[index])) &&
      nextItem.audit.at(-1).actorId === userId &&
      nextItem.audit.at(-1).action === 'Submitted for review' &&
      (oldItem.status !== 'rejected' || !nextItem.rejectionReason);
    try {
      if (!validSubmission) throw new Error('Invalid month-end update');
      validateMonthEndTransition(actor, oldItem, nextItem.status);
    } catch {
      throw new ApiError(403, 'Only the assigned person may submit their duty for review.');
    }
  }
}

function canManageLeave(userId, isSuperUser) {
  return isSuperUser || userId === 'rangika';
}

function getColomboDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function addDaysToIsoDate(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function createNotification(database, { userId, type, title, message, entityType, entityId, createdAt }) {
  database.prepare(`
    INSERT OR IGNORE INTO system_notifications
      (id, user_id, type, title, message, entity_type, entity_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), userId, type, title, message, entityType, entityId, createdAt);
}

function addUpcomingNotifications(database, userId) {
  const today = getColomboDate();
  const lastDay = addDaysToIsoDate(today, 7);
  const now = new Date().toISOString();

  createNotification(database, {
    userId,
    type: 'daily_wellness',
    title: 'Daily hydration & posture reminder',
    message: 'Drink water regularly and take a 5-minute posture break every 90 minutes.',
    entityType: 'wellness',
    entityId: today,
    createdAt: now
  });

  for (const birthday of database.prepare(`
    SELECT id, date_of_birth FROM accounts
    WHERE date_of_birth IS NOT NULL AND is_superuser = 0
  `).all()) {
    const monthDay = birthday.date_of_birth.slice(5);
    let year = Number(today.slice(0, 4));
    let birthdayDate = `${year}-${monthDay}`;
    if (birthdayDate < today) {
      year += 1;
      birthdayDate = `${year}-${monthDay}`;
    }
    if (birthdayDate < today || birthdayDate > lastDay) continue;

    createNotification(database, {
      userId,
      type: 'upcoming_birthday',
      title: 'Upcoming employee birthday',
      message: `A Finance Department birthday is coming up on ${birthdayDate}.`,
      entityType: 'birthday',
      entityId: `${birthday.id}:${year}`,
      createdAt: now
    });
  }

  const upcomingLeaves = database.prepare(`
    SELECT id, employee_id, covering_person_id, manager_id, start_date
    FROM leave_requests
    WHERE status = 'approved' AND start_date BETWEEN ? AND ?
      AND (employee_id = ? OR covering_person_id = ? OR manager_id = ?)
  `).all(today, lastDay, userId, userId, userId);
  for (const leave of upcomingLeaves) {
    createNotification(database, {
      userId,
      type: 'upcoming_leave',
      title: 'Upcoming approved leave',
      message: `An approved department leave begins on ${leave.start_date}.`,
      entityType: 'leave',
      entityId: leave.id,
      createdAt: now
    });
  }

  const upcomingEvents = database.prepare(`
    SELECT id, title, date FROM calendar_events
    WHERE date BETWEEN ? AND ?
      AND (
        (status = 'approved' AND (assigned_to_id = 'everyone' OR assigned_to_id = ?))
        OR created_by_id = ?
      )
  `).all(today, lastDay, userId, userId);
  for (const event of upcomingEvents) {
    createNotification(database, {
      userId,
      type: 'upcoming_calendar_item',
      title: 'Upcoming calendar activity',
      message: `${event.title} is scheduled for ${event.date}.`,
      entityType: 'calendar_event',
      entityId: event.id,
      createdAt: now
    });
  }
}

function getLeaveRequestsForUser(database, userId, isSuperUser) {
  const isManager = canManageLeave(userId, isSuperUser);
  const requests = database.prepare(`
    SELECT leave_requests.* FROM leave_requests
    WHERE employee_id = ? OR submitted_by_id = ? OR covering_person_id = ?
      OR manager_id = ? OR status = 'approved' OR ? = 1
    ORDER BY created_at DESC
  `).all(userId, userId, userId, userId, isManager ? 1 : 0);
  const historyQuery = database.prepare(`
    SELECT actor_id AS actorId, stage, action, comment, created_at AS createdAt
    FROM leave_approval_history WHERE request_id = ? ORDER BY created_at, id
  `);
  return requests.map(request => ({
    id: request.id,
    employeeId: request.employee_id,
    submittedById: request.submitted_by_id,
    coveringPersonId: request.covering_person_id,
    managerId: request.manager_id,
    leaveType: request.leave_type,
    startDate: request.start_date,
    endDate: request.end_date,
    reason: request.reason,
    status: request.status,
    currentApproverId: request.current_approver_id,
    rejectionStage: request.rejection_stage,
    rejectedById: request.rejected_by_id,
    rejectedAt: request.rejected_at,
    coveringApprovedAt: request.covering_approved_at,
    coveringComment: request.covering_comment,
    managerApprovedAt: request.manager_approved_at,
    managerComment: request.manager_comment,
    cancelledAt: request.cancelled_at,
    updatedAt: request.updated_at,
    createdAt: request.created_at,
    history: historyQuery.all(request.id)
  }));
}

function getNotificationItems(database, userId) {
  addUpcomingNotifications(database, userId);
  return database.prepare(`
    SELECT id, type, title, message, entity_type AS entityType,
      entity_id AS entityId, created_at AS createdAt, read_at AS readAt
    FROM system_notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(userId);
}

export async function createAppDatabase(options = {}) {
  const databasePath = path.resolve(options.databasePath || path.join(process.cwd(), 'data', 'pinnacle.sqlite'));
  await mkdir(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = DELETE;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      emp_code TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      must_change_password INTEGER NOT NULL DEFAULT 1,
      is_superuser INTEGER NOT NULL DEFAULT 0,
      date_of_birth TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_reset_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT NOT NULL REFERENCES accounts(id),
      target_user_id TEXT NOT NULL REFERENCES accounts(id),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS app_data (
      scope TEXT NOT NULL,
      data_key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope, data_key)
    );
    CREATE TABLE IF NOT EXISTS leave_requests (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL REFERENCES accounts(id),
      submitted_by_id TEXT NOT NULL REFERENCES accounts(id),
      covering_person_id TEXT NOT NULL REFERENCES accounts(id),
      manager_id TEXT NOT NULL REFERENCES accounts(id),
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending_covering', 'pending_manager', 'approved', 'rejected', 'cancelled')),
      current_approver_id TEXT REFERENCES accounts(id),
      rejection_stage TEXT,
      rejected_by_id TEXT REFERENCES accounts(id),
      rejected_at TEXT,
      covering_approved_at TEXT,
      covering_comment TEXT NOT NULL DEFAULT '',
      manager_approved_at TEXT,
      manager_comment TEXT NOT NULL DEFAULT '',
      cancelled_at TEXT,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS leave_approval_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL REFERENCES leave_requests(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES accounts(id),
      stage TEXT NOT NULL,
      action TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS system_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      UNIQUE (user_id, type, entity_id)
    );
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('reminder', 'task')),
      title TEXT NOT NULL,
      assigned_to_id TEXT NOT NULL,
      created_by_id TEXT NOT NULL REFERENCES accounts(id),
      status TEXT NOT NULL CHECK (status IN ('approved', 'pending')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS leave_employee_dates_idx
      ON leave_requests (employee_id, start_date, end_date, status);
    CREATE INDEX IF NOT EXISTS leave_cover_status_idx
      ON leave_requests (covering_person_id, status);
    CREATE INDEX IF NOT EXISTS leave_manager_status_idx
      ON leave_requests (manager_id, status);
    CREATE INDEX IF NOT EXISTS calendar_events_date_idx
      ON calendar_events (date, status);
    CREATE INDEX IF NOT EXISTS system_notifications_user_created_idx
      ON system_notifications (user_id, created_at DESC);
  `);
  const accountColumns = database.prepare('PRAGMA table_info(accounts)').all().map(column => column.name);
  if (!accountColumns.includes('is_superuser')) {
    database.exec('ALTER TABLE accounts ADD COLUMN is_superuser INTEGER NOT NULL DEFAULT 0');
  }
  if (!accountColumns.includes('date_of_birth')) {
    database.exec('ALTER TABLE accounts ADD COLUMN date_of_birth TEXT');
  }

  const now = new Date().toISOString();
  const initialPassword = getInitialAccountPassword({ override: options.initialPassword });
  const insertAccount = database.prepare(`
    INSERT OR IGNORE INTO accounts
      (id, emp_code, email, password_salt, password_hash, must_change_password, is_superuser, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)
  `);
  const accountExists = database.prepare('SELECT 1 AS found FROM accounts WHERE id = ?');
  for (const account of ACCOUNTS) {
    if (accountExists.get(account.id)) continue;
    const initialCredential = hashPassword(initialPassword);
    insertAccount.run(
      account.id,
      account.empCode,
      account.email,
      initialCredential.salt,
      initialCredential.hash,
      now,
      now
    );
  }
  const superuserInitialPassword = options.superuserInitialPassword || process.env.SUPERUSER_INITIAL_PASSWORD;
  if (superuserInitialPassword) {
    try {
      validateSuperuserInitialPassword(superuserInitialPassword);
    } catch (error) {
      database.close();
      throw error;
    }
    if (!accountExists.get('superuser')) {
      const credential = hashPassword(superuserInitialPassword);
      database.prepare(`
        INSERT INTO accounts
          (id, emp_code, email, password_salt, password_hash, must_change_password, is_superuser, created_at, updated_at)
        VALUES ('superuser', 'FLI-SUPER-001', 'superuser@fli.lk', ?, ?, 1, 1, ?, ?)
      `).run(credential.salt, credential.hash, now, now);
    }
  }
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());

  const loginFailures = new Map();
  const dummyCredential = hashPassword('invalid-login-attempt');

  const getSession = request => {
    const token = parseCookies(request)[SESSION_COOKIE];
    if (!token || token.length > 200) return null;
    const tokenHash = hashSessionToken(token);
    const row = database.prepare(`
      SELECT sessions.token_hash, sessions.expires_at, accounts.id, accounts.must_change_password, accounts.is_superuser
      FROM sessions JOIN accounts ON accounts.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(tokenHash, Date.now());
    if (!row) return null;
    return {
      tokenHash,
      userId: row.id,
      mustChangePassword: Boolean(row.must_change_password),
      isSuperUser: Boolean(row.is_superuser)
    };
  };

  const handleRequest = async (request, response, requestUrl = new URL(request.url || '/', 'http://localhost')) => {
    if (
      !requestUrl.pathname.startsWith('/api/auth/') &&
      requestUrl.pathname !== '/api/leaves' &&
      !requestUrl.pathname.match(/^\/api\/leaves\/[^/]+\/action$/) &&
      requestUrl.pathname !== '/api/calendar-events' &&
      requestUrl.pathname !== '/api/profile' &&
      requestUrl.pathname !== '/api/notifications' &&
      !requestUrl.pathname.match(/^\/api\/notifications\/[^/]+\/read$/) &&
      requestUrl.pathname !== '/api/app-data' &&
      requestUrl.pathname !== '/api/realtime/auth'
    ) {
      return false;
    }

    try {
      const currentSession = getSession(request);
      const passwordChangeAllowedRoutes = new Set([
        '/api/auth/login',
        '/api/auth/session',
        '/api/auth/password',
        '/api/auth/logout'
      ]);
      if (
        currentSession?.mustChangePassword &&
        !passwordChangeAllowedRoutes.has(requestUrl.pathname)
      ) {
        jsonResponse(response, 403, { error: 'Change your password before using this application feature.' });
        return true;
      }

      if (requestUrl.pathname === '/api/realtime/auth' && request.method === 'POST') {
        if (!currentSession) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        try {
          const authorization = authorizeAppDataChannel(body.socket_id, body.channel_name);
          jsonResponse(response, 200, authorization);
        } catch (error) {
          if (Number.isInteger(error?.status)) {
            jsonResponse(response, error.status, { error: error.message });
            return true;
          }
          throw error;
        }
        return true;
      }

      if (requestUrl.pathname === '/api/auth/login' && request.method === 'POST') {
        const address = request.socket.remoteAddress || 'unknown';
        const failures = loginFailures.get(address);
        if (failures && failures.count >= 8 && failures.until > Date.now()) {
          jsonResponse(response, 429, { error: 'Too many sign-in attempts. Try again later.' });
          return true;
        }

        const body = await readJsonBody(request);
        const identifier = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (!identifier || Array.from(password).length > 128) {
          jsonResponse(response, 401, { error: 'Invalid employee ID or password.' });
          return true;
        }
        const account = database.prepare(`
          SELECT id, password_salt, password_hash, must_change_password, is_superuser
          FROM accounts
          WHERE lower(id) = ? OR lower(emp_code) = ? OR lower(email) = ?
        `).get(identifier, identifier, identifier);
        const matches = account
          ? passwordMatches(password, account.password_salt, account.password_hash)
          : passwordMatches(password, dummyCredential.salt, dummyCredential.hash);
        if (!account || !matches) {
          const next = failures && failures.until > Date.now()
            ? { count: failures.count + 1, until: failures.until }
            : { count: 1, until: Date.now() + 15 * 60 * 1000 };
          loginFailures.set(address, next);
          jsonResponse(response, 401, { error: 'Invalid employee ID or password.' });
          return true;
        }

        loginFailures.delete(address);
        const token = randomBytes(32).toString('base64url');
        const expiresAt = Date.now() + SESSION_DURATION_MS;
        database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
          .run(hashSessionToken(token), account.id, expiresAt, new Date().toISOString());
        jsonResponse(response, 200, {
          userId: account.id,
          mustChangePassword: Boolean(account.must_change_password),
          isSuperUser: Boolean(account.is_superuser)
        }, { 'Set-Cookie': cookieHeader(request, token, SESSION_DURATION_MS / 1000) });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/session' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' }, {
            'Set-Cookie': cookieHeader(request, '', 0)
          });
          return true;
        }
        jsonResponse(response, 200, {
          userId: session.userId,
          mustChangePassword: session.mustChangePassword,
          isSuperUser: session.isSuperUser
        });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/password' && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Your sign-in has expired. Sign in again.' });
          return true;
        }
        const body = await readJsonBody(request);
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        const account = database.prepare('SELECT password_salt, password_hash FROM accounts WHERE id = ?')
          .get(session.userId);
        if (!passwordMatches(currentPassword, account.password_salt, account.password_hash)) {
          jsonResponse(response, 400, { error: 'Current password is incorrect.' });
          return true;
        }
        const passwordLength = Array.from(newPassword).length;
        if (passwordLength < PASSWORD_MIN_LENGTH || passwordLength > 128) {
          jsonResponse(response, 400, { error: 'Choose a password between 8 and 128 characters.' });
          return true;
        }
        if (newPassword === currentPassword) {
          jsonResponse(response, 400, { error: 'Your new password must be different from the current password.' });
          return true;
        }
        const credential = hashPassword(newPassword);
        database.prepare(`
          UPDATE accounts
          SET password_salt = ?, password_hash = ?, must_change_password = 0, updated_at = ?
          WHERE id = ?
        `).run(credential.salt, credential.hash, new Date().toISOString(), session.userId);
        database.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?')
          .run(session.userId, session.tokenHash);
        jsonResponse(response, 200, { changed: true, mustChangePassword: false });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/logout' && request.method === 'POST') {
        const session = getSession(request);
        if (session) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
        jsonResponse(response, 200, { signedOut: true }, { 'Set-Cookie': cookieHeader(request, '', 0) });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/admin-reset-password' && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        if (!session.isSuperUser) {
          jsonResponse(response, 403, { error: 'Only the Super User can reset employee passwords.' });
          return true;
        }
        const body = await readJsonBody(request);
        const targetUserId = typeof body.userId === 'string' ? body.userId : '';
        const newPassword = typeof body.temporaryPassword === 'string' ? body.temporaryPassword : '';
        if (!targetUserId || targetUserId === 'superuser') {
          jsonResponse(response, 400, { error: 'Choose a valid employee account to reset.' });
          return true;
        }
        const passwordLength = Array.from(newPassword).length;
        if (passwordLength < PASSWORD_MIN_LENGTH || passwordLength > 128) {
          jsonResponse(response, 400, { error: 'Temporary passwords must be between 8 and 128 characters.' });
          return true;
        }
        const target = database.prepare('SELECT id FROM accounts WHERE id = ? AND is_superuser = 0')
          .get(targetUserId);
        if (!target) {
          jsonResponse(response, 404, { error: 'Employee account not found.' });
          return true;
        }
        const credential = hashPassword(newPassword);
        const resetAt = new Date().toISOString();
        database.prepare(`
          UPDATE accounts
          SET password_salt = ?, password_hash = ?, must_change_password = 1, updated_at = ?
          WHERE id = ?
        `).run(credential.salt, credential.hash, resetAt, targetUserId);
        database.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
        database.prepare(`
          INSERT INTO password_reset_audit (actor_id, target_user_id, created_at)
          VALUES (?, ?, ?)
        `).run(session.userId, targetUserId, resetAt);
        jsonResponse(response, 200, { reset: true, mustChangePassword: true });
        return true;
      }

      if (requestUrl.pathname === '/api/leaves' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        jsonResponse(response, 200, {
          requests: getLeaveRequestsForUser(database, session.userId, session.isSuperUser)
        });
        return true;
      }

      if (requestUrl.pathname === '/api/leaves' && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        const isManager = canManageLeave(session.userId, session.isSuperUser);
        const employeeId = typeof body.employeeId === 'string' ? body.employeeId : session.userId;
        const coveringPersonId = typeof body.coveringPersonId === 'string' ? body.coveringPersonId : '';
        const leaveType = typeof body.leaveType === 'string' ? body.leaveType : '';
        const startDate = typeof body.startDate === 'string' ? body.startDate : '';
        const endDate = typeof body.endDate === 'string' ? body.endDate : '';
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        const employeeExists = ACCOUNTS.some(account => account.id === employeeId);
        const coveringPersonExists = ACCOUNTS.some(account => account.id === coveringPersonId);
        if (!employeeExists || (!isManager && employeeId !== session.userId)) {
          jsonResponse(response, 403, { error: 'You are not authorized to request leave for this employee.' });
          return true;
        }
        if (!coveringPersonExists || coveringPersonId === employeeId) {
          jsonResponse(response, 400, { error: 'Choose a different Finance Department member as the covering person.' });
          return true;
        }
        if (!LEAVE_TYPES.includes(leaveType)) {
          jsonResponse(response, 400, { error: 'Choose a valid leave type.' });
          return true;
        }
        if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
          jsonResponse(response, 400, { error: 'Enter a valid leave start and end date.' });
          return true;
        }
        if (startDate < getColomboDate()) {
          jsonResponse(response, 400, { error: 'Leave requests must start today or on a future date.' });
          return true;
        }
        if (!reason || reason.length > 1000) {
          jsonResponse(response, 400, { error: 'Enter a leave reason of up to 1,000 characters.' });
          return true;
        }

        const duplicate = database.prepare(`
          SELECT id FROM leave_requests
          WHERE employee_id = ? AND status IN (?, ?, ?)
            AND start_date <= ? AND end_date >= ?
          LIMIT 1
        `).get(
          employeeId,
          LEAVE_STATUSES.PENDING_COVERING,
          LEAVE_STATUSES.PENDING_MANAGER,
          LEAVE_STATUSES.APPROVED,
          endDate,
          startDate
        );
        if (duplicate) {
          jsonResponse(response, 409, { error: 'This employee already has a pending or approved leave request overlapping those dates.' });
          return true;
        }

        const id = `leave-${randomUUID()}`;
        const now = new Date().toISOString();
        const managerId = 'rangika';
        database.exec('BEGIN IMMEDIATE TRANSACTION');
        try {
          database.prepare(`
            INSERT INTO leave_requests
              (id, employee_id, submitted_by_id, covering_person_id, manager_id,
                leave_type, start_date, end_date, reason, status, current_approver_id,
                updated_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            id,
            employeeId,
            session.userId,
            coveringPersonId,
            managerId,
            leaveType,
            startDate,
            endDate,
            reason,
            LEAVE_STATUSES.PENDING_COVERING,
            coveringPersonId,
            now,
            now
          );
          database.prepare(`
            INSERT INTO leave_approval_history (request_id, actor_id, stage, action, comment, created_at)
            VALUES (?, ?, ?, 'submitted', '', ?)
          `).run(id, session.userId, isManager && employeeId !== session.userId ? 'manager_request' : 'employee_request', now);
          createNotification(database, {
            userId: coveringPersonId,
            type: 'covering_approval_required',
            title: 'Leave request needs your review',
            message: `A ${leaveType.toLowerCase()} leave request for ${startDate} to ${endDate} is awaiting your approval.`,
            entityType: 'leave',
            entityId: id,
            createdAt: now
          });
          createNotification(database, {
            userId: employeeId,
            type: 'leave_request_submitted',
            title: 'Leave request submitted',
            message: `Your ${leaveType.toLowerCase()} leave request is awaiting covering person approval.`,
            entityType: 'leave',
            entityId: id,
            createdAt: now
          });
          if (employeeId !== session.userId) {
            createNotification(database, {
              userId: employeeId,
              type: 'manager_assigned_leave',
              title: 'Leave request submitted on your behalf',
              message: `A ${leaveType.toLowerCase()} leave request for ${startDate} to ${endDate} was submitted for you.`,
              entityType: 'leave',
              entityId: id,
              createdAt: now
            });
          }
          database.exec('COMMIT');
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }

        const realtime = await publishAppDataUpdate({
          key: 'leaveCalendar',
          actorId: session.userId,
          updatedAt: now
        });
        jsonResponse(response, 201, {
          request: getLeaveRequestsForUser(database, session.userId, session.isSuperUser)
            .find(requestItem => requestItem.id === id),
          realtime
        });
        return true;
      }

      const leaveActionMatch = requestUrl.pathname.match(/^\/api\/leaves\/([^/]+)\/action$/);
      if (leaveActionMatch && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        const action = typeof body.action === 'string' ? body.action : '';
        const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
        if (!['approve', 'reject', 'cancel'].includes(action) || comment.length > 1000) {
          jsonResponse(response, 400, { error: 'Choose a valid action and a comment of up to 1,000 characters.' });
          return true;
        }
        if (action === 'reject' && !comment) {
          jsonResponse(response, 400, { error: 'Enter a rejection reason.' });
          return true;
        }
        const id = decodeURIComponent(leaveActionMatch[1]);
        const requestRow = database.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
        if (!requestRow) {
          jsonResponse(response, 404, { error: 'Leave request not found.' });
          return true;
        }
        const now = new Date().toISOString();
        let nextStatus = requestRow.status;
        let nextApproverId = requestRow.current_approver_id;
        let historyStage = '';
        let historyAction = '';
        if (action === 'cancel') {
          if (
            requestRow.employee_id !== session.userId ||
            ![LEAVE_STATUSES.PENDING_COVERING, LEAVE_STATUSES.PENDING_MANAGER].includes(requestRow.status)
          ) {
            jsonResponse(response, 403, { error: 'Only the employee may cancel their own pending leave request.' });
            return true;
          }
          nextStatus = LEAVE_STATUSES.CANCELLED;
          nextApproverId = null;
          historyStage = requestRow.status;
          historyAction = 'cancelled';
        } else if (requestRow.status === LEAVE_STATUSES.PENDING_COVERING) {
          if (requestRow.covering_person_id !== session.userId) {
            jsonResponse(response, 403, { error: 'Only the nominated covering person may review this request.' });
            return true;
          }
          historyStage = 'covering_person';
          if (action === 'approve') {
            nextStatus = LEAVE_STATUSES.PENDING_MANAGER;
            nextApproverId = requestRow.manager_id;
            historyAction = 'approved';
          } else {
            nextStatus = LEAVE_STATUSES.REJECTED;
            nextApproverId = null;
            historyAction = 'rejected';
          }
        } else if (requestRow.status === LEAVE_STATUSES.PENDING_MANAGER) {
          if (!canManageLeave(session.userId, session.isSuperUser)) {
            jsonResponse(response, 403, { error: 'Only the Finance Manager may make the final leave decision.' });
            return true;
          }
          historyStage = 'manager';
          if (action === 'approve') {
            nextStatus = LEAVE_STATUSES.APPROVED;
            nextApproverId = null;
            historyAction = 'approved';
          } else {
            nextStatus = LEAVE_STATUSES.REJECTED;
            nextApproverId = null;
            historyAction = 'rejected';
          }
        } else {
          jsonResponse(response, 409, { error: 'This leave request is no longer awaiting an action.' });
          return true;
        }

        const rejectionStage = action === 'reject' ? historyStage : requestRow.rejection_stage;
        database.exec('BEGIN IMMEDIATE TRANSACTION');
        try {
          database.prepare(`
            UPDATE leave_requests
            SET status = ?, current_approver_id = ?, rejection_stage = ?,
              rejected_by_id = ?, rejected_at = ?,
              covering_approved_at = CASE WHEN ? = 'covering_person' AND ? = 'approve' THEN ? ELSE covering_approved_at END,
              covering_comment = CASE WHEN ? = 'covering_person' THEN ? ELSE covering_comment END,
              manager_approved_at = CASE WHEN ? = 'manager' AND ? = 'approve' THEN ? ELSE manager_approved_at END,
              manager_comment = CASE WHEN ? = 'manager' THEN ? ELSE manager_comment END,
              cancelled_at = CASE WHEN ? = 'cancel' THEN ? ELSE cancelled_at END,
              updated_at = ?
            WHERE id = ?
          `).run(
            nextStatus,
            nextApproverId,
            rejectionStage,
            action === 'reject' ? session.userId : requestRow.rejected_by_id,
            action === 'reject' ? now : requestRow.rejected_at,
            historyStage,
            action,
            now,
            historyStage,
            historyStage === 'covering_person' ? comment : requestRow.covering_comment,
            historyStage,
            action,
            now,
            historyStage,
            historyStage === 'manager' ? comment : requestRow.manager_comment,
            action,
            now,
            now,
            id
          );
          database.prepare(`
            INSERT INTO leave_approval_history (request_id, actor_id, stage, action, comment, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(id, session.userId, historyStage, historyAction, comment, now);

          if (historyStage === 'covering_person' && action === 'approve') {
            createNotification(database, {
              userId: requestRow.manager_id,
              type: 'manager_approval_required',
              title: 'Leave request needs final approval',
              message: `A ${requestRow.leave_type.toLowerCase()} leave request for ${requestRow.start_date} to ${requestRow.end_date} has been approved by the covering person.`,
              entityType: 'leave',
              entityId: id,
              createdAt: now
            });
            createNotification(database, {
              userId: requestRow.employee_id,
              type: 'covering_person_approved',
              title: 'Covering person approved your leave',
              message: 'Your request has moved to the Manager for final approval.',
              entityType: 'leave',
              entityId: id,
              createdAt: now
            });
          } else if (action === 'reject') {
            createNotification(database, {
              userId: requestRow.employee_id,
              type: `${historyStage}_rejected`,
              title: 'Leave request rejected',
              message: comment || `Your leave request was rejected at the ${historyStage.replace('_', ' ')} stage.`,
              entityType: 'leave',
              entityId: id,
              createdAt: now
            });
          } else if (historyStage === 'manager' && action === 'approve') {
            for (const userId of new Set([
              requestRow.employee_id,
              requestRow.submitted_by_id,
              requestRow.covering_person_id
            ])) {
              createNotification(database, {
                userId,
                type: 'leave_approved',
                title: 'Leave approved',
                message: `${requestRow.leave_type} leave from ${requestRow.start_date} to ${requestRow.end_date} is approved and visible on the department calendar.`,
                entityType: 'leave',
                entityId: id,
                createdAt: now
              });
            }
          } else if (action === 'cancel') {
            createNotification(database, {
              userId: requestRow.covering_person_id,
              type: 'leave_cancelled',
              title: 'Leave request cancelled',
              message: `The leave request for ${requestRow.start_date} to ${requestRow.end_date} was cancelled by the employee.`,
              entityType: 'leave',
              entityId: id,
              createdAt: now
            });
          }
          database.exec('COMMIT');
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }

        const realtime = await publishAppDataUpdate({
          key: 'leaveCalendar',
          actorId: session.userId,
          updatedAt: now
        });
        jsonResponse(response, 200, {
          request: getLeaveRequestsForUser(database, session.userId, session.isSuperUser)
            .find(requestItem => requestItem.id === id),
          realtime
        });
        return true;
      }

      if (requestUrl.pathname === '/api/calendar-events' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const isManager = canManageLeave(session.userId, session.isSuperUser);
        const events = database.prepare(`
          SELECT id, date, type, title, assigned_to_id AS assignedToId,
            created_by_id AS createdById, status
          FROM calendar_events
          WHERE assigned_to_id = 'everyone' OR assigned_to_id = ? OR created_by_id = ? OR ? = 1
          ORDER BY date, created_at
        `).all(session.userId, session.userId, isManager ? 1 : 0);
        jsonResponse(response, 200, { events });
        return true;
      }

      if (requestUrl.pathname === '/api/calendar-events' && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        const date = typeof body.date === 'string' ? body.date : '';
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        const type = typeof body.type === 'string' ? body.type : '';
        const assignedToId = typeof body.assignedToId === 'string' ? body.assignedToId : session.userId;
        const isManager = canManageLeave(session.userId, session.isSuperUser);
        if (!isValidIsoDate(date) || date < getColomboDate()) {
          jsonResponse(response, 400, { error: 'Choose a valid current or future calendar date.' });
          return true;
        }
        if (!['reminder', 'task'].includes(type)) {
          jsonResponse(response, 400, { error: 'Choose Reminder or Task.' });
          return true;
        }
        if (!title || title.length > 160) {
          jsonResponse(response, 400, { error: 'Enter a title of up to 160 characters.' });
          return true;
        }
        if (assignedToId !== session.userId && !isManager) {
          jsonResponse(response, 403, { error: 'Only the Finance Manager can assign calendar items to other people or the whole team.' });
          return true;
        }
        if (assignedToId !== 'everyone' && !ACCOUNTS.some(account => account.id === assignedToId)) {
          jsonResponse(response, 400, { error: 'Choose a valid Finance Department assignee.' });
          return true;
        }
        const id = `event-${randomUUID()}`;
        const now = new Date().toISOString();
        database.prepare(`
          INSERT INTO calendar_events
            (id, date, type, title, assigned_to_id, created_by_id, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'approved', ?)
        `).run(id, date, type, title, assignedToId, session.userId, now);
        const recipients = assignedToId === 'everyone'
          ? ACCOUNTS.map(account => account.id)
          : [assignedToId];
        for (const userId of new Set([...recipients, session.userId])) {
          createNotification(database, {
            userId,
            type: 'calendar_activity_added',
            title: type === 'task' ? 'Calendar task added' : 'Calendar reminder added',
            message: `${title} is scheduled for ${date}.`,
            entityType: 'calendar_event',
            entityId: id,
            createdAt: now
          });
        }
        const realtime = await publishAppDataUpdate({
          key: 'leaveCalendar',
          actorId: session.userId,
          updatedAt: now
        });
        jsonResponse(response, 201, {
          event: {
            id,
            date,
            type,
            title,
            assignedToId,
            createdById: session.userId,
            status: 'approved'
          },
          realtime
        });
        return true;
      }

      if (requestUrl.pathname === '/api/profile' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const profile = database.prepare('SELECT date_of_birth FROM accounts WHERE id = ?').get(session.userId);
        const birthdays = database.prepare(`
          SELECT id AS userId, substr(date_of_birth, 6, 5) AS monthDay
          FROM accounts
          WHERE date_of_birth IS NOT NULL AND is_superuser = 0
        `).all();
        jsonResponse(response, 200, {
          dateOfBirth: profile?.date_of_birth || '',
          birthdays
        });
        return true;
      }

      if (requestUrl.pathname === '/api/profile' && request.method === 'PUT') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        const dateOfBirth = typeof body.dateOfBirth === 'string' ? body.dateOfBirth.trim() : '';
        if (
          dateOfBirth &&
          (!isValidIsoDate(dateOfBirth) || dateOfBirth > getColomboDate() || dateOfBirth < '1900-01-01')
        ) {
          jsonResponse(response, 400, { error: 'Enter a valid date of birth that is not in the future.' });
          return true;
        }
        const now = new Date().toISOString();
        database.prepare('UPDATE accounts SET date_of_birth = ?, updated_at = ? WHERE id = ?')
          .run(dateOfBirth || null, now, session.userId);
        const realtime = await publishAppDataUpdate({
          key: 'leaveCalendar',
          actorId: session.userId,
          updatedAt: now
        });
        jsonResponse(response, 200, { dateOfBirth, realtime });
        return true;
      }

      if (requestUrl.pathname === '/api/notifications' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        jsonResponse(response, 200, { notifications: getNotificationItems(database, session.userId) });
        return true;
      }

      if (requestUrl.pathname === '/api/notifications' && request.method === 'POST') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        const type = typeof body.type === 'string' ? body.type : '';
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        const message = typeof body.message === 'string' ? body.message.trim() : '';
        const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
        if (!['job_started', 'job_ended'].includes(type)) {
          jsonResponse(response, 400, { error: 'Choose a valid job notification type.' });
          return true;
        }
        if (!title || title.length > 120 || !message || message.length > 500 || !entityId || entityId.length > 180) {
          jsonResponse(response, 400, { error: 'Enter a title, message and event ID within the allowed lengths.' });
          return true;
        }
        const now = new Date().toISOString();
        createNotification(database, {
          userId: session.userId,
          type,
          title,
          message,
          entityType: 'job',
          entityId,
          createdAt: now
        });
        const notification = database.prepare(`
          SELECT id, type, title, message, entity_type AS entityType,
            entity_id AS entityId, created_at AS createdAt, read_at AS readAt
          FROM system_notifications
          WHERE user_id = ? AND type = ? AND entity_id = ?
        `).get(session.userId, type, entityId);
        const realtime = await publishAppDataUpdate({
          key: 'notifications',
          actorId: session.userId,
          updatedAt: now
        });
        jsonResponse(response, 201, { notification, realtime });
        return true;
      }

      const notificationReadMatch = requestUrl.pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
      if (notificationReadMatch && request.method === 'PATCH') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const notificationId = decodeURIComponent(notificationReadMatch[1]);
        const result = database.prepare(`
          UPDATE system_notifications SET read_at = ?
          WHERE id = ? AND user_id = ? AND read_at IS NULL
        `).run(new Date().toISOString(), notificationId, session.userId);
        if (!result.changes) {
          const exists = database.prepare('SELECT id FROM system_notifications WHERE id = ? AND user_id = ?')
            .get(notificationId, session.userId);
          if (!exists) {
            jsonResponse(response, 404, { error: 'Notification not found.' });
            return true;
          }
        }
        jsonResponse(response, 200, { markedRead: true });
        return true;
      }

      if (requestUrl.pathname === '/api/app-data' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const requestedKey = requestUrl.searchParams.get('key');
        if (requestedKey && !APP_DATA_KEYS.has(requestedKey)) {
          jsonResponse(response, 400, { error: 'Application data key is invalid.' });
          return true;
        }
        const rows = requestedKey
          ? database.prepare(`
            SELECT data_key, value_json FROM app_data
            WHERE (scope = 'shared' OR scope = ?) AND data_key = ?
          `).all(session.userId, requestedKey)
          : database.prepare(`
            SELECT data_key, value_json FROM app_data
            WHERE (scope = 'shared' OR scope = ?) AND data_key != 'facilitiesState'
          `).all(session.userId);
        const values = {};
        for (const row of rows) {
          if (row.data_key === 'pettyCashState' && session.userId !== 'dinithi' && !session.isSuperUser) continue;
          const value = JSON.parse(row.value_json);
          values[row.data_key] = WORKSPACE_DATA_KEYS.has(row.data_key)
            ? filterWorkspaceDataValue(row.data_key, value, session.userId, session.isSuperUser)
            : value;
        }
        jsonResponse(response, 200, { values, realtime: getPusherStatus() });
        return true;
      }

      if (requestUrl.pathname === '/api/app-data' && request.method === 'PUT') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const body = await readJsonBody(request);
        if (typeof body.key !== 'string' || !APP_DATA_KEYS.has(body.key) || !Object.hasOwn(body, 'value')) {
          jsonResponse(response, 400, { error: 'Application data key or value is invalid.' });
          return true;
        }
        if (body.key === 'pettyCashState' && session.userId !== 'dinithi' && !session.isSuperUser) {
          jsonResponse(response, 403, { error: 'You are not authorized to update this private data.' });
          return true;
        }
        if (
          ['financeGpsActivities', 'financeGpsMonthlyActivities', 'financeGpsSettings', 'financeGpsManagerNotes'].includes(body.key) &&
          !canEditFinanceGps({ id: session.userId, isSuperUser: session.isSuperUser })
        ) {
          jsonResponse(response, 403, { error: 'You are not authorized to update Finance GPS data.' });
          return true;
        }
        const updatedAt = new Date().toISOString();
        if (
          (body.key === 'dashboardPreferences' || WORKSPACE_USER_DATA_KEYS.has(body.key)) &&
          !SHARED_APP_DATA_KEYS.has(body.key)
        ) {
          const sanitized = normalizeAppDataValue(body.key, body.value, session.userId, session.isSuperUser);
          const query = body.initialize
            ? `INSERT OR IGNORE INTO app_data (scope, data_key, value_json, updated_at) VALUES (?, ?, ?, ?)`
            : `INSERT INTO app_data (scope, data_key, value_json, updated_at) VALUES (?, ?, ?, ?)
               ON CONFLICT(scope, data_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`;
          database.prepare(query).run(session.userId, body.key, JSON.stringify(sanitized), updatedAt);
        } else {
          if (!SHARED_APP_DATA_KEYS.has(body.key)) {
            jsonResponse(response, 400, { error: 'Application data key is invalid.' });
            return true;
          }
          const sanitized = normalizeAppDataValue(body.key, body.value, session.userId, session.isSuperUser);
          if (body.key === 'monthEndItems') {
            validateMonthEndWrite(database, session.userId, sanitized, Boolean(body.initialize));
          }
          let storedValue = sanitized;
          if (WORKSPACE_SHARED_DATA_KEYS.has(body.key)) {
            const previous = database.prepare(`
              SELECT value_json FROM app_data WHERE scope = 'shared' AND data_key = ?
            `).get(body.key);
            try {
              storedValue = mergeWorkspaceDataValue(
                body.key,
                previous ? JSON.parse(previous.value_json) : [],
                sanitized,
                session.userId,
                session.isSuperUser
              );
            } catch (error) {
              throw new ApiError(403, error.message);
            }
          }
          if (body.key === 'avatarGenders') {
            const previous = database.prepare(`
              SELECT value_json FROM app_data WHERE scope = 'shared' AND data_key = 'avatarGenders'
            `).get();
            const priorGenders = previous ? JSON.parse(previous.value_json) : {};
            storedValue = {
              ...Object.fromEntries(ACCOUNTS.map(account => [account.id, 'unspecified'])),
              ...priorGenders,
              [session.userId]: sanitized[session.userId] || priorGenders[session.userId] || 'unspecified'
            };
          }
          const query = body.initialize
            ? `INSERT OR IGNORE INTO app_data (scope, data_key, value_json, updated_at) VALUES ('shared', ?, ?, ?)`
            : `INSERT INTO app_data (scope, data_key, value_json, updated_at) VALUES ('shared', ?, ?, ?)
               ON CONFLICT(scope, data_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`;
          database.prepare(query).run(body.key, JSON.stringify(storedValue), updatedAt);
        }
        const realtime = SHARED_APP_DATA_KEYS.has(body.key)
          ? await publishAppDataUpdate({
            key: body.key,
            actorId: session.userId,
            updatedAt
          })
          : { status: 'not_applicable' };
        jsonResponse(response, 200, { saved: true, realtime });
        return true;
      }

      jsonResponse(response, 404, { error: 'Not found.' });
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status >= 500) {
          console.error('Application database request failed:', error);
          jsonResponse(response, error.status, {
            error: 'The server could not complete your request. Please try again later.'
          });
          return true;
        }
        jsonResponse(response, error.status, { error: error.message });
        return true;
      }
      console.error('Application database request failed:', error);
      jsonResponse(response, 500, {
        error: 'The server could not complete your request. Please try again later.'
      });
      return true;
    }
  };

  return {
    databasePath,
    handleRequest,
    close() {
      database.close();
    }
  };
}
