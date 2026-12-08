import { neon } from '@neondatabase/serverless';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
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

const databases = new Map();

function getDatabaseConnection() {
  const connectionString = process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING;
  if (!connectionString) {
    throw new ApiError(
      503,
      'Persistent login storage is not configured. Connect a Neon Postgres database in Vercel Storage and redeploy.'
    );
  }
  if (!databases.has(connectionString)) {
    databases.set(connectionString, {
      sql: neon(connectionString),
      initialization: null
    });
  }
  return databases.get(connectionString);
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return {
    salt,
    hash: scryptSync(password, salt, 64).toString('hex')
  };
}

const DUMMY_CREDENTIAL = hashPassword('invalid-login-attempt');

function passwordMatches(password, salt, storedHash) {
  const actualHash = scryptSync(password, salt, 64);
  const expectedHash = Buffer.from(storedHash, 'hex');
  return actualHash.length === expectedHash.length && timingSafeEqual(actualHash, expectedHash);
}

function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function hashAttemptKey(value) {
  return createHash('sha256').update(value).digest('hex');
}

function parseCookies(request) {
  const cookies = {};
  for (const cookie of String(request.headers.cookie || '').split(';')) {
    const separator = cookie.indexOf('=');
    if (separator === -1) continue;
    try {
      cookies[cookie.slice(0, separator).trim()] = decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      continue;
    }
  }
  return cookies;
}

function cookieHeader(request, token, maxAge) {
  const forwardedProto = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = forwardedProto === 'https' || process.env.VERCEL === '1';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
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

function requestBody(request) {
  if (request.body && typeof request.body === 'object' && !Array.isArray(request.body)) {
    if (Buffer.byteLength(JSON.stringify(request.body), 'utf8') > MAX_JSON_BYTES) {
      throw new ApiError(413, 'Request is too large.');
    }
    return request.body;
  }
  if (typeof request.body === 'string') {
    if (Buffer.byteLength(request.body, 'utf8') > MAX_JSON_BYTES) {
      throw new ApiError(413, 'Request is too large.');
    }
    if (String(request.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(request.body));
    }
    try {
      return JSON.parse(request.body || '{}');
    } catch {
      throw new ApiError(400, 'Request body must be valid JSON.');
    }
  }
  return {};
}

async function initializeDatabase(connection) {
  const { sql } = connection;
  await sql`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      emp_code TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
      is_superuser BOOLEAN NOT NULL DEFAULT FALSE,
      date_of_birth TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  await sql`
    ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS is_superuser BOOLEAN NOT NULL DEFAULT FALSE
  `;
  await sql`
    ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS date_of_birth TEXT
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL,
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS password_reset_audit (
      id BIGSERIAL PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES accounts(id),
      target_user_id TEXT NOT NULL REFERENCES accounts(id),
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS app_data (
      scope TEXT NOT NULL,
      data_key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope, data_key)
    )
  `;
  await sql`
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
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS leave_approval_history (
      id BIGSERIAL PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES leave_requests(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES accounts(id),
      stage TEXT NOT NULL,
      action TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )
  `;
  await sql`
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
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('reminder', 'task')),
      title TEXT NOT NULL,
      assigned_to_id TEXT NOT NULL,
      created_by_id TEXT NOT NULL REFERENCES accounts(id),
      status TEXT NOT NULL CHECK (status IN ('approved', 'pending')),
      created_at TEXT NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS leave_employee_dates_idx ON leave_requests (employee_id, start_date, end_date, status)`;
  await sql`CREATE INDEX IF NOT EXISTS leave_cover_status_idx ON leave_requests (covering_person_id, status)`;
  await sql`CREATE INDEX IF NOT EXISTS leave_manager_status_idx ON leave_requests (manager_id, status)`;
  await sql`CREATE INDEX IF NOT EXISTS calendar_events_date_idx ON calendar_events (date, status)`;
  await sql`CREATE INDEX IF NOT EXISTS system_notifications_user_created_idx ON system_notifications (user_id, created_at DESC)`;
  await sql`
    CREATE TABLE IF NOT EXISTS login_attempts (
      attempt_key TEXT NOT NULL,
      attempted_at BIGINT NOT NULL
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS login_attempts_window_idx
    ON login_attempts (attempt_key, attempted_at)
  `;

  const now = new Date().toISOString();
  let initialPassword;
  try {
    initialPassword = getInitialAccountPassword();
  } catch (error) {
    throw new ApiError(503, error.message);
  }
  const parameters = [];
  const values = ACCOUNTS.map((account, index) => {
    const credential = hashPassword(initialPassword);
    const offset = index * 6;
    parameters.push(account.id, account.empCode, account.email, credential.salt, credential.hash, now);
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, TRUE, FALSE, $${offset + 6}, $${offset + 6})`;
  });
  await sql.query(
    `INSERT INTO accounts
      (id, emp_code, email, password_salt, password_hash, must_change_password, is_superuser, created_at, updated_at)
     VALUES ${values.join(', ')}
     ON CONFLICT (id) DO NOTHING`,
    parameters
  );

  const superuserInitialPassword = process.env.SUPERUSER_INITIAL_PASSWORD;
  if (superuserInitialPassword) {
    try {
      validateSuperuserInitialPassword(superuserInitialPassword);
    } catch (error) {
      throw new ApiError(503, error.message);
    }
    const credential = hashPassword(superuserInitialPassword);
    await sql`
      INSERT INTO accounts
        (id, emp_code, email, password_salt, password_hash, must_change_password, is_superuser, created_at, updated_at)
      VALUES ('superuser', 'FLI-SUPER-001', 'superuser@fli.lk', ${credential.salt}, ${credential.hash}, TRUE, TRUE, ${now}, ${now})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  await sql`DELETE FROM sessions WHERE expires_at <= ${Date.now()}`;
}

async function databaseForRequest() {
  const connection = getDatabaseConnection();
  if (!connection.initialization) {
    connection.initialization = initializeDatabase(connection).catch(error => {
      connection.initialization = null;
      throw error;
    });
  }
  await connection.initialization;
  return connection.sql;
}

async function getSession(sql, request) {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token || token.length > 200) return null;
  const tokenHash = hashSessionToken(token);
  const rows = await sql`
    SELECT sessions.token_hash, sessions.expires_at, accounts.id,
      accounts.must_change_password, accounts.is_superuser
    FROM sessions
    JOIN accounts ON accounts.id = sessions.user_id
    WHERE sessions.token_hash = ${tokenHash} AND sessions.expires_at > ${Date.now()}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    tokenHash,
    userId: row.id,
    mustChangePassword: Boolean(row.must_change_password),
    isSuperUser: Boolean(row.is_superuser)
  };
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
    if (!Array.isArray(value)) throw new ApiError(400, 'Finance GPS activities must be a list.');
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

async function validateMonthEndWrite(sql, userId, items, initialize) {
  const actor = { id: userId, isSuperUser: userId === 'superuser' };
  if (canManageMonthEndItems(actor)) return;
  const rows = await sql`
    SELECT value_json FROM app_data
    WHERE scope = 'shared' AND data_key = 'monthEndItems'
    LIMIT 1
  `;
  if (!rows[0] || initialize) {
    throw new ApiError(403, 'Only an authorized manager can initialize month-end assignments.');
  }
  const previous = sanitizeMonthEndItems(JSON.parse(rows[0].value_json));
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

async function createNotification(sql, { userId, type, title, message, entityType, entityId, createdAt }) {
  await sql`
    INSERT INTO system_notifications
      (id, user_id, type, title, message, entity_type, entity_id, created_at)
    VALUES (${randomUUID()}, ${userId}, ${type}, ${title}, ${message}, ${entityType}, ${entityId}, ${createdAt})
    ON CONFLICT (user_id, type, entity_id) DO NOTHING
  `;
}

async function addUpcomingNotifications(sql, userId) {
  const today = getColomboDate();
  const lastDay = addDaysToIsoDate(today, 7);
  const now = new Date().toISOString();
  await createNotification(sql, {
    userId,
    type: 'daily_wellness',
    title: 'Daily hydration & posture reminder',
    message: 'Drink water regularly and take a 5-minute posture break every 90 minutes.',
    entityType: 'wellness',
    entityId: today,
    createdAt: now
  });

  const birthdays = await sql`
    SELECT id, date_of_birth FROM accounts
    WHERE date_of_birth IS NOT NULL AND is_superuser = FALSE
  `;
  for (const birthday of birthdays) {
    const monthDay = birthday.date_of_birth.slice(5);
    let year = Number(today.slice(0, 4));
    let birthdayDate = `${year}-${monthDay}`;
    if (birthdayDate < today) {
      year += 1;
      birthdayDate = `${year}-${monthDay}`;
    }
    if (birthdayDate < today || birthdayDate > lastDay) continue;
    await createNotification(sql, {
      userId,
      type: 'upcoming_birthday',
      title: 'Upcoming employee birthday',
      message: `A Finance Department birthday is coming up on ${birthdayDate}.`,
      entityType: 'birthday',
      entityId: `${birthday.id}:${year}`,
      createdAt: now
    });
  }

  const leaves = await sql`
    SELECT id, start_date FROM leave_requests
    WHERE status = 'approved' AND start_date BETWEEN ${today} AND ${lastDay}
      AND (employee_id = ${userId} OR covering_person_id = ${userId} OR manager_id = ${userId})
  `;
  for (const leave of leaves) {
    await createNotification(sql, {
      userId,
      type: 'upcoming_leave',
      title: 'Upcoming approved leave',
      message: `An approved department leave begins on ${leave.start_date}.`,
      entityType: 'leave',
      entityId: leave.id,
      createdAt: now
    });
  }

  const events = await sql`
    SELECT id, title, date FROM calendar_events
    WHERE date BETWEEN ${today} AND ${lastDay}
      AND (
        (status = 'approved' AND (assigned_to_id = 'everyone' OR assigned_to_id = ${userId}))
        OR created_by_id = ${userId}
      )
  `;
  for (const event of events) {
    await createNotification(sql, {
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

async function getLeaveRequestsForUser(sql, userId, isSuperUser) {
  const manager = canManageLeave(userId, isSuperUser);
  const rows = await sql`
    SELECT r.id, r.employee_id, r.submitted_by_id, r.covering_person_id, r.manager_id,
      r.leave_type, r.start_date, r.end_date, r.reason, r.status, r.current_approver_id,
      r.rejection_stage, r.rejected_by_id, r.rejected_at, r.covering_approved_at,
      r.covering_comment, r.manager_approved_at, r.manager_comment, r.cancelled_at,
      r.updated_at, r.created_at,
      COALESCE(
        json_agg(json_build_object(
          'actorId', h.actor_id,
          'stage', h.stage,
          'action', h.action,
          'comment', h.comment,
          'createdAt', h.created_at
        ) ORDER BY h.created_at, h.id) FILTER (WHERE h.id IS NOT NULL),
        '[]'::json
      ) AS history
    FROM leave_requests r
    LEFT JOIN leave_approval_history h ON h.request_id = r.id
    WHERE r.employee_id = ${userId} OR r.submitted_by_id = ${userId}
      OR r.covering_person_id = ${userId} OR r.manager_id = ${userId}
      OR r.status = 'approved' OR ${manager} = TRUE
    GROUP BY r.id
    ORDER BY r.created_at DESC
  `;
  return rows.map(request => ({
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
    history: request.history
  }));
}

async function getNotificationItems(sql, userId) {
  await addUpcomingNotifications(sql, userId);
  return sql`
    SELECT id, type, title, message, entity_type AS "entityType",
      entity_id AS "entityId", created_at AS "createdAt", read_at AS "readAt"
    FROM system_notifications
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT 100
  `;
}

function getAttemptKey(request, identifier) {
  const forwardedFor = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const address = forwardedFor || request.socket?.remoteAddress || 'unknown';
  return hashAttemptKey(`${address}\u0000${identifier}`);
}

async function handleLogin(sql, request, response) {
  if (request.method !== 'POST') {
    jsonResponse(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
    return;
  }
  const body = requestBody(request);
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!identifier || identifier.length > 200 || Array.from(password).length > 128) {
    jsonResponse(response, 401, { error: 'Invalid employee ID or password.' });
    return;
  }

  const attemptKey = getAttemptKey(request, identifier);
  const now = Date.now();
  const recentAttempts = await sql`
    SELECT COUNT(*)::int AS count FROM login_attempts
    WHERE attempt_key = ${attemptKey} AND attempted_at > ${now - 15 * 60 * 1000}
  `;
  await sql`DELETE FROM login_attempts WHERE attempted_at <= ${now - 24 * 60 * 60 * 1000}`;
  if (recentAttempts[0].count >= 8) {
    jsonResponse(response, 429, { error: 'Too many sign-in attempts. Try again later.' });
    return;
  }

  const accounts = await sql`
    SELECT id, password_salt, password_hash, must_change_password, is_superuser
    FROM accounts
    WHERE lower(id) = ${identifier}
      OR lower(emp_code) = ${identifier}
      OR lower(email) = ${identifier}
    LIMIT 1
  `;
  const account = accounts[0];
  const matches = account
    ? passwordMatches(password, account.password_salt, account.password_hash)
    : passwordMatches(password, DUMMY_CREDENTIAL.salt, DUMMY_CREDENTIAL.hash);
  if (!account || !matches) {
    await sql`INSERT INTO login_attempts (attempt_key, attempted_at) VALUES (${attemptKey}, ${now})`;
    jsonResponse(response, 401, { error: 'Invalid employee ID or password.' });
    return;
  }

  await sql`DELETE FROM login_attempts WHERE attempt_key = ${attemptKey}`;
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + SESSION_DURATION_MS;
  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (${hashSessionToken(token)}, ${account.id}, ${expiresAt}, ${new Date(now).toISOString()})
  `;
  jsonResponse(response, 200, {
    userId: account.id,
    mustChangePassword: Boolean(account.must_change_password),
    isSuperUser: Boolean(account.is_superuser)
  }, { 'Set-Cookie': cookieHeader(request, token, SESSION_DURATION_MS / 1000) });
}

async function handleRequestWithDatabase(request, response, route, sql) {
  const currentSession = await getSession(sql, request);
  const passwordChangeAllowedRoutes = new Set([
    '/api/auth/login',
    '/api/auth/session',
    '/api/auth/password',
    '/api/auth/logout'
  ]);
  if (currentSession?.mustChangePassword && !passwordChangeAllowedRoutes.has(route)) {
    jsonResponse(response, 403, { error: 'Change your password before using this application feature.' });
    return;
  }

  if (route === '/api/auth/login') {
    await handleLogin(sql, request, response);
    return;
  }
  if (route === '/api/realtime/auth' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    try {
      const authorization = authorizeAppDataChannel(body.socket_id, body.channel_name);
      jsonResponse(response, 200, authorization);
    } catch (error) {
      if (Number.isInteger(error?.status)) {
        jsonResponse(response, error.status, { error: error.message });
        return;
      }
      throw error;
    }
    return;
  }
  if (route === '/api/auth/session' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' }, {
        'Set-Cookie': cookieHeader(request, '', 0)
      });
      return;
    }
    jsonResponse(response, 200, {
      userId: currentSession.userId,
      mustChangePassword: currentSession.mustChangePassword,
      isSuperUser: currentSession.isSuperUser
    });
    return;
  }
  if (route === '/api/auth/password' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Your sign-in has expired. Sign in again.' });
      return;
    }
    const body = requestBody(request);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const accounts = await sql`
      SELECT password_salt, password_hash FROM accounts WHERE id = ${currentSession.userId} LIMIT 1
    `;
    const account = accounts[0];
    if (!passwordMatches(currentPassword, account.password_salt, account.password_hash)) {
      jsonResponse(response, 400, { error: 'Current password is incorrect.' });
      return;
    }
    const length = Array.from(newPassword).length;
    if (length < PASSWORD_MIN_LENGTH || length > 128) {
      jsonResponse(response, 400, { error: 'Choose a password between 8 and 128 characters.' });
      return;
    }
    if (newPassword === currentPassword) {
      jsonResponse(response, 400, { error: 'Your new password must be different from the current password.' });
      return;
    }
    const credential = hashPassword(newPassword);
    await sql`
      UPDATE accounts SET password_salt = ${credential.salt}, password_hash = ${credential.hash},
        must_change_password = FALSE, updated_at = ${new Date().toISOString()}
      WHERE id = ${currentSession.userId}
    `;
    await sql`
      DELETE FROM sessions
      WHERE user_id = ${currentSession.userId} AND token_hash <> ${currentSession.tokenHash}
    `;
    jsonResponse(response, 200, { changed: true, mustChangePassword: false });
    return;
  }
  if (route === '/api/auth/logout' && request.method === 'POST') {
    if (currentSession) {
      await sql`DELETE FROM sessions WHERE token_hash = ${currentSession.tokenHash}`;
    }
    jsonResponse(response, 200, { signedOut: true }, {
      'Set-Cookie': cookieHeader(request, '', 0)
    });
    return;
  }
  if (route === '/api/auth/admin-reset-password' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    if (!currentSession.isSuperUser) {
      jsonResponse(response, 403, { error: 'Only the Super User can reset employee passwords.' });
      return;
    }
    const body = requestBody(request);
    const targetUserId = typeof body.userId === 'string' ? body.userId : '';
    const temporaryPassword = typeof body.temporaryPassword === 'string' ? body.temporaryPassword : '';
    if (!targetUserId || targetUserId === 'superuser') {
      jsonResponse(response, 400, { error: 'Choose a valid employee account to reset.' });
      return;
    }
    const length = Array.from(temporaryPassword).length;
    if (length < PASSWORD_MIN_LENGTH || length > 128) {
      jsonResponse(response, 400, { error: 'Temporary passwords must be between 8 and 128 characters.' });
      return;
    }
    const targets = await sql`
      SELECT id FROM accounts WHERE id = ${targetUserId} AND is_superuser = FALSE LIMIT 1
    `;
    if (!targets[0]) {
      jsonResponse(response, 404, { error: 'Employee account not found.' });
      return;
    }
    const credential = hashPassword(temporaryPassword);
    const resetAt = new Date().toISOString();
    await sql`
      UPDATE accounts SET password_salt = ${credential.salt}, password_hash = ${credential.hash},
        must_change_password = TRUE, updated_at = ${resetAt}
      WHERE id = ${targetUserId}
    `;
    await sql`DELETE FROM sessions WHERE user_id = ${targetUserId}`;
    await sql`
      INSERT INTO password_reset_audit (actor_id, target_user_id, created_at)
      VALUES (${currentSession.userId}, ${targetUserId}, ${resetAt})
    `;
    jsonResponse(response, 200, { reset: true, mustChangePassword: true });
    return;
  }
  if (route === '/api/leaves' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    jsonResponse(response, 200, {
      requests: await getLeaveRequestsForUser(sql, currentSession.userId, currentSession.isSuperUser)
    });
    return;
  }
  if (route === '/api/leaves' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    const isManager = canManageLeave(currentSession.userId, currentSession.isSuperUser);
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId : currentSession.userId;
    const coveringPersonId = typeof body.coveringPersonId === 'string' ? body.coveringPersonId : '';
    const leaveType = typeof body.leaveType === 'string' ? body.leaveType : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!ACCOUNTS.some(account => account.id === employeeId) ||
      (!isManager && employeeId !== currentSession.userId)) {
      jsonResponse(response, 403, { error: 'You are not authorized to request leave for this employee.' });
      return;
    }
    if (!ACCOUNTS.some(account => account.id === coveringPersonId) || coveringPersonId === employeeId) {
      jsonResponse(response, 400, { error: 'Choose a different Finance Department member as the covering person.' });
      return;
    }
    if (!LEAVE_TYPES.includes(leaveType)) {
      jsonResponse(response, 400, { error: 'Choose a valid leave type.' });
      return;
    }
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
      jsonResponse(response, 400, { error: 'Enter a valid leave start and end date.' });
      return;
    }
    if (startDate < getColomboDate()) {
      jsonResponse(response, 400, { error: 'Leave requests must start today or on a future date.' });
      return;
    }
    if (!reason || reason.length > 1000) {
      jsonResponse(response, 400, { error: 'Enter a leave reason of up to 1,000 characters.' });
      return;
    }

    const duplicates = await sql`
      SELECT id FROM leave_requests
      WHERE employee_id = ${employeeId}
        AND status IN (${LEAVE_STATUSES.PENDING_COVERING}, ${LEAVE_STATUSES.PENDING_MANAGER}, ${LEAVE_STATUSES.APPROVED})
        AND start_date <= ${endDate} AND end_date >= ${startDate}
      LIMIT 1
    `;
    if (duplicates[0]) {
      jsonResponse(response, 409, { error: 'This employee already has a pending or approved leave request overlapping those dates.' });
      return;
    }
    const id = `leave-${randomUUID()}`;
    const now = new Date().toISOString();
    const managerId = 'rangika';
    await sql`
      INSERT INTO leave_requests
        (id, employee_id, submitted_by_id, covering_person_id, manager_id,
          leave_type, start_date, end_date, reason, status, current_approver_id,
          updated_at, created_at)
      VALUES (${id}, ${employeeId}, ${currentSession.userId}, ${coveringPersonId}, ${managerId},
        ${leaveType}, ${startDate}, ${endDate}, ${reason}, ${LEAVE_STATUSES.PENDING_COVERING},
        ${coveringPersonId}, ${now}, ${now})
    `;
    await sql`
      INSERT INTO leave_approval_history (request_id, actor_id, stage, action, comment, created_at)
      VALUES (${id}, ${currentSession.userId},
        ${isManager && employeeId !== currentSession.userId ? 'manager_request' : 'employee_request'},
        'submitted', '', ${now})
    `;
    await createNotification(sql, {
      userId: coveringPersonId,
      type: 'covering_approval_required',
      title: 'Leave request needs your review',
      message: `A ${leaveType.toLowerCase()} leave request for ${startDate} to ${endDate} is awaiting your approval.`,
      entityType: 'leave',
      entityId: id,
      createdAt: now
    });
    await createNotification(sql, {
      userId: employeeId,
      type: 'leave_request_submitted',
      title: employeeId === currentSession.userId ? 'Leave request submitted' : 'Leave request submitted on your behalf',
      message: `A ${leaveType.toLowerCase()} leave request for ${startDate} to ${endDate} is awaiting covering person approval.`,
      entityType: 'leave',
      entityId: id,
      createdAt: now
    });
    const realtime = await publishAppDataUpdate({
      key: 'leaveCalendar',
      actorId: currentSession.userId,
      updatedAt: now
    });
    jsonResponse(response, 201, {
      request: (await getLeaveRequestsForUser(sql, currentSession.userId, currentSession.isSuperUser))
        .find(requestItem => requestItem.id === id),
      realtime
    });
    return;
  }

  const leaveActionMatch = route.match(/^\/api\/leaves\/([^/]+)\/action$/);
  if (leaveActionMatch && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    const action = typeof body.action === 'string' ? body.action : '';
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (!['approve', 'reject', 'cancel'].includes(action) || comment.length > 1000) {
      jsonResponse(response, 400, { error: 'Choose a valid action and a comment of up to 1,000 characters.' });
      return;
    }
    if (action === 'reject' && !comment) {
      jsonResponse(response, 400, { error: 'Enter a rejection reason.' });
      return;
    }
    const id = decodeURIComponent(leaveActionMatch[1]);
    const rows = await sql`SELECT * FROM leave_requests WHERE id = ${id} LIMIT 1`;
    const leave = rows[0];
    if (!leave) {
      jsonResponse(response, 404, { error: 'Leave request not found.' });
      return;
    }
    const now = new Date().toISOString();
    let nextStatus = leave.status;
    let nextApproverId = leave.current_approver_id;
    let historyStage = '';
    let historyAction = '';
    if (action === 'cancel') {
      if (leave.employee_id !== currentSession.userId ||
        ![LEAVE_STATUSES.PENDING_COVERING, LEAVE_STATUSES.PENDING_MANAGER].includes(leave.status)) {
        jsonResponse(response, 403, { error: 'Only the employee may cancel their own pending leave request.' });
        return;
      }
      nextStatus = LEAVE_STATUSES.CANCELLED;
      nextApproverId = null;
      historyStage = leave.status;
      historyAction = 'cancelled';
    } else if (leave.status === LEAVE_STATUSES.PENDING_COVERING) {
      if (leave.covering_person_id !== currentSession.userId) {
        jsonResponse(response, 403, { error: 'Only the nominated covering person may review this request.' });
        return;
      }
      historyStage = 'covering_person';
      nextStatus = action === 'approve' ? LEAVE_STATUSES.PENDING_MANAGER : LEAVE_STATUSES.REJECTED;
      nextApproverId = action === 'approve' ? leave.manager_id : null;
      historyAction = action === 'approve' ? 'approved' : 'rejected';
    } else if (leave.status === LEAVE_STATUSES.PENDING_MANAGER) {
      if (!canManageLeave(currentSession.userId, currentSession.isSuperUser)) {
        jsonResponse(response, 403, { error: 'Only the Finance Manager may make the final leave decision.' });
        return;
      }
      historyStage = 'manager';
      nextStatus = action === 'approve' ? LEAVE_STATUSES.APPROVED : LEAVE_STATUSES.REJECTED;
      nextApproverId = null;
      historyAction = action === 'approve' ? 'approved' : 'rejected';
    } else {
      jsonResponse(response, 409, { error: 'This leave request is no longer awaiting an action.' });
      return;
    }

    const updated = await sql`
      UPDATE leave_requests
      SET status = ${nextStatus}, current_approver_id = ${nextApproverId},
        rejection_stage = ${action === 'reject' ? historyStage : leave.rejection_stage},
        rejected_by_id = ${action === 'reject' ? currentSession.userId : leave.rejected_by_id},
        rejected_at = ${action === 'reject' ? now : leave.rejected_at},
        covering_approved_at = ${historyStage === 'covering_person' && action === 'approve'
          ? now : leave.covering_approved_at},
        covering_comment = ${historyStage === 'covering_person' ? comment : leave.covering_comment},
        manager_approved_at = ${historyStage === 'manager' && action === 'approve'
          ? now : leave.manager_approved_at},
        manager_comment = ${historyStage === 'manager' ? comment : leave.manager_comment},
        cancelled_at = ${action === 'cancel' ? now : leave.cancelled_at},
        updated_at = ${now}
      WHERE id = ${id} AND status = ${leave.status}
      RETURNING id
    `;
    if (!updated[0]) {
      jsonResponse(response, 409, { error: 'This leave request changed while you were reviewing it. Refresh and try again.' });
      return;
    }
    await sql`
      INSERT INTO leave_approval_history (request_id, actor_id, stage, action, comment, created_at)
      VALUES (${id}, ${currentSession.userId}, ${historyStage}, ${historyAction}, ${comment}, ${now})
    `;
    if (historyStage === 'covering_person' && action === 'approve') {
      await createNotification(sql, {
        userId: leave.manager_id,
        type: 'manager_approval_required',
        title: 'Leave request needs final approval',
        message: `A ${leave.leave_type.toLowerCase()} leave request for ${leave.start_date} to ${leave.end_date} has been approved by the covering person.`,
        entityType: 'leave',
        entityId: id,
        createdAt: now
      });
      await createNotification(sql, {
        userId: leave.employee_id,
        type: 'covering_person_approved',
        title: 'Covering person approved your leave',
        message: 'Your request has moved to the Manager for final approval.',
        entityType: 'leave',
        entityId: id,
        createdAt: now
      });
    } else if (action === 'reject') {
      await createNotification(sql, {
        userId: leave.employee_id,
        type: `${historyStage}_rejected`,
        title: 'Leave request rejected',
        message: comment || `Your leave request was rejected at the ${historyStage.replace('_', ' ')} stage.`,
        entityType: 'leave',
        entityId: id,
        createdAt: now
      });
    } else if (historyStage === 'manager' && action === 'approve') {
      for (const userId of new Set([
        leave.employee_id,
        leave.submitted_by_id,
        leave.covering_person_id
      ])) {
        await createNotification(sql, {
          userId,
          type: 'leave_approved',
          title: 'Leave approved',
          message: `${leave.leave_type} leave from ${leave.start_date} to ${leave.end_date} is approved and visible on the department calendar.`,
          entityType: 'leave',
          entityId: id,
          createdAt: now
        });
      }
    } else if (action === 'cancel') {
      await createNotification(sql, {
        userId: leave.covering_person_id,
        type: 'leave_cancelled',
        title: 'Leave request cancelled',
        message: `The leave request for ${leave.start_date} to ${leave.end_date} was cancelled by the employee.`,
        entityType: 'leave',
        entityId: id,
        createdAt: now
      });
    }
    const realtime = await publishAppDataUpdate({
      key: 'leaveCalendar',
      actorId: currentSession.userId,
      updatedAt: now
    });
    jsonResponse(response, 200, {
      request: (await getLeaveRequestsForUser(sql, currentSession.userId, currentSession.isSuperUser))
        .find(requestItem => requestItem.id === id),
      realtime
    });
    return;
  }

  if (route === '/api/calendar-events' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const isManager = canManageLeave(currentSession.userId, currentSession.isSuperUser);
    const events = await sql`
      SELECT id, date, type, title, assigned_to_id AS "assignedToId",
        created_by_id AS "createdById", status
      FROM calendar_events
      WHERE assigned_to_id = 'everyone' OR assigned_to_id = ${currentSession.userId}
        OR created_by_id = ${currentSession.userId} OR ${isManager} = TRUE
      ORDER BY date, created_at
    `;
    jsonResponse(response, 200, { events });
    return;
  }
  if (route === '/api/calendar-events' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    const date = typeof body.date === 'string' ? body.date : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const type = typeof body.type === 'string' ? body.type : '';
    const assignedToId = typeof body.assignedToId === 'string' ? body.assignedToId : currentSession.userId;
    const isManager = canManageLeave(currentSession.userId, currentSession.isSuperUser);
    if (!isValidIsoDate(date) || date < getColomboDate()) {
      jsonResponse(response, 400, { error: 'Choose a valid current or future calendar date.' });
      return;
    }
    if (!['reminder', 'task'].includes(type)) {
      jsonResponse(response, 400, { error: 'Choose Reminder or Task.' });
      return;
    }
    if (!title || title.length > 160) {
      jsonResponse(response, 400, { error: 'Enter a title of up to 160 characters.' });
      return;
    }
    if (assignedToId !== currentSession.userId && !isManager) {
      jsonResponse(response, 403, { error: 'Only the Finance Manager can assign calendar items to other people or the whole team.' });
      return;
    }
    if (assignedToId !== 'everyone' && !ACCOUNTS.some(account => account.id === assignedToId)) {
      jsonResponse(response, 400, { error: 'Choose a valid Finance Department assignee.' });
      return;
    }
    const id = `event-${randomUUID()}`;
    const now = new Date().toISOString();
    await sql`
      INSERT INTO calendar_events
        (id, date, type, title, assigned_to_id, created_by_id, status, created_at)
      VALUES (${id}, ${date}, ${type}, ${title}, ${assignedToId}, ${currentSession.userId}, 'approved', ${now})
    `;
    const recipients = assignedToId === 'everyone' ? ACCOUNTS.map(account => account.id) : [assignedToId];
    for (const userId of new Set([...recipients, currentSession.userId])) {
      await createNotification(sql, {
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
      actorId: currentSession.userId,
      updatedAt: now
    });
    jsonResponse(response, 201, {
      event: { id, date, type, title, assignedToId, createdById: currentSession.userId, status: 'approved' },
      realtime
    });
    return;
  }
  if (route === '/api/profile' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const profiles = await sql`
      SELECT id, date_of_birth FROM accounts
      WHERE date_of_birth IS NOT NULL AND is_superuser = FALSE
    `;
    const own = profiles.find(profile => profile.id === currentSession.userId);
    jsonResponse(response, 200, {
      dateOfBirth: own?.date_of_birth || '',
      birthdays: profiles.map(profile => ({
        userId: profile.id,
        monthDay: profile.date_of_birth.slice(5)
      }))
    });
    return;
  }
  if (route === '/api/profile' && request.method === 'PUT') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    const dateOfBirth = typeof body.dateOfBirth === 'string' ? body.dateOfBirth.trim() : '';
    if (dateOfBirth &&
      (!isValidIsoDate(dateOfBirth) || dateOfBirth > getColomboDate() || dateOfBirth < '1900-01-01')) {
      jsonResponse(response, 400, { error: 'Enter a valid date of birth that is not in the future.' });
      return;
    }
    const now = new Date().toISOString();
    await sql`
      UPDATE accounts SET date_of_birth = ${dateOfBirth || null}, updated_at = ${now}
      WHERE id = ${currentSession.userId}
    `;
    const realtime = await publishAppDataUpdate({
      key: 'leaveCalendar',
      actorId: currentSession.userId,
      updatedAt: now
    });
    jsonResponse(response, 200, { dateOfBirth, realtime });
    return;
  }
  if (route === '/api/notifications' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    jsonResponse(response, 200, {
      notifications: await getNotificationItems(sql, currentSession.userId)
    });
    return;
  }
  if (route === '/api/notifications' && request.method === 'POST') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    const type = typeof body.type === 'string' ? body.type : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
    if (!['job_started', 'job_ended'].includes(type)) {
      jsonResponse(response, 400, { error: 'Choose a valid job notification type.' });
      return;
    }
    if (!title || title.length > 120 || !message || message.length > 500 || !entityId || entityId.length > 180) {
      jsonResponse(response, 400, { error: 'Enter a title, message and event ID within the allowed lengths.' });
      return;
    }
    const now = new Date().toISOString();
    await createNotification(sql, {
      userId: currentSession.userId,
      type,
      title,
      message,
      entityType: 'job',
      entityId,
      createdAt: now
    });
    const rows = await sql`
      SELECT id, type, title, message, entity_type AS "entityType",
        entity_id AS "entityId", created_at AS "createdAt", read_at AS "readAt"
      FROM system_notifications
      WHERE user_id = ${currentSession.userId} AND type = ${type} AND entity_id = ${entityId}
      LIMIT 1
    `;
    const realtime = await publishAppDataUpdate({
      key: 'notifications',
      actorId: currentSession.userId,
      updatedAt: now
    });
    jsonResponse(response, 201, { notification: rows[0], realtime });
    return;
  }
  const notificationReadMatch = route.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (notificationReadMatch && request.method === 'PATCH') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const notificationId = decodeURIComponent(notificationReadMatch[1]);
    const updated = await sql`
      UPDATE system_notifications SET read_at = ${new Date().toISOString()}
      WHERE id = ${notificationId} AND user_id = ${currentSession.userId} AND read_at IS NULL
      RETURNING id
    `;
    if (!updated[0]) {
      const exists = await sql`
        SELECT id FROM system_notifications
        WHERE id = ${notificationId} AND user_id = ${currentSession.userId}
        LIMIT 1
      `;
      if (!exists[0]) {
        jsonResponse(response, 404, { error: 'Notification not found.' });
        return;
      }
    }
    jsonResponse(response, 200, { markedRead: true });
    return;
  }
  if (route === '/api/app-data' && request.method === 'GET') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const requestedKey = new URL(request.url || '/', 'https://vercel.invalid').searchParams.get('key');
    if (requestedKey && !APP_DATA_KEYS.has(requestedKey)) {
      jsonResponse(response, 400, { error: 'Application data key is invalid.' });
      return;
    }
    const rows = requestedKey
      ? await sql`
        SELECT data_key, value_json FROM app_data
        WHERE (scope = 'shared' OR scope = ${currentSession.userId}) AND data_key = ${requestedKey}
      `
      : await sql`
        SELECT data_key, value_json FROM app_data
        WHERE (scope = 'shared' OR scope = ${currentSession.userId}) AND data_key != 'facilitiesState'
      `;
    const values = {};
    for (const row of rows) {
      if (row.data_key === 'pettyCashState' && currentSession.userId !== 'dinithi' && !currentSession.isSuperUser) continue;
      const value = JSON.parse(row.value_json);
      values[row.data_key] = WORKSPACE_DATA_KEYS.has(row.data_key)
        ? filterWorkspaceDataValue(row.data_key, value, currentSession.userId, currentSession.isSuperUser)
        : value;
    }
    jsonResponse(response, 200, { values, realtime: getPusherStatus() });
    return;
  }
  if (route === '/api/app-data' && request.method === 'PUT') {
    if (!currentSession) {
      jsonResponse(response, 401, { error: 'Sign in is required.' });
      return;
    }
    const body = requestBody(request);
    if (typeof body.key !== 'string' || !APP_DATA_KEYS.has(body.key) || !Object.hasOwn(body, 'value')) {
      jsonResponse(response, 400, { error: 'Application data key or value is invalid.' });
      return;
    }
    if (body.key === 'pettyCashState' && currentSession.userId !== 'dinithi' && !currentSession.isSuperUser) {
      jsonResponse(response, 403, { error: 'You are not authorized to update this private data.' });
      return;
    }
    if (
      ['financeGpsActivities', 'financeGpsMonthlyActivities', 'financeGpsSettings', 'financeGpsManagerNotes'].includes(body.key) &&
      !canEditFinanceGps({ id: currentSession.userId, isSuperUser: currentSession.isSuperUser })
    ) {
      jsonResponse(response, 403, { error: 'You are not authorized to update Finance GPS data.' });
      return;
    }
    const initialized = Boolean(body.initialize);
    const sanitized = normalizeAppDataValue(body.key, body.value, currentSession.userId, currentSession.isSuperUser);
    const updatedAt = new Date().toISOString();
    if (body.key === 'dashboardPreferences' || WORKSPACE_USER_DATA_KEYS.has(body.key)) {
      if (initialized) {
        await sql`
          INSERT INTO app_data (scope, data_key, value_json, updated_at)
          VALUES (${currentSession.userId}, ${body.key}, ${JSON.stringify(sanitized)}, ${updatedAt})
          ON CONFLICT (scope, data_key) DO NOTHING
        `;
      } else {
        await sql`
          INSERT INTO app_data (scope, data_key, value_json, updated_at)
          VALUES (${currentSession.userId}, ${body.key}, ${JSON.stringify(sanitized)}, ${updatedAt})
          ON CONFLICT (scope, data_key) DO UPDATE
          SET value_json = EXCLUDED.value_json, updated_at = EXCLUDED.updated_at
        `;
      }
      const realtime = SHARED_APP_DATA_KEYS.has(body.key)
        ? await publishAppDataUpdate({
          key: body.key,
          actorId: currentSession.userId,
          updatedAt
        })
        : { status: 'not_applicable' };
      jsonResponse(response, 200, { saved: true, realtime });
      return;
    }
    if (!SHARED_APP_DATA_KEYS.has(body.key)) {
      jsonResponse(response, 400, { error: 'Application data key is invalid.' });
      return;
    }
    if (body.key === 'monthEndItems') {
      await validateMonthEndWrite(sql, currentSession.userId, sanitized, initialized);
    }
    let storedValue = sanitized;
    if (WORKSPACE_SHARED_DATA_KEYS.has(body.key)) {
      const previousRows = await sql`
        SELECT value_json FROM app_data
        WHERE scope = 'shared' AND data_key = ${body.key}
        LIMIT 1
      `;
      try {
        storedValue = mergeWorkspaceDataValue(
          body.key,
          previousRows[0] ? JSON.parse(previousRows[0].value_json) : [],
          sanitized,
          currentSession.userId,
          currentSession.isSuperUser
        );
      } catch (error) {
        throw new ApiError(403, error.message);
      }
    }
    if (body.key === 'avatarGenders') {
      const previousRows = await sql`
        SELECT value_json FROM app_data WHERE scope = 'shared' AND data_key = 'avatarGenders' LIMIT 1
      `;
      const previous = previousRows[0] ? JSON.parse(previousRows[0].value_json) : {};
      storedValue = {
        ...Object.fromEntries(ACCOUNTS.map(account => [account.id, 'unspecified'])),
        ...previous,
        [currentSession.userId]: sanitized[currentSession.userId] ||
          previous[currentSession.userId] || 'unspecified'
      };
    }
    if (initialized) {
      await sql`
        INSERT INTO app_data (scope, data_key, value_json, updated_at)
        VALUES ('shared', ${body.key}, ${JSON.stringify(storedValue)}, ${updatedAt})
        ON CONFLICT (scope, data_key) DO NOTHING
      `;
    } else {
      await sql`
        INSERT INTO app_data (scope, data_key, value_json, updated_at)
        VALUES ('shared', ${body.key}, ${JSON.stringify(storedValue)}, ${updatedAt})
        ON CONFLICT (scope, data_key) DO UPDATE
        SET value_json = EXCLUDED.value_json, updated_at = EXCLUDED.updated_at
      `;
    }
    const realtime = await publishAppDataUpdate({
      key: body.key,
      actorId: currentSession.userId,
      updatedAt
    });
    jsonResponse(response, 200, { saved: true, realtime });
    return;
  }
  jsonResponse(response, 404, { error: 'Not found.' });
}

export default async function handleVercelApi(request, response) {
  const route = new URL(request.url || '/', 'https://vercel.invalid').pathname;
  if (
    !route.startsWith('/api/auth/') &&
    route !== '/api/app-data' &&
    route !== '/api/realtime/auth' &&
    route !== '/api/leaves' &&
    !route.startsWith('/api/leaves/') &&
    route !== '/api/calendar-events' &&
    route !== '/api/profile' &&
    route !== '/api/notifications' &&
    !route.startsWith('/api/notifications/')
  ) {
    jsonResponse(response, 404, { error: 'Not found.' });
    return;
  }
  try {
    const sql = await databaseForRequest();
    await handleRequestWithDatabase(request, response, route, sql);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status >= 500) {
        console.error('Vercel application database request failed:', error);
        jsonResponse(response, error.status, {
          error: 'The server could not complete your request. Please try again later.'
        });
        return;
      }
      jsonResponse(response, error.status, { error: error.message });
      return;
    }
    console.error('Vercel application database request failed:', error);
    jsonResponse(response, 500, {
      error: 'The server could not complete your request. Please try again later.'
    });
  }
}
