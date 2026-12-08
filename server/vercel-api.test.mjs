import assert from 'node:assert/strict';
import test from 'node:test';
import handleVercelApi from './vercel-api.mjs';

test('Vercel auth reports missing persistent storage instead of accepting arbitrary credentials', async () => {
  const previousPostgresUrl = process.env.POSTGRES_URL;
  const previousDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.DATABASE_URL;
  try {
    const response = {
      statusCode: 0,
      headers: {},
      body: '',
      writeHead(statusCode, headers) {
        this.statusCode = statusCode;
        this.headers = headers;
      },
      end(body) {
        this.body = body;
      }
    };

    await handleVercelApi({
      url: '/api/auth/login',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { identifier: 'FLI-FIN-001', password: '1234' }
    }, response);

    assert.equal(response.statusCode, 503);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.equal(
      JSON.parse(response.body).error,
      'The server could not complete your request. Please try again later.'
    );
  } finally {
    if (previousPostgresUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = previousPostgresUrl;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
  }
});
