import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import {
  canManageFacilities1414,
  canManageMonthEndItems,
  sanitizeMonthEndItems,
  sanitizePettyCashState,
  sanitizeWidgetPreferences,
  validateMonthEndTransition
} from '../src/appSecurity.js';
import {
  createPasswordRecoveryCode,
  PASSWORD_RECOVERY_ACCOUNT_LIMIT,
  PASSWORD_RECOVERY_CODE_TTL_MS,
  PASSWORD_RECOVERY_INVALID_MESSAGE,
  PASSWORD_RECOVERY_IP_LIMIT,
  PASSWORD_RECOVERY_MAX_ATTEMPTS,
  PASSWORD_RECOVERY_MESSAGE,
  PASSWORD_RECOVERY_RATE_WINDOW_MS,
  PASSWORD_RECOVERY_RESEND_DELAY_MS,
  sendPasswordRecoveryCode
} from './password-recovery.mjs';

const SESSION_COOKIE = 'fli_session';
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 5 * 1024 * 1024;
const PASSWORD_MIN_LENGTH = 8;
const DEFAULT_INITIAL_PASSWORD = '1234';
const APP_DATA_KEYS = new Set([
  'pettyCashState',
  'monthEndItems',
  'financeGpsActivities',
  'financeGpsManagerNotes',
  'avatarGenders',
  'dashboardPreferences'
]);
const SHARED_APP_DATA_KEYS = new Set([
  'pettyCashState',
  'monthEndItems',
  'financeGpsActivities',
  'financeGpsManagerNotes',
  'avatarGenders'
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
  { id: 'nelka', empCode: 'FLI-FIN-012', email: 'Nelkadilshan28snd@gmail.com' },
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
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON.');
  }
}

function cookieHeader(request, token, maxAge) {
  const secure = request.socket.encrypted || request.headers['x-forwarded-proto'] === 'https';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function normalizeAppDataValue(key, value, userId) {
  if (key === 'pettyCashState') {
    if (userId !== 'dinithi') {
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
  if (key === 'dashboardPreferences') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError(400, 'Dashboard preferences must be an object.');
    }
    return sanitizeWidgetPreferences({ id: userId }, value);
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

export async function createAppDatabase(options = {}) {
  const databasePath = path.resolve(options.databasePath || path.join(process.cwd(), 'data', 'pinnacle.sqlite'));
  const deliverPasswordRecoveryCode = options.sendPasswordRecoveryCode || sendPasswordRecoveryCode;
  const recoveryNow = options.now || Date.now;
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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_recovery_codes (
      user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      code_salt TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_sent_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_recovery_rate_limits (
      limit_key TEXT PRIMARY KEY,
      window_started_at INTEGER NOT NULL,
      request_count INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS password_recovery_rate_limits_window_idx
      ON password_recovery_rate_limits (window_started_at);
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
  `);
  const accountColumns = database.prepare('PRAGMA table_info(accounts)').all().map(column => column.name);
  if (!accountColumns.includes('is_superuser')) {
    database.exec('ALTER TABLE accounts ADD COLUMN is_superuser INTEGER NOT NULL DEFAULT 0');
  }

  const now = new Date().toISOString();
  const initialPassword = options.initialPassword || process.env.INITIAL_ACCOUNT_PASSWORD || DEFAULT_INITIAL_PASSWORD;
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
  database.prepare(`
    UPDATE accounts SET email = ?
    WHERE id = 'nelka' AND lower(email) = lower(?)
  `).run('Nelkadilshan28snd@gmail.com', 'dilshann@fli.lk');
  const superuserInitialPassword = options.superuserInitialPassword || process.env.SUPERUSER_INITIAL_PASSWORD;
  if (superuserInitialPassword) {
    const passwordLength = Array.from(superuserInitialPassword).length;
    if (passwordLength < PASSWORD_MIN_LENGTH || passwordLength > 128) {
      database.close();
      throw new Error('SUPERUSER_INITIAL_PASSWORD must be between 8 and 128 characters.');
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
    if (!requestUrl.pathname.startsWith('/api/auth/') && requestUrl.pathname !== '/api/app-data') {
      return false;
    }

    try {
      const currentSession = getSession(request);
      const passwordChangeAllowedRoutes = new Set([
        '/api/auth/login',
        '/api/auth/session',
        '/api/auth/password',
        '/api/auth/recovery/request',
        '/api/auth/recovery/confirm',
        '/api/auth/logout'
      ]);
      if (
        currentSession?.mustChangePassword &&
        !passwordChangeAllowedRoutes.has(requestUrl.pathname)
      ) {
        jsonResponse(response, 403, { error: 'Change your password before using this application feature.' });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/recovery/request') {
        if (request.method !== 'POST') {
          jsonResponse(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
          return true;
        }
        const body = await readJsonBody(request);
        const identifier = typeof body.identifier === 'string'
          ? body.identifier.trim().toLowerCase().slice(0, 200)
          : '';
        const account = identifier
          ? database.prepare(`
            SELECT id, email FROM accounts
            WHERE lower(id) = ? OR lower(emp_code) = ? OR lower(email) = ?
          `).get(identifier, identifier, identifier)
          : null;
        const address = request.socket?.remoteAddress || 'unknown';
        const accountKey = createHash('sha256')
          .update(`password-recovery:account:${account?.id || identifier || 'missing'}`)
          .digest('hex');
        const addressKey = createHash('sha256')
          .update(`password-recovery:address:${address}`)
          .digest('hex');
        const requestTime = recoveryNow();
        const rateWindowStart = requestTime - PASSWORD_RECOVERY_RATE_WINDOW_MS;
        const rateLimits = database.prepare(`
          INSERT INTO password_recovery_rate_limits (limit_key, window_started_at, request_count)
          VALUES (?, ?, 1), (?, ?, 1)
          ON CONFLICT (limit_key) DO UPDATE SET
            request_count = CASE
              WHEN password_recovery_rate_limits.window_started_at <= ? THEN 1
              ELSE password_recovery_rate_limits.request_count + 1
            END,
            window_started_at = CASE
              WHEN password_recovery_rate_limits.window_started_at <= ?
              THEN excluded.window_started_at
              ELSE password_recovery_rate_limits.window_started_at
            END
          RETURNING limit_key, request_count
        `).all(
          accountKey,
          requestTime,
          addressKey,
          requestTime,
          rateWindowStart,
          rateWindowStart
        );
        database.prepare(`
          DELETE FROM password_recovery_rate_limits
          WHERE window_started_at <= ? AND limit_key NOT IN (?, ?)
        `).run(requestTime - 24 * 60 * 60 * 1000, accountKey, addressKey);
        const accountCount = rateLimits.find(limit => limit.limit_key === accountKey)?.request_count || 0;
        const addressCount = rateLimits.find(limit => limit.limit_key === addressKey)?.request_count || 0;
        const rateLimited = accountCount > PASSWORD_RECOVERY_ACCOUNT_LIMIT ||
          addressCount > PASSWORD_RECOVERY_IP_LIMIT;

        if (account?.email && !rateLimited) {
          const code = createPasswordRecoveryCode();
          const credential = hashPassword(code);
          const storedCode = database.prepare(`
            INSERT INTO password_recovery_codes
              (user_id, code_salt, code_hash, expires_at, attempts, last_sent_at)
            VALUES (?, ?, ?, ?, 0, ?)
            ON CONFLICT (user_id) DO UPDATE SET
              code_salt = excluded.code_salt,
              code_hash = excluded.code_hash,
              expires_at = excluded.expires_at,
              attempts = 0,
              last_sent_at = excluded.last_sent_at
            WHERE password_recovery_codes.last_sent_at <= ?
            RETURNING user_id
          `).get(
            account.id,
            credential.salt,
            credential.hash,
            requestTime + PASSWORD_RECOVERY_CODE_TTL_MS,
            requestTime,
            requestTime - PASSWORD_RECOVERY_RESEND_DELAY_MS
          );
          if (storedCode) {
            try {
              await deliverPasswordRecoveryCode({ to: account.email, code });
            } catch (error) {
              console.error('Password recovery email delivery failed:', error);
              database.prepare(`
                DELETE FROM password_recovery_codes
                WHERE user_id = ? AND code_hash = ?
              `).run(account.id, credential.hash);
            }
          }
        }
        jsonResponse(response, 200, { message: PASSWORD_RECOVERY_MESSAGE });
        return true;
      }

      if (requestUrl.pathname === '/api/auth/recovery/confirm') {
        if (request.method !== 'POST') {
          jsonResponse(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
          return true;
        }
        const body = await readJsonBody(request);
        const identifier = typeof body.identifier === 'string'
          ? body.identifier.trim().toLowerCase().slice(0, 200)
          : '';
        const code = typeof body.code === 'string' ? body.code : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        const passwordLength = Array.from(newPassword).length;
        if (passwordLength < PASSWORD_MIN_LENGTH || passwordLength > 128) {
          jsonResponse(response, 400, { error: 'Choose a password between 8 and 128 characters.' });
          return true;
        }
        const account = identifier
          ? database.prepare(`
            SELECT id FROM accounts
            WHERE lower(id) = ? OR lower(emp_code) = ? OR lower(email) = ?
          `).get(identifier, identifier, identifier)
          : null;
        if (!account) {
          jsonResponse(response, 400, { error: PASSWORD_RECOVERY_INVALID_MESSAGE });
          return true;
        }

        database.exec('BEGIN IMMEDIATE');
        try {
          const recovery = database.prepare(`
            SELECT code_salt, code_hash, expires_at, attempts
            FROM password_recovery_codes WHERE user_id = ?
          `).get(account.id);
          const requestTime = recoveryNow();
          if (
            !recovery ||
            recovery.expires_at <= requestTime ||
            recovery.attempts >= PASSWORD_RECOVERY_MAX_ATTEMPTS
          ) {
            if (recovery) {
              database.prepare('DELETE FROM password_recovery_codes WHERE user_id = ?').run(account.id);
            }
            database.exec('COMMIT');
            jsonResponse(response, 400, { error: PASSWORD_RECOVERY_INVALID_MESSAGE });
            return true;
          }
          const matches = /^\d{8}$/.test(code) &&
            passwordMatches(code, recovery.code_salt, recovery.code_hash);
          if (!matches) {
            const attempts = recovery.attempts + 1;
            if (attempts >= PASSWORD_RECOVERY_MAX_ATTEMPTS) {
              database.prepare('DELETE FROM password_recovery_codes WHERE user_id = ?').run(account.id);
            } else {
              database.prepare(`
                UPDATE password_recovery_codes SET attempts = ? WHERE user_id = ?
              `).run(attempts, account.id);
            }
            database.exec('COMMIT');
            jsonResponse(response, 400, { error: PASSWORD_RECOVERY_INVALID_MESSAGE });
            return true;
          }
          const consumed = database.prepare(`
            DELETE FROM password_recovery_codes
            WHERE user_id = ? AND code_hash = ? AND expires_at > ? AND attempts < ?
          `).run(
            account.id,
            recovery.code_hash,
            requestTime,
            PASSWORD_RECOVERY_MAX_ATTEMPTS
          );
          if (consumed.changes !== 1) {
            database.exec('COMMIT');
            jsonResponse(response, 400, { error: PASSWORD_RECOVERY_INVALID_MESSAGE });
            return true;
          }
          const credential = hashPassword(newPassword);
          database.prepare(`
            UPDATE accounts SET password_salt = ?, password_hash = ?,
              must_change_password = 0, updated_at = ?
            WHERE id = ?
          `).run(credential.salt, credential.hash, new Date(requestTime).toISOString(), account.id);
          database.prepare('DELETE FROM sessions WHERE user_id = ?').run(account.id);
          database.exec('COMMIT');
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
        jsonResponse(response, 200, { reset: true });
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

      if (requestUrl.pathname === '/api/app-data' && request.method === 'GET') {
        const session = getSession(request);
        if (!session) {
          jsonResponse(response, 401, { error: 'Sign in is required.' });
          return true;
        }
        const rows = database.prepare(`
          SELECT data_key, value_json FROM app_data
          WHERE scope = 'shared' OR scope = ?
        `).all(session.userId);
        const values = {};
        for (const row of rows) {
          if (row.data_key === 'pettyCashState' && session.userId !== 'dinithi') continue;
          values[row.data_key] = JSON.parse(row.value_json);
        }
        jsonResponse(response, 200, { values });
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
        if (body.key === 'pettyCashState' && session.userId !== 'dinithi') {
          jsonResponse(response, 403, { error: 'You are not authorized to update this private data.' });
          return true;
        }
        if (
          ['financeGpsActivities', 'financeGpsManagerNotes'].includes(body.key) &&
          !canManageFacilities1414({ id: session.userId, isSuperUser: session.isSuperUser })
        ) {
          jsonResponse(response, 403, { error: 'You are not authorized to update Finance GPS data.' });
          return true;
        }
        if (body.key === 'dashboardPreferences' && !SHARED_APP_DATA_KEYS.has(body.key)) {
          const sanitized = normalizeAppDataValue(body.key, body.value, session.userId);
          const query = body.initialize
            ? `INSERT OR IGNORE INTO app_data (scope, data_key, value_json, updated_at) VALUES (?, ?, ?, ?)`
            : `INSERT INTO app_data (scope, data_key, value_json, updated_at) VALUES (?, ?, ?, ?)
               ON CONFLICT(scope, data_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`;
          database.prepare(query).run(session.userId, body.key, JSON.stringify(sanitized), new Date().toISOString());
        } else {
          if (!SHARED_APP_DATA_KEYS.has(body.key)) {
            jsonResponse(response, 400, { error: 'Application data key is invalid.' });
            return true;
          }
          const sanitized = normalizeAppDataValue(body.key, body.value, session.userId);
          if (body.key === 'monthEndItems') {
            validateMonthEndWrite(database, session.userId, sanitized, Boolean(body.initialize));
          }
          let storedValue = sanitized;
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
          database.prepare(query).run(body.key, JSON.stringify(storedValue), new Date().toISOString());
        }
        jsonResponse(response, 200, { saved: true });
        return true;
      }

      jsonResponse(response, 404, { error: 'Not found.' });
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        jsonResponse(response, error.status, { error: error.message });
        return true;
      }
      console.error('Application database request failed:', error);
      jsonResponse(response, 500, { error: 'The application database request could not be completed.' });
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
