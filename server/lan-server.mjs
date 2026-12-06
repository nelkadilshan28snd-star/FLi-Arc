import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createAppDatabase } from './app-database.mjs';

const DEFAULT_PORT = 4173;
const DEFAULT_MAX_FILE_BYTES = 250 * 1024 * 1024;
const DEFAULT_MAX_STORAGE_BYTES = 2 * 1024 * 1024 * 1024;
const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function jsonResponse(response, status, value) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(value));
}

function cleanFileName(value) {
  const normalized = String(value || 'shared-file').replace(/[\\/]/g, '/');
  const name = Array.from(path.posix.basename(normalized))
    .filter(character => {
      const codePoint = character.codePointAt(0);
      return codePoint > 31 && codePoint !== 127;
    })
    .join('')
    .trim()
    .slice(0, 180);
  return name && name !== '.' && name !== '..' ? name : 'shared-file';
}

function safeCodeEquals(provided, expected) {
  const providedHash = createHash('sha256').update(String(provided || '')).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

async function loadOrCreateAccessCode(dataDirectory) {
  const codePath = path.join(dataDirectory, 'access-code.txt');
  try {
    const stored = (await readFile(codePath, 'utf8')).trim();
    if (!stored) throw new Error('LAN file-drop access code file is empty.');
    return stored;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const code = Array.from({ length: 12 }, () =>
    ACCESS_CODE_ALPHABET[randomInt(ACCESS_CODE_ALPHABET.length)]
  ).join('');
  try {
    await writeFile(codePath, `${code}\n`, { flag: 'wx', mode: 0o600 });
    return code;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return (await readFile(codePath, 'utf8')).trim();
  }
}

async function loadManifest(manifestPath) {
  try {
    const parsed = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (!Array.isArray(parsed)) {
      throw new Error('LAN file-drop metadata must be a JSON array.');
    }
    return parsed;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function localAddresses() {
  const addresses = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address);
    }
  }
  return [...new Set(addresses)];
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.css': 'text/css; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.json': 'application/json',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.zip': 'application/zip'
  };
  return types[ext] || 'application/octet-stream';
}

export async function createLanFileDropServer(options = {}) {
  const rootDirectory = path.resolve(options.rootDirectory || process.cwd());
  const distDirectory = path.resolve(options.distDirectory || path.join(rootDirectory, 'dist'));
  const dataDirectory = path.resolve(options.dataDirectory || path.join(rootDirectory, 'data', 'file-drop'));
  const maxFileBytes = options.maxFileBytes || DEFAULT_MAX_FILE_BYTES;
  const maxStorageBytes = options.maxStorageBytes || DEFAULT_MAX_STORAGE_BYTES;
  await mkdir(dataDirectory, { recursive: true });
  const appDatabase = await createAppDatabase({
    databasePath: options.databasePath || path.join(rootDirectory, 'data', 'pinnacle.sqlite'),
    initialPassword: options.initialPassword
  });

  const accessCode = options.accessCode || await loadOrCreateAccessCode(dataDirectory);
  const manifestPath = path.join(dataDirectory, 'files.json');
  let files = await loadManifest(manifestPath);
  let reservedBytes = 0;
  let saveQueue = Promise.resolve();
  const authFailures = new Map();

  const saveFiles = (update) => {
    const operation = saveQueue.then(async () => {
      const nextFiles = update(files);
      const tempPath = `${manifestPath}.${randomUUID()}.tmp`;
      await writeFile(tempPath, JSON.stringify(nextFiles, null, 2), { mode: 0o600 });
      await rename(tempPath, manifestPath);
      files = nextFiles;
      return files;
    });
    saveQueue = operation.catch(() => {});
    return operation;
  };

  const authenticate = (request, response) => {
    const address = request.socket.remoteAddress || 'unknown';
    const failures = authFailures.get(address);
    if (failures && failures.count >= 8 && failures.until > Date.now()) {
      jsonResponse(response, 429, { error: 'Too many incorrect access-code attempts. Try again later.' });
      return false;
    }

    const authHeader = request.headers.authorization || '';
    const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!safeCodeEquals(provided, accessCode)) {
      const next = failures && failures.until > Date.now()
        ? { count: failures.count + 1, until: failures.until }
        : { count: 1, until: Date.now() + 15 * 60 * 1000 };
      authFailures.set(address, next);
      jsonResponse(response, 401, { error: 'Enter the Office Wi-Fi File Drop access code.' });
      return false;
    }

    authFailures.delete(address);
    return true;
  };

  const handleApi = async (request, response, requestUrl) => {
    const pathname = requestUrl.pathname;

    if (pathname === '/api/file-drop/status' && request.method === 'GET') {
      return jsonResponse(response, 200, {
        online: true,
        maxFileBytes,
        maxStorageBytes,
        filesCount: files.length
      });
    }

    if (!pathname.startsWith('/api/file-drop/')) {
      return jsonResponse(response, 404, { error: 'Not found.' });
    }
    if (!authenticate(request, response)) return;

    if (pathname === '/api/file-drop/files' && request.method === 'GET') {
      const sharedFiles = [...files].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return jsonResponse(response, 200, { files: sharedFiles });
    }

    if (pathname === '/api/file-drop/files' && request.method === 'POST') {
      const declaredLength = Number(request.headers['content-length']);
      if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
        request.resume();
        return jsonResponse(response, 411, { error: 'The upload must include a known file size.' });
      }
      if (declaredLength > maxFileBytes) {
        request.resume();
        return jsonResponse(response, 413, { error: `Files must be ${Math.floor(maxFileBytes / 1024 / 1024)} MB or smaller.` });
      }
      const storedBytes = files.reduce((total, file) => total + file.bytes, 0);
      if (storedBytes + reservedBytes + declaredLength > maxStorageBytes) {
        request.resume();
        return jsonResponse(response, 507, { error: 'The office file-drop storage is full. Remove older shared files first.' });
      }

      const category = (requestUrl.searchParams.get('category') || 'Other').trim();
      if (!category ||
        category.length > 40) {
        request.resume();
        return jsonResponse(response, 400, { error: 'The upload details are invalid.' });
      }

      const id = randomUUID();
      const name = cleanFileName(requestUrl.searchParams.get('name'));
      const filePath = path.join(dataDirectory, `${id}.blob`);
      reservedBytes += declaredLength;
      const output = createWriteStream(filePath, { flags: 'wx', mode: 0o600 });
      let outputError = null;
      output.on('error', error => {
        outputError = error;
      });
      let actualLength = 0;
      try {
        for await (const chunk of request) {
          actualLength += chunk.length;
          if (actualLength > declaredLength || actualLength > maxFileBytes) {
            throw new Error('UPLOAD_SIZE_MISMATCH');
          }
          if (!output.write(chunk)) {
            await new Promise((resolve, reject) => {
              const onDrain = () => {
                output.removeListener('error', onError);
                resolve();
              };
              const onError = error => {
                output.removeListener('drain', onDrain);
                reject(error);
              };
              output.once('drain', onDrain);
              output.once('error', onError);
            });
          }
          if (outputError) throw outputError;
        }
        if (outputError) throw outputError;
        output.end();
        await finished(output);
        if (actualLength !== declaredLength) throw new Error('UPLOAD_SIZE_MISMATCH');

        const record = {
          id,
          name,
          category,
          bytes: actualLength,
          createdAt: new Date().toISOString()
        };
        await saveFiles(current => [...current, record]);
        return jsonResponse(response, 201, { file: record });
      } catch (error) {
        output.destroy();
        await rm(filePath, { force: true });
        if (error.message === 'UPLOAD_SIZE_MISMATCH') {
          return jsonResponse(response, 400, { error: 'The received file size did not match the declared size.' });
        }
        throw error;
      } finally {
        reservedBytes -= declaredLength;
      }
    }

    const downloadMatch = pathname.match(/^\/api\/file-drop\/files\/([0-9a-f-]+)\/download$/i);
    if (downloadMatch && request.method === 'GET') {
      const file = files.find(item => item.id === downloadMatch[1]);
      if (!file) {
        return jsonResponse(response, 404, { error: 'File not found.' });
      }
      const filePath = path.join(dataDirectory, `${file.id}.blob`);
      try {
        const fileInfo = await stat(filePath);
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          'Content-Length': fileInfo.size,
          'Content-Type': getMimeType(file.name),
          'X-Content-Type-Options': 'nosniff'
        });
        createReadStream(filePath).pipe(response);
      } catch (error) {
        if (error.code === 'ENOENT') return jsonResponse(response, 404, { error: 'File not found.' });
        throw error;
      }
      return;
    }

    const deleteMatch = pathname.match(/^\/api\/file-drop\/files\/([0-9a-f-]+)$/i);
    if (deleteMatch && request.method === 'DELETE') {
      const file = files.find(item => item.id === deleteMatch[1]);
      if (!file) {
        return jsonResponse(response, 404, { error: 'File not found.' });
      }
      await rm(path.join(dataDirectory, `${file.id}.blob`), { force: true });
      await saveFiles(current => current.filter(item => item.id !== file.id));
      return jsonResponse(response, 200, { deleted: true });
    }

    return jsonResponse(response, 404, { error: 'Not found.' });
  };

  const handleRequest = async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    let requestUrl;
    try {
      requestUrl = new URL(request.url || '/', 'http://localhost');
    } catch {
      return jsonResponse(response, 400, { error: 'Invalid request URL.' });
    }

    if (requestUrl.pathname.startsWith('/api/')) {
      try {
        if (await appDatabase.handleRequest(request, response, requestUrl)) return;
        await handleApi(request, response, requestUrl);
      } catch (error) {
        console.error('File-drop request failed:', error);
        if (!response.headersSent) {
          jsonResponse(response, 500, { error: 'The file-drop request could not be completed.' });
        } else {
          response.destroy(error);
        }
      }
      return;
    }

    if (!['GET', 'HEAD'].includes(request.method || '')) {
      return jsonResponse(response, 405, { error: 'Method not allowed.' });
    }

    let requestedPath;
    try {
      requestedPath = decodeURIComponent(requestUrl.pathname);
    } catch {
      return jsonResponse(response, 400, { error: 'Invalid path.' });
    }
    if (requestedPath.includes('\0')) {
      return jsonResponse(response, 400, { error: 'Invalid path.' });
    }

    const relativePath = requestedPath === '/' ? 'index.html' : requestedPath.replace(/^[/\\]+/, '');
    let filePath = path.resolve(distDirectory, relativePath);
    const distPrefix = `${distDirectory}${path.sep}`;
    if (filePath !== distDirectory && !filePath.startsWith(distPrefix)) {
      return jsonResponse(response, 400, { error: 'Invalid path.' });
    }

    try {
      const info = await stat(filePath);
      if (!info.isFile()) filePath = path.join(distDirectory, 'index.html');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      filePath = path.join(distDirectory, 'index.html');
    }

    try {
      const info = await stat(filePath);
      response.writeHead(200, {
        'Cache-Control': filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
        'Content-Length': info.size,
        'Content-Type': getMimeType(filePath)
      });
      if (request.method === 'HEAD') return response.end();
      createReadStream(filePath).pipe(response);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return jsonResponse(response, 503, { error: 'Build the app first with npm run build.' });
      }
      throw error;
    }
  };

  const server = createServer((request, response) => {
    void handleRequest(request, response);
  });
  server.once('close', () => appDatabase.close());

  return { server, accessCode, dataDirectory, databasePath: appDatabase.databasePath, maxFileBytes, maxStorageBytes };
}

function printLanInstructions(port, accessCode) {
  const addresses = localAddresses();
  console.log(`FLi Office Wi-Fi Speed File Drop listening on port ${port}.`);
  console.log(`Access code: ${accessCode}`);
  console.log('Open the app from devices on the same office Wi-Fi:');
  for (const address of addresses) {
    console.log(`  http://${address}:${port}`);
  }
  if (addresses.length === 0) {
    console.log(`  http://localhost:${port}`);
  }
  console.log('Keep this access code within the trusted office network.');
}

async function main() {
  const port = Number(process.env.FILE_DROP_PORT || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('FILE_DROP_PORT must be a valid TCP port.');
  }

  const { server, accessCode } = await createLanFileDropServer();
  server.on('error', error => {
    console.error('Could not start the LAN file-drop server:', error);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => printLanInstructions(port, accessCode));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error('Could not initialize the LAN file-drop server:', error);
    process.exitCode = 1;
  });
}
