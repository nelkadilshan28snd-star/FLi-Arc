import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getInitialAccountPassword,
  validateSuperuserInitialPassword
} from './initial-credentials.mjs';

test('local database setup keeps its development-only default password', () => {
  assert.equal(getInitialAccountPassword({ env: {} }), '1234');
});

test('Vercel database setup requires a strong initial password', () => {
  assert.throws(
    () => getInitialAccountPassword({ env: { VERCEL: '1' } }),
    /Set INITIAL_ACCOUNT_PASSWORD in Vercel/
  );
  assert.throws(
    () => getInitialAccountPassword({
      env: { VERCEL: '1', INITIAL_ACCOUNT_PASSWORD: 'too-short' }
    }),
    /at least 12|between 12 and 128/
  );
  assert.equal(
    getInitialAccountPassword({
      env: { VERCEL: '1', INITIAL_ACCOUNT_PASSWORD: 'a-secure-seed-password' }
    }),
    'a-secure-seed-password'
  );
});

test('Vercel Super User bootstrap passwords must be strong', () => {
  assert.throws(
    () => validateSuperuserInitialPassword('short', { VERCEL: '1' }),
    /between 12 and 128/
  );
  assert.doesNotThrow(() =>
    validateSuperuserInitialPassword('a-secure-superuser-password', { VERCEL: '1' })
  );
});
