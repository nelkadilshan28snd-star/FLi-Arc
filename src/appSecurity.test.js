import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewPettyCash,
  isPettyCashLowBalance,
  getPettyCashFor,
  canViewMorningReadiness,
  sanitizeWidgetPreferences,
  validateMonthEndTransition,
  validateMonthEndDates,
  canManageMonthEndItems,
  canManageFacilities1414,
  canEditFinanceGps,
  sanitizeMonthEndItems,
  sanitizeQuickLinks,
  validateProfilePhoto,
  canEditProfile,
  createPettyCashPdf,
  PETTY_CASH_JOB,
  PETTY_CASH_FLOAT,
  createInitialPettyCashState,
  sanitizePettyCashState,
  recordPettyCashExpense,
  createPettyCashTopUpRequest,
  reviewPettyCashTopUp,
  getPettyCashTopUpRequestsFor
} from './appSecurity.js';

test('petty cash is visible to Dinithi and the Super User', () => {
  assert.equal(canViewPettyCash({ id: 'dinithi' }), true);
  assert.equal(canViewPettyCash({ id: 'superuser', isSuperUser: true }), true);
  assert.equal(canViewPettyCash({ id: 'hansi', isAdmin: true }), false);
  assert.throws(() => getPettyCashFor({ id: 'hansi' }), /Forbidden/);
  assert.equal(getPettyCashFor({ id: 'superuser', isSuperUser: true }).id, PETTY_CASH_JOB.id);
  assert.equal(PETTY_CASH_JOB.balance, PETTY_CASH_FLOAT);
});

test('Dinithi and the Super User can pass petty-cash expenses within the available float', () => {
  const { job } = createInitialPettyCashState();
  const updated = recordPettyCashExpense(
    { id: 'dinithi' },
    job,
    {
      date: '2026-12-01',
      description: 'Office supplies',
      amount: 2500,
      reference: 'RCPT-25'
    }
  );

  assert.equal(updated.balance, PETTY_CASH_FLOAT - 2500);
  assert.equal(updated.transactions[0].date, '2026-12-01');
  assert.equal(updated.transactions[0].description, 'Office supplies');
  assert.equal(updated.transactions[0].type, 'expense');
  assert.equal(updated.transactions[0].amount, 2500);
  assert.equal(updated.transactions[0].reference, 'RCPT-25');
  const superuserUpdate = recordPettyCashExpense(
    { id: 'superuser', isSuperUser: true },
    job,
    {
      date: '2026-12-01',
      description: 'Super User entry',
      amount: 1000
    }
  );
  assert.equal(superuserUpdate.balance, PETTY_CASH_FLOAT - 1000);
  assert.throws(
    () => recordPettyCashExpense({ id: 'mahasen' }, job, {
      date: '2026-12-01',
      description: 'Unauthorized',
      amount: 1
    }),
    /Only Dinithi/
  );
  assert.throws(
    () => recordPettyCashExpense({ id: 'dinithi' }, job, {
      date: '2026-12-01',
      description: 'Over budget',
      amount: PETTY_CASH_FLOAT + 1
    }),
    /cannot exceed/
  );
});

test('petty-cash low-balance reminder starts below LKR 10,000', () => {
  assert.equal(isPettyCashLowBalance({ balance: 10001 }), false);
  assert.equal(isPettyCashLowBalance({ balance: 10000 }), false);
  assert.equal(isPettyCashLowBalance({ balance: 9999 }), true);
  assert.equal(isPettyCashLowBalance({ balance: '9999' }), false);
});

test('morning readiness uses assignment identities', () => {
  assert.equal(canViewMorningReadiness({ id: 'dinithi' }), true);
  assert.equal(canViewMorningReadiness({ id: 'shani' }), true);
  assert.equal(canViewMorningReadiness({ id: 'dilshan' }), false);
  assert.equal(canViewMorningReadiness({ id: 'superuser', isSuperUser: true }), true);
});

test('widget preferences never retain restricted widgets', () => {
  const prefs = sanitizeWidgetPreferences(
    { id: 'dilshan' },
    { visible: ['petty-cash', 'calendar', 'morning-readiness'], order: ['petty-cash', 'calendar'] }
  );
  assert.equal(prefs.visible.includes('petty-cash'), false);
  assert.equal(prefs.visible.includes('morning-readiness'), false);
});

test('quick links are normalized and accept only unique HTTP or HTTPS portals', () => {
  assert.deepEqual(
    sanitizeQuickLinks([{
      id: ' operations ',
      name: ' Operations ',
      desc: ' Company portal ',
      url: 'https://operations.snap.lk/',
      tag: ' Work '
    }]),
    [{
      id: 'operations',
      name: 'Operations',
      desc: 'Company portal',
      url: 'https://operations.snap.lk/',
      tag: 'Work'
    }]
  );
  assert.throws(() => sanitizeQuickLinks([{
    id: 'bad',
    name: 'Unsafe',
    desc: 'Invalid scheme',
    url: 'javascript:alert(1)',
    tag: 'Test'
  }]), /HTTP or HTTPS/);
  assert.throws(() => sanitizeQuickLinks([
    { id: 'same', name: 'One', desc: 'First', url: 'https://one.example', tag: 'Test' },
    { id: 'same', name: 'Two', desc: 'Second', url: 'https://two.example', tag: 'Test' }
  ]), /HTTP or HTTPS/);
});

test('widget visibility and ordering preferences are preserved', () => {
  const prefs = sanitizeWidgetPreferences(
    { id: 'dilshan' },
    { version: 7, visible: ['calendar'], order: ['calendar', 'greeting', 'calendar'] }
  );
  assert.equal(prefs.visible.includes('calendar'), true);
  assert.equal(prefs.visible.includes('staff-directory'), false);
  assert.equal(prefs.visible.includes('strategy-achievement'), false);
  assert.equal(prefs.visible.includes('target-risk'), false);
  assert.equal(prefs.order.includes('staff-directory'), true);
  assert.equal(prefs.order[0], 'calendar');
  assert.equal(new Set(prefs.order).size, prefs.order.length);
  const hidden = sanitizeWidgetPreferences(
    { id: 'dilshan' },
    { ...prefs, visible: ['calendar'] }
  );
  assert.deepEqual(hidden.visible, ['calendar']);
});

test('Office Wi-Fi File Drop is available as a dashboard widget by default', () => {
  const prefs = sanitizeWidgetPreferences({ id: 'rangika' }, null);
  assert.equal(prefs.visible.includes('wifi-drop'), true);
  assert.equal(prefs.order.includes('wifi-drop'), true);
  assert.equal(prefs.visible.includes('staff-directory'), true);
  assert.equal(prefs.order.includes('staff-directory'), true);
  assert.equal(prefs.visible.includes('strategy-achievement'), true);
  assert.equal(prefs.order.includes('target-risk'), true);
  assert.equal(prefs.visible.includes('finance-gps-summary'), false);
  assert.equal(prefs.visible.includes('collectionpulse-summary'), true);
  assert.equal(prefs.order.includes('collectionpulse-summary'), true);
  const otherUserPrefs = sanitizeWidgetPreferences({ id: 'dilshan' }, JSON.parse(JSON.stringify(prefs)));
  assert.equal(otherUserPrefs.visible.includes('wifi-drop'), true);
  assert.equal(otherUserPrefs.visible.includes('petty-cash'), false);
  assert.equal(otherUserPrefs.visible.includes('morning-readiness'), false);
});

test('New dashboard widgets migrate into existing dashboards and remain hideable', () => {
  const legacy = sanitizeWidgetPreferences(
    { id: 'rangika' },
    { version: 1, visible: ['calendar', 'staff-directory'], order: ['calendar', 'staff-directory'] }
  );
  assert.equal(legacy.version, 7);
  assert.equal(legacy.visible.includes('staff-directory'), true);
  assert.equal(legacy.order.includes('staff-directory'), true);
  assert.equal(legacy.visible.includes('strategy-achievement'), true);
  assert.equal(legacy.visible.includes('target-risk'), true);
  assert.equal(legacy.visible.includes('collectionpulse-summary'), true);

  const hidden = sanitizeWidgetPreferences(
    { id: 'rangika' },
    { ...legacy, visible: ['calendar'] }
  );
  assert.equal(hidden.visible.includes('strategy-achievement'), false);
  assert.equal(hidden.visible.includes('target-risk'), false);
  assert.equal(hidden.visible.includes('collectionpulse-summary'), false);
});

test('month-end submission and approval enforce roles and dates', () => {
  const item = {
    ownerId: 'dinithi',
    approverId: 'hansi',
    assignmentDate: '2026-11-20',
    deadlineDate: '2026-11-30'
  };
  assert.equal(validateMonthEndTransition({ id: 'dinithi' }, item, 'submitted'), true);
  assert.throws(() => validateMonthEndTransition({ id: 'shani' }, item, 'submitted'), /assigned person/);
  assert.throws(() => validateMonthEndTransition({ id: 'dinithi' }, item, 'approved'), /approver/);
  assert.equal(validateMonthEndTransition({ id: 'hansi' }, item, 'approved'), true);
});

test('only Thamasha Hansi and Rangika can manage month-end jobs', () => {
  assert.equal(canManageMonthEndItems({ id: 'hansi' }), true);
  assert.equal(canManageMonthEndItems({ id: 'rangika', isAdmin: true }), true);
  assert.equal(canManageMonthEndItems({ id: 'superuser', isSuperUser: true }), true);
  assert.equal(canManageMonthEndItems({ id: 'mahasen', isAdmin: true }), false);
  assert.equal(canManageMonthEndItems({ id: 'dinithi' }), false);
  assert.equal(validateMonthEndDates('2026-11-20', '2026-11-30'), true);
  assert.throws(() => validateMonthEndDates('2026-11-31', '2026-12-01'), /valid assignment and deadline dates/);
  assert.throws(() => validateMonthEndDates('2026-11-30', '2026-11-20'), /on or after/);

  const items = sanitizeMonthEndItems([
    {
      id: 'me-test',
      title: 'Cash flow close',
      ownerId: 'dinithi',
      assignmentDate: '2026-11-20',
      deadlineDate: '2026-11-30',
      approverId: 'hansi',
      dependency: 'Bank reconciliation',
      status: 'pending',
      audit: []
    },
    { id: 'invalid', assignmentDate: '2026-11-31' }
  ]);
  assert.deepEqual(items.map(item => item.id), ['me-test']);
  assert.deepEqual(sanitizeMonthEndItems([]), []);
});

test('FLI 1414 edit access is limited to the five assigned users', () => {
  for (const id of ['nayomi', 'mahasen', 'kanishka', 'hansi', 'rangika']) {
    assert.equal(canManageFacilities1414({ id }), true);
  }
  assert.equal(canManageFacilities1414({ id: 'dinithi', isAdmin: true }), false);
  assert.equal(canManageFacilities1414({ id: 'superuser', isSuperUser: true }), true);
  assert.equal(
    sanitizeWidgetPreferences({ id: 'dinithi' }, null).visible.includes('finance-1414'),
    false
  );
});

test('Finance 1414 GPS editing is limited to Rangika, Hansi, and Nayomi', () => {
  for (const id of ['rangika', 'hansi', 'nayomi']) {
    assert.equal(canEditFinanceGps({ id }), true);
  }
  for (const id of ['mahasen', 'kanishka', 'dilshan']) {
    assert.equal(canEditFinanceGps({ id }), false);
  }
  assert.equal(canEditFinanceGps({ id: 'superuser', isSuperUser: true }), true);
});

test('FLI 1414 summary is excluded from default and saved dashboard widgets', () => {
  const actor = { id: 'dinithi' };
  for (const preferences of [
    null,
    { visible: ['finance-1414'], order: ['finance-1414'] }
  ]) {
    const sanitized = sanitizeWidgetPreferences(actor, preferences);
    assert.equal(sanitized.visible.includes('finance-1414'), false);
    assert.equal(sanitized.order.includes('finance-1414'), false);
  }
});

test('PDF report contains the private job and recent transactions', () => {
  const pdf = createPettyCashPdf(PETTY_CASH_JOB);
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /Petty Cash Float Count/);
  assert.match(pdf, /Office stationery reimbursement/);
  assert.match(pdf, /%%EOF$/);
});

test('Mahasen and the Super User can request petty-cash top-ups with authorized reviews', () => {
  const initial = createInitialPettyCashState();
  assert.throws(
    () => createPettyCashTopUpRequest({ id: 'mahasen' }, initial.job, []),
    /No replenishment is needed/
  );
  const spent = recordPettyCashExpense(
    { id: 'dinithi' },
    initial.job,
    {
      date: '2026-12-01',
      description: 'Office purchase',
      amount: 12500
    }
  );
  const request = createPettyCashTopUpRequest(
    { id: 'mahasen' },
    spent,
    [],
    '2026-12-01T10:00:00.000Z'
  );

  assert.equal(request.targetBalance, PETTY_CASH_FLOAT);
  assert.equal('amount' in request, false);
  assert.equal('balance' in getPettyCashTopUpRequestsFor({ id: 'mahasen' }, [request])[0], false);
  assert.equal(getPettyCashTopUpRequestsFor({ id: 'rangika' }, [request]).length, 0);
  const superuserRequest = createPettyCashTopUpRequest(
    { id: 'superuser', isSuperUser: true },
    spent,
    [request],
    '2026-12-01T10:05:00.000Z'
  );
  assert.equal(
    getPettyCashTopUpRequestsFor({ id: 'superuser', isSuperUser: true }, [request, superuserRequest]).length,
    2
  );
  assert.throws(
    () => getPettyCashFor({ id: 'mahasen' }, spent),
    /Forbidden/
  );
  assert.throws(
    () => reviewPettyCashTopUp({ id: 'rangika', isAdmin: true }, spent, request, 'approved'),
    /designated superior/
  );

  const approved = reviewPettyCashTopUp({ id: 'hansi' }, spent, request, 'approved');
  assert.equal(approved.job.balance, PETTY_CASH_FLOAT);
  assert.equal(approved.job.transactions[0].type, 'top-up');
  assert.equal(approved.job.transactions[0].amount, 12500);
  assert.equal(approved.request.status, 'approved');
  assert.throws(
    () => getPettyCashFor({ id: 'hansi' }, approved.job),
    /Forbidden/
  );
  const superuserApproved = reviewPettyCashTopUp(
    { id: 'superuser', isSuperUser: true },
    spent,
    superuserRequest,
    'approved'
  );
  assert.equal(superuserApproved.job.balance, PETTY_CASH_FLOAT);
});

test('top-up rejection requires a reason and sanitized requests do not expose the balance', () => {
  const initial = createInitialPettyCashState();
  const spent = recordPettyCashExpense(
    { id: 'dinithi' },
    initial.job,
    {
      date: '2026-12-01',
      description: 'Office purchase',
      amount: 1
    }
  );
  const request = createPettyCashTopUpRequest({ id: 'mahasen' }, spent, []);

  assert.throws(
    () => createPettyCashTopUpRequest({ id: 'mahasen' }, spent, [request]),
    /already awaiting approval/
  );
  assert.throws(
    () => reviewPettyCashTopUp({ id: 'hansi' }, spent, request, 'rejected'),
    /reason/
  );
  const rejected = reviewPettyCashTopUp(
    { id: 'hansi' },
    spent,
    request,
    'rejected',
    'Please attach the float count.'
  );
  assert.equal(rejected.job.balance, PETTY_CASH_FLOAT - 1);
  assert.equal(rejected.request.status, 'rejected');
  assert.equal(rejected.request.reviewNote, 'Please attach the float count.');

  const sanitized = sanitizePettyCashState({
    job: { ...initial.job, ownerId: 'mahasen', approverId: 'rangika' },
    topUpRequests: [{ ...request, requestedAmount: 12500 }]
  });
  assert.equal(sanitized.job.ownerId, 'dinithi');
  assert.equal(sanitized.job.approverId, 'hansi');
  assert.equal('requestedAmount' in sanitized.topUpRequests[0], false);
});

test('profile photo validation and profile edit permissions are enforced', () => {
  assert.equal(validateProfilePhoto({ type: 'image/png', size: 1000 }).valid, true);
  assert.equal(validateProfilePhoto({ type: 'image/svg+xml', size: 1000 }).valid, false);
  assert.equal(validateProfilePhoto({ type: 'image/jpeg', size: 3 * 1024 * 1024 }).valid, false);
  assert.equal(canEditProfile({ id: 'dinithi' }, 'dinithi'), true);
  assert.equal(canEditProfile({ id: 'dinithi' }, 'shani'), false);
  assert.equal(canEditProfile({ id: 'rangika', isAdmin: true }, 'shani'), true);
});
