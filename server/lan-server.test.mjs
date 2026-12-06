import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createLanFileDropServer } from './lan-server.mjs';

test('LAN file drop requires its access code and supports shared file lifecycle', async t => {
  const rootDirectory = await mkdtemp(path.join(os.tmpdir(), 'fli-file-drop-'));
  const distDirectory = path.join(rootDirectory, 'dist');
  await mkdir(path.join(distDirectory, 'assets'), { recursive: true });
  await writeFile(path.join(distDirectory, 'index.html'), '<main>FLi</main>');
  await writeFile(path.join(distDirectory, 'assets', 'app.js'), 'export {};');

  const { server } = await createLanFileDropServer({
    rootDirectory,
    distDirectory,
    dataDirectory: path.join(rootDirectory, 'uploads'),
    accessCode: 'TEST-CODE-123',
    maxFileBytes: 4,
    maxStorageBytes: 8
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
    await rm(rootDirectory, { recursive: true, force: true });
  });

  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const auth = { Authorization: 'Bearer TEST-CODE-123' };

  const statusResponse = await fetch(`${origin}/api/file-drop/status`);
  assert.equal(statusResponse.status, 200);
  assert.equal((await statusResponse.json()).online, true);

  const unauthorized = await fetch(`${origin}/api/file-drop/files`);
  assert.equal(unauthorized.status, 401);

  const uploadResponse = await fetch(
    `${origin}/api/file-drop/files?name=${encodeURIComponent('../daily.txt')}&category=Cashflow`,
    {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/octet-stream' },
      body: 'data'
    }
  );
  assert.equal(uploadResponse.status, 201);
  const { file } = await uploadResponse.json();
  assert.equal(file.name, 'daily.txt');
  assert.equal(file.category, 'Cashflow');
  assert.equal(file.bytes, 4);

  const oversized = await fetch(
    `${origin}/api/file-drop/files?name=large.txt&category=Other`,
    {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/octet-stream' },
      body: 'large'
    }
  );
  assert.equal(oversized.status, 413);

  const filesResponse = await fetch(`${origin}/api/file-drop/files`, { headers: auth });
  assert.equal(filesResponse.status, 200);
  assert.deepEqual((await filesResponse.json()).files.map(item => item.id), [file.id]);

  const downloadResponse = await fetch(
    `${origin}/api/file-drop/files/${file.id}/download`,
    { headers: auth }
  );
  assert.equal(downloadResponse.status, 200);
  assert.equal(downloadResponse.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(await downloadResponse.text(), 'data');

  const unauthenticatedDelete = await fetch(`${origin}/api/file-drop/files/${file.id}`, {
    method: 'DELETE'
  });
  assert.equal(unauthenticatedDelete.status, 401);

  const deleteResponse = await fetch(`${origin}/api/file-drop/files/${file.id}`, {
    method: 'DELETE',
    headers: auth
  });
  assert.equal(deleteResponse.status, 200);
  assert.deepEqual((await (await fetch(`${origin}/api/file-drop/files`, { headers: auth })).json()).files, []);

  const scriptResponse = await fetch(`${origin}/assets/app.js`);
  assert.equal(scriptResponse.headers.get('content-type'), 'text/javascript; charset=utf-8');
  const routeResponse = await fetch(`${origin}/dashboard`);
  assert.equal(routeResponse.headers.get('content-type'), 'text/html; charset=utf-8');
});
