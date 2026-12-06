import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');

const result = spawnSync(
  process.execPath,
  [
    viteCli,
    'build',
    'apps/facilities-repayment',
    '--config',
    'apps/facilities-repayment/vite.config.ts',
    '--base',
    '/facilities-repayment/',
    '--outDir',
    '../../public/facilities-repayment',
    '--emptyOutDir'
  ],
  { cwd: projectRoot, stdio: 'inherit' }
);

if (result.error) {
  throw result.error;
}

if (result.status !== 0) {
  process.exitCode = result.status ?? 1;
} else {
  const sourceAssets = path.join(projectRoot, 'apps', 'facilities-repayment', 'public', 'assets', 'aistudio');
  const targetAssets = path.join(projectRoot, 'public', 'assets', 'aistudio');
  if (existsSync(sourceAssets)) {
    cpSync(sourceAssets, targetAssets, { recursive: true, force: true });
  }
}
