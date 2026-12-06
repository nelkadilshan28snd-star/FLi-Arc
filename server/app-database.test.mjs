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

test('Pusher private channel authorization requires a signed-in session', async t => {
  const keys = ['PUSHER_APP_ID', 'PUSHER_KEY', 'PUSHER_SECRET', 'PUSHER_CLUSTER'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    PUSHER_APP_ID: 'test-app',
    PUSHER_KEY: 'test-key',
    PUSHER_SECRET: 'test-secret',
    PUSHER_CLUSTER: 'mt1'
  });
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-pusher-auth-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  const login = await signIn(app.baseUrl, 'FLI-FIN-001');
  const body = new URLSearchParams({
    socket_id: '123.456',
    channel_name: 'private-app-data'
  });
  const authorized = await fetch(`${app.baseUrl}/api/realtime/auth`, {
    method: 'POST',
    headers: {
      Cookie: login.cookie,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body
  });
  assert.equal(authorized.status, 200);
  assert.match((await authorized.json()).auth, /^test-key:[a-f0-9]{64}$/);

  const unauthorized = await fetch(`${app.baseUrl}/api/realtime/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  assert.equal(unauthorized.status, 401);
});

test('application data is stored in SQLite and petty cash is visible only to Dinithi and the Super User', async t => {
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

  for (const userId of ['mahasen', 'kanishka']) {
    const userLogin = await signIn(app.baseUrl, userId);
    const deniedGpsWrite = await request(app.baseUrl, '/api/app-data', {
      method: 'PUT',
      cookie: userLogin.cookie,
      body: { key: 'financeGpsActivities', value: [] }
    });
    assert.equal(deniedGpsWrite.response.status, 403);
  }

  const hansiLogin = await signIn(app.baseUrl, 'hansi');
  const authorizedGpsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: hansiLogin.cookie,
    body: { key: 'financeGpsActivities', value: [] }
  });
  assert.equal(authorizedGpsWrite.response.status, 200);
  const sharedGpsData = await request(app.baseUrl, '/api/app-data', { cookie: shaniLogin.cookie });
  assert.deepEqual(sharedGpsData.payload.values.financeGpsActivities, []);

  const unauthorizedGpsSettingsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: {
      key: 'financeGpsSettings',
      value: {
        customEmployees: [],
        customStrategies: { P1: [], P2: [], P3: [], P4: [] }
      }
    }
  });
  assert.equal(unauthorizedGpsSettingsWrite.response.status, 403);

  const quickLinks = [{
    id: 'operations',
    name: 'Operations',
    desc: 'Snap Operations portal',
    url: 'https://operations.snap.lk/',
    tag: 'Work'
  }];
  const quickLinksWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: { key: 'quickLinks', value: quickLinks }
  });
  assert.equal(quickLinksWrite.response.status, 200);
  const sharedQuickLinksForDinithi = await request(app.baseUrl, '/api/app-data', {
    cookie: dinithiLogin.cookie
  });
  assert.deepEqual(sharedQuickLinksForDinithi.payload.values.quickLinks, quickLinks);
  const invalidQuickLinksWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: shaniLogin.cookie,
    body: {
      key: 'quickLinks',
      value: [{ ...quickLinks[0], url: 'javascript:alert(1)' }]
    }
  });
  assert.equal(invalidQuickLinksWrite.response.status, 400);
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

test('workspace data is shared with reporting-tree filters and editor-only Facilities writes', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-workspace-data-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const rangika = await signIn(app.baseUrl, 'rangika');
  const initialRecs = [
    { id: 'rec-mahasen', userId: 'mahasen', status: 'pending', tag: 'Matched', remark: '' },
    { id: 'rec-hansi', userId: 'hansi', status: 'pending', tag: 'Matched', remark: '' },
    { id: 'rec-dinithi', userId: 'dinithi', status: 'pending', tag: 'Matched', remark: '' }
  ];
  const seed = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: rangika.cookie,
    body: { key: 'bankRecs', value: initialRecs }
  });
  assert.equal(seed.response.status, 200);

  const hansi = await signIn(app.baseUrl, 'hansi');
  const scopedData = await request(app.baseUrl, '/api/app-data', { cookie: hansi.cookie });
  assert.deepEqual(scopedData.payload.values.bankRecs.map(record => record.id), ['rec-hansi', 'rec-dinithi']);
  const bankRecOnly = await request(app.baseUrl, '/api/app-data?key=bankRecs', { cookie: hansi.cookie });
  assert.deepEqual(Object.keys(bankRecOnly.payload.values), ['bankRecs']);
  const invalidKey = await request(app.baseUrl, '/api/app-data?key=unknown', { cookie: hansi.cookie });
  assert.equal(invalidKey.response.status, 400);

  const attemptedOverwrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: hansi.cookie,
    body: {
      key: 'bankRecs',
      value: [
        { ...initialRecs[0], status: 'completed' },
        { ...initialRecs[1], status: 'completed' },
        initialRecs[2]
      ]
    }
  });
  assert.equal(attemptedOverwrite.response.status, 200);
  const allData = await request(app.baseUrl, '/api/app-data', { cookie: rangika.cookie });
  assert.equal(allData.payload.values.bankRecs.find(record => record.id === 'rec-mahasen').status, 'pending');
  assert.equal(allData.payload.values.bankRecs.find(record => record.id === 'rec-hansi').status, 'completed');

  const unauthorizedFacilitiesWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: hansi.cookie,
    body: {
      key: 'facilitiesState',
      value: { categories: [], facilities: [] }
    }
  });
  assert.equal(unauthorizedFacilitiesWrite.response.status, 200);
  const facilitiesOnly = await request(app.baseUrl, '/api/app-data?key=facilitiesState', {
    cookie: hansi.cookie
  });
  assert.deepEqual(Object.keys(facilitiesOnly.payload.values), ['facilitiesState']);
  const ordinaryData = await request(app.baseUrl, '/api/app-data', { cookie: hansi.cookie });
  assert.equal(Object.hasOwn(ordinaryData.payload.values, 'facilitiesState'), false);
  const dinithi = await signIn(app.baseUrl, 'dinithi');
  const deniedFacilitiesWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: dinithi.cookie,
    body: {
      key: 'facilitiesState',
      value: { categories: [], facilities: [] }
    }
  });
  assert.equal(deniedFacilitiesWrite.response.status, 403);

  const personalNotes = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: hansi.cookie,
    body: { key: 'notesByUser', value: { hansi: [{ id: 'note-1', text: 'Private' }] } }
  });
  assert.equal(personalNotes.response.status, 200);
  const dinithiData = await request(app.baseUrl, '/api/app-data', { cookie: dinithi.cookie });
  assert.equal(Object.hasOwn(dinithiData.payload.values, 'notesByUser'), false);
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
  assert.equal(privateDataWrite.response.status, 200);
  const superuserPrivateData = await request(app.baseUrl, '/api/app-data', { cookie: superuser.cookie });
  assert.equal('pettyCashState' in superuserPrivateData.payload.values, true);

  const superuserGpsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: superuser.cookie,
    body: { key: 'financeGpsActivities', value: [] }
  });
  assert.equal(superuserGpsWrite.response.status, 200);

  const gpsEditor = await signIn(app.baseUrl, 'hansi');
  const gpsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: gpsEditor.cookie,
    body: { key: 'financeGpsActivities', value: [] }
  });
  assert.equal(gpsWrite.response.status, 200, JSON.stringify(gpsWrite.payload));

  const gpsMonthlyWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: gpsEditor.cookie,
    body: {
      key: 'financeGpsMonthlyActivities',
      value: [{
        ref: '1.1.1',
        p: 'P1',
        strategy: 'Daily collection',
        activity: 'Track collections',
        owner: 'Kanishka',
        ownerDetail: 'Kanishka with the accounts team',
        freq: 'Daily',
        due: '2027-03-31',
        kpi: 'Collection ratio',
        evidence: 'Daily report',
        target: 70,
        unit: '%',
        calcMode: 'average',
        dec: 65,
        jan: null,
        feb: null,
        mar: null,
        status: 'On track',
        verified: false
      }]
    }
  });
  assert.equal(gpsMonthlyWrite.response.status, 200, JSON.stringify(gpsMonthlyWrite.payload));

  const invalidGpsMonthlyWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: gpsEditor.cookie,
    body: {
      key: 'financeGpsMonthlyActivities',
      value: [{ ref: 'invalid', target: 'not-a-number' }]
    }
  });
  assert.equal(invalidGpsMonthlyWrite.response.status, 400);

  const invalidGpsEvidenceWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: gpsEditor.cookie,
    body: {
      key: 'financeGpsMonthlyActivities',
      value: [{
        ref: '1.1.1',
        p: 'P1',
        strategy: 'Daily collection',
        activity: 'Track collections',
        owner: 'Kanishka',
        freq: 'Daily',
        due: '2027-03-31',
        kpi: 'Collection ratio',
        evidence: 'Daily report',
        target: 70,
        unit: '%',
        calcMode: 'average',
        dec: null,
        jan: null,
        feb: null,
        mar: null,
        status: 'On track',
        verified: 'yes'
      }]
    }
  });
  assert.equal(invalidGpsEvidenceWrite.response.status, 400);

  const gpsSettingsWrite = await request(app.baseUrl, '/api/app-data', {
    method: 'PUT',
    cookie: gpsEditor.cookie,
    body: {
      key: 'financeGpsSettings',
      value: {
        customEmployees: ['Kanishka'],
        customStrategies: { P1: [], P2: [], P3: [], P4: [] },
        planVersion: 'fy-2026-27-final-v1'
      }
    }
  });
  assert.equal(gpsSettingsWrite.response.status, 200, JSON.stringify(gpsSettingsWrite.payload));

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
});

test('leave requests enforce covering then manager approval and expose only approved leave department-wide', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-leave-workflow-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const employee = await signIn(app.baseUrl, 'shani');
  const covering = await signIn(app.baseUrl, 'hansi');
  const manager = await signIn(app.baseUrl, 'rangika');
  const observer = await signIn(app.baseUrl, 'charuka');
  const futureDate = days => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const startDate = futureDate(35);
  const endDate = futureDate(37);

  const created = await request(app.baseUrl, '/api/leaves', {
    method: 'POST',
    cookie: employee.cookie,
    body: {
      leaveType: 'Annual',
      startDate,
      endDate,
      reason: 'Annual family leave',
      coveringPersonId: 'hansi'
    }
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.payload));
  const requestId = created.payload.request.id;
  assert.equal(created.payload.request.status, 'pending_covering');

  const duplicate = await request(app.baseUrl, '/api/leaves', {
    method: 'POST',
    cookie: employee.cookie,
    body: {
      leaveType: 'Casual',
      startDate: futureDate(36),
      endDate: futureDate(36),
      reason: 'Overlapping dates',
      coveringPersonId: 'hansi'
    }
  });
  assert.equal(duplicate.response.status, 409);

  const unauthorizedFirstApproval = await request(app.baseUrl, `/api/leaves/${requestId}/action`, {
    method: 'POST',
    cookie: observer.cookie,
    body: { action: 'approve', comment: '' }
  });
  assert.equal(unauthorizedFirstApproval.response.status, 403);

  const coveringApproval = await request(app.baseUrl, `/api/leaves/${requestId}/action`, {
    method: 'POST',
    cookie: covering.cookie,
    body: { action: 'approve', comment: 'Coverage confirmed.' }
  });
  assert.equal(coveringApproval.response.status, 200);
  assert.equal(coveringApproval.payload.request.status, 'pending_manager');
  assert.equal(coveringApproval.payload.request.currentApproverId, 'rangika');

  const unauthorizedFinalApproval = await request(app.baseUrl, `/api/leaves/${requestId}/action`, {
    method: 'POST',
    cookie: observer.cookie,
    body: { action: 'approve', comment: '' }
  });
  assert.equal(unauthorizedFinalApproval.response.status, 403);

  const managerApproval = await request(app.baseUrl, `/api/leaves/${requestId}/action`, {
    method: 'POST',
    cookie: manager.cookie,
    body: { action: 'approve', comment: 'Approved.' }
  });
  assert.equal(managerApproval.response.status, 200);
  assert.equal(managerApproval.payload.request.status, 'approved');
  assert.equal(managerApproval.payload.request.history.length, 3);

  const departmentRequests = await request(app.baseUrl, '/api/leaves', { cookie: observer.cookie });
  assert.equal(
    departmentRequests.payload.requests.find(item => item.id === requestId)?.status,
    'approved'
  );
  const managerNotifications = await request(app.baseUrl, '/api/notifications', { cookie: manager.cookie });
  assert.ok(managerNotifications.payload.notifications.some(item => item.type === 'manager_approval_required'));
  const employeeNotifications = await request(app.baseUrl, '/api/notifications', { cookie: employee.cookie });
  assert.ok(employeeNotifications.payload.notifications.some(item => item.type === 'leave_approved'));

  const birthdaySave = await request(app.baseUrl, '/api/profile', {
    method: 'PUT',
    cookie: employee.cookie,
    body: { dateOfBirth: '1994-11-11' }
  });
  assert.equal(birthdaySave.response.status, 200);
  const observerProfile = await request(app.baseUrl, '/api/profile', { cookie: observer.cookie });
  assert.equal(observerProfile.payload.dateOfBirth, '');
  assert.ok(observerProfile.payload.birthdays.some(item =>
    item.userId === 'shani' && item.monthDay === '11-11'
  ));

  const publicEvent = await request(app.baseUrl, '/api/calendar-events', {
    method: 'POST',
    cookie: manager.cookie,
    body: {
      date: futureDate(40),
      type: 'task',
      title: 'Department close review',
      assignedToId: 'everyone'
    }
  });
  assert.equal(publicEvent.response.status, 201);
  const sharedEvents = await request(app.baseUrl, '/api/calendar-events', { cookie: observer.cookie });
  assert.ok(sharedEvents.payload.events.some(event => event.id === publicEvent.payload.event.id));
});

test('notification center includes daily wellness and deduplicated job schedule events', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'fli-notifications-'));
  const app = await createTestServer(path.join(directory, 'pinnacle.sqlite'));
  t.after(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const employee = await signIn(app.baseUrl, 'shani');
  assert.equal(employee.response.status, 200);

  const firstList = await request(app.baseUrl, '/api/notifications', { cookie: employee.cookie });
  const secondList = await request(app.baseUrl, '/api/notifications', { cookie: employee.cookie });
  assert.equal(firstList.payload.notifications.filter(item => item.type === 'daily_wellness').length, 1);
  assert.equal(secondList.payload.notifications.filter(item => item.type === 'daily_wellness').length, 1);

  const jobNotification = {
    type: 'job_started',
    title: 'Scheduled job starting now',
    message: 'Cash entries starts now (08:30 AM - 08:50 AM).',
    entityId: 'job-1:2026-12-05:start'
  };
  const firstCreate = await request(app.baseUrl, '/api/notifications', {
    method: 'POST',
    cookie: employee.cookie,
    body: jobNotification
  });
  const duplicateCreate = await request(app.baseUrl, '/api/notifications', {
    method: 'POST',
    cookie: employee.cookie,
    body: jobNotification
  });
  assert.equal(firstCreate.response.status, 201);
  assert.equal(duplicateCreate.response.status, 201);
  assert.equal(duplicateCreate.payload.notification.id, firstCreate.payload.notification.id);

  const invalidType = await request(app.baseUrl, '/api/notifications', {
    method: 'POST',
    cookie: employee.cookie,
    body: { ...jobNotification, type: 'leave_approved' }
  });
  assert.equal(invalidType.response.status, 400);
});
