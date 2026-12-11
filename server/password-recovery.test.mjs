import assert from 'node:assert/strict';
import test from 'node:test';
import { sendPasswordRecoveryCode } from './password-recovery.mjs';

test('password recovery mail is sent through Resend to the supplied registered account email', async () => {
  const previousApiKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.EMAIL_FROM;
  const previousFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = 'test-resend-key';
  process.env.EMAIL_FROM = 'FLi Pinnacle <noreply@example.com>';
  let requestUrl;
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return { ok: true, status: 200 };
  };
  try {
    await sendPasswordRecoveryCode({
      to: 'registered@example.com',
      code: '01234567'
    });

    assert.equal(requestUrl, 'https://api.resend.com/emails');
    assert.equal(requestOptions.headers.Authorization, 'Bearer test-resend-key');
    assert.deepEqual(JSON.parse(requestOptions.body).to, ['registered@example.com']);
    assert.match(JSON.parse(requestOptions.body).text, /01234567/);
  } finally {
    if (previousApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousApiKey;
    if (previousFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousFrom;
    globalThis.fetch = previousFetch;
  }
});

test('password recovery mail reports provider failures without returning provider details', async () => {
  const previousApiKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.EMAIL_FROM;
  const previousFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = 'test-resend-key';
  process.env.EMAIL_FROM = 'FLi Pinnacle <noreply@example.com>';
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    await assert.rejects(
      sendPasswordRecoveryCode({ to: 'registered@example.com', code: '01234567' }),
      /provider returned 503/
    );
  } finally {
    if (previousApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousApiKey;
    if (previousFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousFrom;
    globalThis.fetch = previousFetch;
  }
});
