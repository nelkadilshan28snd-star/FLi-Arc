import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppDatabase } from './app-database.mjs';
import { createInitialPettyCashState } from '../src/appSecurity.js';

async function createTestServer(databasePath, options = {}) {
  const appDatabase = await createAppDatabase({ databasePath, ...options });
  const server = createServer((request, response) => {
    const requestUrl = new URL(request.url || '/', 'http://localhost');
    void appDatabase.handleRequest(request, response, requestUrl);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      appDatabase.close();
    }
  };
}

async function request(baseUrl, route, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return {
    response,
    payload: response.status === 204 ? null : await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0]
  };
}

function changedPasswordFor(identifier) {
  return `Changed-${identifier}-2026`;
}

async function signIn(baseUrl, identifier, password = '1234') {
  const login = await request(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier, password }
  });
  if (login.response.ok && login.payload.mustChangePassword) {
    const changed = await request(baseUrl, '/api/auth/password', {
      method: 'POST',
      cookie: login.cookie,
      body: {
        currentPassword: password,
        newPassword: changedPasswordFor(identifier)
      }
    });
    assert.equal(changed.response.status, 200);
  }
  return login;
}

test('first sign-in requires a server-stored password change and new password survives restart', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-auth-'));
  const databasePath = path.join(directory, 'pinnacle.sqlite');

  let app = await createTestServer(databasePath);
  t.after(async () => {
    if (app) await app.close();
    await rm(directory, { recursive: true, force: true });
  });
  const firstLogin = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'FLI-FIN-001', password: '1234' }
  });
  assert.equal(firstLogin.response.status, 200);
  assert.equal(firstLogin.payload.userId, 'rangika');
  assert.equal(firstLogin.payload.mustChangePassword, true);
  assert.ok(firstLogin.cookie.startsWith('fli_session='));

  const incorrectChange = await request(app.baseUrl, '/api/auth/password', {
    method: 'POST',
    cookie: firstLogin.cookie,
    body: { currentPassword: 'wrong', newPassword: 'SecurePass2026' }
  });
  assert.equal(incorrectChange.response.status, 400);

  const changed = await request(app.baseUrl, '/api/auth/password', {
    method: 'POST',
    cookie: firstLogin.cookie,
    body: { currentPassword: '1234', newPassword: 'SecurePass2026' }
  });
  assert.equal(changed.response.status, 200);
  assert.equal(changed.payload.mustChangePassword, false);
  await app.close();
  app = null;

  app = await createTestServer(databasePath);
  const oldPasswordLogin = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'rangika', password: '1234' }
  });
  assert.equal(oldPasswordLogin.response.status, 401);

  const returningLogin = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'rangikae@fli.lk', password: 'SecurePass2026' }
  });
  assert.equal(returningLogin.response.status, 200);
  assert.equal(returningLogin.payload.mustChangePassword, false);
});

test('password recovery mails the registered address, revokes sessions, and consumes the code once', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-password-recovery-'));
  const databasePath = path.join(directory, 'pinnacle.sqlite');
  const sentCodes = [];
  const app = await createTestServer(databasePath, {
    sendPasswordRecoveryCode: async message => sentCodes.push(message)
  });
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const existingSession = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'nelka', password: '1234' }
  });
  assert.equal(existingSession.response.status, 200);

  const requested = await request(app.baseUrl, '/api/auth/recovery/request', {
    method: 'POST',
    body: { identifier: 'FLI-FIN-012', email: 'attacker@example.com' }
  });
  assert.equal(requested.response.status, 200);
  assert.equal(requested.payload.message,
    'If an account matches, a recovery code has been sent to its registered email address.');
  assert.equal(sentCodes.length, 1);
  assert.equal(sentCodes[0].to, 'Nelkadilshan28snd@gmail.com');
  assert.match(sentCodes[0].code, /^\d{8}$/);

  const database = new DatabaseSync(databasePath);
  try {
    const storedCode = database.prepare(`
      SELECT code_hash FROM password_recovery_codes WHERE user_id = 'nelka'
    `).get();
    assert.ok(storedCode);
    assert.notEqual(storedCode.code_hash, sentCodes[0].code);
  } finally {
    database.close();
  }

  const newPassword = 'Recovered-Nelka-2026';
  const confirmed = await request(app.baseUrl, '/api/auth/recovery/confirm', {
    method: 'POST',
    body: { identifier: 'nelka', code: sentCodes[0].code, newPassword }
  });
  assert.equal(confirmed.response.status, 200);
  assert.equal(confirmed.payload.reset, true);

  const oldSession = await request(app.baseUrl, '/api/auth/session', {
    cookie: existingSession.cookie
  });
  assert.equal(oldSession.response.status, 401);

  const newLogin = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'Nelkadilshan28snd@gmail.com', password: newPassword }
  });
  assert.equal(newLogin.response.status, 200);
  assert.equal(newLogin.payload.userId, 'nelka');

  const reused = await request(app.baseUrl, '/api/auth/recovery/confirm', {
    method: 'POST',
    body: { identifier: 'nelka', code: sentCodes[0].code, newPassword: 'Another-Password-2026' }
  });
  assert.equal(reused.response.status, 400);
  assert.equal(reused.payload.error, 'The recovery code is invalid or expired.');
});

test('password recovery conceals unknown accounts, limits code attempts, and expires codes', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-password-recovery-guards-'));
  let now = Date.now();
  const sentCodes = [];
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'), {
    now: () => now,
    sendPasswordRecoveryCode: async message => sentCodes.push(message)
  });
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const unknown = await request(app.baseUrl, '/api/auth/recovery/request', {
    method: 'POST',
    body: { identifier: 'not-an-account' }
  });
  const known = await request(app.baseUrl, '/api/auth/recovery/request', {
    method: 'POST',
    body: { identifier: 'mahasen' }
  });
  assert.equal(unknown.response.status, 200);
  assert.equal(known.response.status, unknown.response.status);
  assert.deepEqual(known.payload, unknown.payload);
  assert.equal(sentCodes.length, 1);

  const immediateResend = await request(app.baseUrl, '/api/auth/recovery/request', {
    method: 'POST',
    body: { identifier: 'mahasen' }
  });
  assert.deepEqual(immediateResend.payload, known.payload);
  assert.equal(sentCodes.length, 1);

  const invalidCode = sentCodes[0].code === '00000000' ? '00000001' : '00000000';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const rejected = await request(app.baseUrl, '/api/auth/recovery/confirm', {
      method: 'POST',
      body: { identifier: 'mahasen', code: invalidCode, newPassword: 'Valid-Password-2026' }
    });
    assert.equal(rejected.response.status, 400);
  }
  const blocked = await request(app.baseUrl, '/api/auth/recovery/confirm', {
    method: 'POST',
    body: { identifier: 'mahasen', code: sentCodes[0].code, newPassword: 'Valid-Password-2026' }
  });
  assert.equal(blocked.response.status, 400);

  now += 10 * 60 * 1000 + 1;
  const afterExpiry = await request(app.baseUrl, '/api/auth/recovery/request', {
    method: 'POST',
    body: { identifier: 'mahasen' }
  });
  assert.equal(afterExpiry.response.status, 200);
  assert.equal(sentCodes.length, 2);
  now += 10 * 60 * 1000 + 1;
  const expired = await request(app.baseUrl, '/api/auth/recovery/confirm', {
    method: 'POST',
    body: {
      identifier: 'mahasen',
      code: sentCodes[1].code,
      newPassword: 'Valid-Password-2026'
    }
  });
  assert.equal(expired.response.status, 400);
  assert.equal(expired.payload.error, 'The recovery code is invalid or expired.');
});

test('application data is stored in SQLite and private petty cash is limited to Dinithi', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-app-data-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const dinithiLogin = await signIn(app.baseUrl, 'dinithi');
  const privateState = createInitialPettyCashState();
  const savePrivateState = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: dinithiLogin.cookie,
    body: { key: 'pettyCashState', value: privateState }
  });
  assert.equal(savePrivateState.response.status, 200);

  const shaniLogin = await signIn(app.baseUrl, 'shani');
  const shaniData = await request(app.baseUrl, '/api/app-data', { cookie: shaniLogin.cookie });
  assert.equal(shaniData.response.status, 200);
  assert.equal('pettyCashState' in shaniData.payload.values, false);

  const unauthorizedWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: { key: 'pettyCashState', value: privateState }
  });
  assert.equal(unauthorizedWrite.response.status, 403);

  const unauthorizedGpsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: { key: 'financeGpsActivities', value: [] }
  });
  assert.equal(unauthorizedGpsWrite.response.status, 403);

  const avatarUpdate = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: {
      key: 'avatarGenders',
      value: { shani: 'female', dinithi: 'male' }
    }
  });
  assert.equal(avatarUpdate.response.status, 200);
  const shaniAvatarData = await request(app.baseUrl, '/api/app-data', { cookie: shaniLogin.cookie });
  assert.equal(shaniAvatarData.payload.values.avatarGenders.shani, 'female');
  assert.equal(shaniAvatarData.payload.values.avatarGenders.dinithi, 'unspecified');

  const preferences = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: {
      key: 'dashboardPreferences',
      value: { visible: ['calendar'], order: ['calendar'] }
    }
  });
  assert.equal(preferences.response.status, 200);

  const returningShani = await signIn(app.baseUrl, 'shani', changedPasswordFor('shani'));
  const persistedData = await request(app.baseUrl, '/api/app-data', { cookie: returningShani.cookie });
  assert.deepEqual(persistedData.payload.values.dashboardPreferences.visible.includes('calendar'), true);

  const dinithiData = await request(app.baseUrl, '/api/app-data', { cookie: dinithiLogin.cookie });
  assert.equal(dinithiData.payload.values.pettyCashState.job.balance, privateState.job.balance);
});

test('month-end API enforces manager assignment and approval permissions', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-month-end-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const login = identifier => signIn(app.baseUrl, identifier);
  const hansi = await login('hansi');
  const assignment = {
    id: 'me-test',
    title: 'Cashbook close',
    ownerId: 'dinithi',
    assignmentDate: '2026-11-20',
    deadlineDate: '2026-11-30',
    approverId: 'hansi',
    dependency: 'Bank reconciliation',
    status: 'pending',
    audit: []
  };
  const initialize = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: hansi.cookie,
    body: { key: 'monthEndItems', value: [assignment] }
  });
  assert.equal(initialize.response.status, 200);

  const dinithi = await login('dinithi');
  const alteredAssignment = {
    ...assignment,
    title: 'Changed by an unauthorized user',
    status: 'submitted',
    audit: [{ at: '2026-11-30T10:00:00.000Z', action: 'Submitted for review', actorId: 'dinithi' }]
  };
  const unauthorizedChange = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: dinithi.cookie,
    body: { key: 'monthEndItems', value: [alteredAssignment] }
  });
  assert.equal(unauthorizedChange.response.status, 403);

  const submittedAssignment = {
    ...assignment,
    status: 'submitted',
    audit: [{ at: '2026-11-30T10:00:00.000Z', action: 'Submitted for review', actorId: 'dinithi' }]
  };
  const submit = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: dinithi.cookie,
    body: { key: 'monthEndItems', value: [submittedAssignment] }
  });
  assert.equal(submit.response.status, 200);

  const shani = await login('shani');
  const unauthorizedApproval = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shani.cookie,
    body: {
      key: 'monthEndItems',
      value: [{
        ...submittedAssignment,
        status: 'approved',
        audit: [
          ...submittedAssignment.audit,
          { at: '2026-11-30T11:00:00.000Z', action: 'Approved', actorId: 'shani' }
        ]
      }]
    }
  });
  assert.equal(unauthorizedApproval.response.status, 403);
});

test('Super User can reset employee passwords and reset users must change them at next sign-in', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-superuser-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'), {
    superuserInitialPassword: 'SecureRoot-2026'
  });
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const login = async (identifier, password) => request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier, password }
  });
  const initialSuperuser = await login('superuser', 'SecureRoot-2026');
  assert.equal(initialSuperuser.response.status, 200);
  assert.equal(initialSuperuser.payload.mustChangePassword, true);
  const blockedBeforePasswordChange = await request(app.baseUrl, '/api/auth/admin-reset-password', {
    method: 'POST',
    cookie: initialSuperuser.cookie,
    body: { userId: 'rangika', temporaryPassword: 'Temporary-2026' }
  });
  assert.equal(blockedBeforePasswordChange.response.status, 403);
  await request(app.baseUrl, '/api/auth/password', {
    method: 'POST',
    cookie: initialSuperuser.cookie,
    body: {
      currentPassword: 'SecureRoot-2026',
      newPassword: 'SecureRoot-Changed2026'
    }
  });
  const superuser = initialSuperuser;
  assert.equal(superuser.response.status, 200);
  assert.equal(superuser.payload.isSuperUser, true);
  assert.equal((await request(app.baseUrl, '/api/auth/session', {
    cookie: superuser.cookie
  })).payload.mustChangePassword, false);

  const employee = await signIn(app.baseUrl, 'rangika');
  const activeEmployeeSession = employee.cookie;
  const deniedReset = await request(app.baseUrl, '/api/auth/admin-reset-password', {
    method: 'POST',
    cookie: employee.cookie,
    body: { userId: 'rangika', temporaryPassword: 'Temporary-2026' }
  });
  assert.equal(deniedReset.response.status, 403);

  const reset = await request(app.baseUrl, '/api/auth/admin-reset-password', {
    method: 'POST',
    cookie: superuser.cookie,
    body: { userId: 'rangika', temporaryPassword: 'Temporary-2026' }
  });
  assert.equal(reset.response.status, 200);
  assert.equal(reset.payload.mustChangePassword, true);
  assert.equal((await request(app.baseUrl, '/api/auth/session', {
    cookie: activeEmployeeSession
  })).response.status, 401);
  assert.equal((await login('rangika', '1234')).response.status, 401);
  const temporaryLogin = await login('rangika', 'Temporary-2026');
  assert.equal(temporaryLogin.response.status, 200);
  assert.equal(temporaryLogin.payload.mustChangePassword, true);

  const privateDataWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: superuser.cookie,
    body: { key: 'pettyCashState', value: createInitialPettyCashState() }
  });
  assert.equal(privateDataWrite.response.status, 403);

  const gpsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: superuser.cookie,
    body: { key: 'financeGpsActivities', value: [] }
  });
  assert.equal(gpsWrite.response.status, 200, JSON.stringify(gpsWrite.payload));

  const monthEndWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: superuser.cookie,
    body: {
      key: 'monthEndItems',
      value: [{
        id: 'me-superuser',
        title: 'Review close',
        ownerId: 'rangika',
        assignmentDate: '2026-11-20',
        deadlineDate: '2026-11-30',
        approverId: 'hansi',
        dependency: '',
        status: 'pending',
        audit: []
      }]
    }
  });
  assert.equal(monthEndWrite.response.status, 200);
});

test('existing accounts database is migrated before seeding Super User access', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-superuser-migration-'));
  const databasePath = path.join(directory, 'pinnacle.sqlite');
  const legacyDatabase = new DatabaseSync(databasePath);
  legacyDatabase.exec(`
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY,
      emp_code TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      must_change_password INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const legacyTimestamp = new Date().toISOString();
  legacyDatabase.prepare(`
    INSERT INTO accounts
      (id, emp_code, email, password_salt, password_hash, must_change_password, created_at, updated_at)
    VALUES ('nelka', 'FLI-FIN-012', 'dilshann@fli.lk', 'legacy-salt', 'legacy-hash', 1, ?, ?)
  `).run(legacyTimestamp, legacyTimestamp);
  legacyDatabase.close();

  const app = await createTestServer(databasePath, {
    superuserInitialPassword: 'SecureRoot-2026'
  });
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const superuserLogin = await request(app.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'superuser', password: 'SecureRoot-2026' }
  });
  assert.equal(superuserLogin.response.status, 200);
  assert.equal(superuserLogin.payload.isSuperUser, true);

  const migratedDatabase = new DatabaseSync(databasePath);
  try {
    const account = migratedDatabase.prepare(`
      SELECT email FROM accounts WHERE id = 'nelka'
    `).get();
    assert.equal(account.email, 'Nelkadilshan28snd@gmail.com');
  } finally {
    migratedDatabase.close();
  }
});
