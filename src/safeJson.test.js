import assert from 'node:assert/strict';
import test from 'node:test';
import { safeReadJson } from './safeJson.js';

test('hides non-JSON server responses', async () => {
  const response = new Response('<html>Internal deployment details</html>', { status: 404 });

  await assert.rejects(
    safeReadJson(response),
    error => {
      assert.equal(error.message, 'The server could not complete your request. Please try again later.');
      assert.doesNotMatch(error.message, /deployment details/);
      return true;
    }
  );
});

test('hides server error response details', async () => {
  const response = Response.json({ error: 'Database host and query details' }, { status: 500 });

  await assert.rejects(
    safeReadJson(response),
    error => {
      assert.equal(error.message, 'The server could not complete your request. Please try again later.');
      assert.doesNotMatch(error.message, /Database host/);
      return true;
    }
  );
});

test('preserves user-actionable client errors', async () => {
  const response = Response.json({ error: 'Invalid employee ID or password.' }, { status: 401 });

  assert.deepEqual(await safeReadJson(response), { error: 'Invalid employee ID or password.' });
});
