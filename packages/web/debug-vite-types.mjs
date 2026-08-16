import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const require = createRequire(import.meta.url);
const ENDPOINT = 'http://127.0.0.1:7674/ingest/bac076b0-5207-439c-9204-e51d25c33227';
const LOG_FILE = path.join(root, 'debug-6f5b39.log');

async function agentLog(hypothesisId, location, message, data) {
  const payload = {
    sessionId: '6f5b39',
    runId: 'pre-fix',
    hypothesisId,
    location,
    message,
    data,
    timestamp: Date.now(),
  };
  // #region agent log
  try {
    fs.appendFileSync(LOG_FILE, JSON.stringify(payload) + '\n');
  } catch {}
  fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '6f5b39' },
    body: JSON.stringify(payload),
  }).catch(() => {});
  // #endregion
  console.log(`[${hypothesisId}] ${message}`, data);
}

const viteCandidates = [
  path.join(__dirname, 'node_modules', 'vite'),
  path.join(root, 'node_modules', 'vite'),
  path.join(root, 'node_modules', '@movievibe', 'web', 'node_modules', 'vite'),
];

const viteExists = viteCandidates.map((p) => ({ path: p, exists: fs.existsSync(p) }));
const clientDts = viteCandidates.map((p) => {
  const dts = path.join(p, 'client.d.ts');
  return { path: dts, exists: fs.existsSync(dts) };
});

await agentLog('A', 'debug-vite-types.mjs:vite-fs', 'vite package filesystem presence', {
  viteExists,
  clientDts,
});

let resolveVite = null;
let resolveErr = null;
try {
  resolveVite = require.resolve('vite/package.json', { paths: [__dirname, root] });
} catch (e) {
  resolveErr = String(e && e.message ? e.message : e);
}
await agentLog('A', 'debug-vite-types.mjs:resolve', 'require.resolve(vite) result', {
  resolveVite,
  resolveErr,
});

let workspaces = null;
let workspaceErr = null;
try {
  workspaces = JSON.parse(execSync('npm query .workspace', { cwd: root, encoding: 'utf8' }));
} catch (e) {
  workspaceErr = String(e && e.message ? e.message : e);
}
const workspaceNames = Array.isArray(workspaces) ? workspaces.map((w) => w.name) : [];
await agentLog('B', 'debug-vite-types.mjs:workspaces', 'npm workspace registration', {
  workspaceNames,
  webPresent: workspaceNames.includes('@movievibe/web'),
  workspaceErr,
  webPackageJsonExists: fs.existsSync(path.join(__dirname, 'package.json')),
});

let lockHasWeb = false;
let lockHasVite = false;
try {
  const lock = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
  lockHasWeb = lock.includes('"packages/web"') && /"packages\/web"\s*:\s*\{/.test(lock);
  lockHasVite = lock.includes('node_modules/vite');
} catch (e) {
  lockHasWeb = false;
}
await agentLog('C', 'debug-vite-types.mjs:lockfile', 'package-lock coverage for web/vite', {
  lockHasWebPackageEntry: lockHasWeb,
  lockHasVite,
});

const tsconfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'tsconfig.json'), 'utf8'));
await agentLog('D', 'debug-vite-types.mjs:tsconfig', 'compilerOptions.types value', {
  types: tsconfig.compilerOptions?.types ?? null,
});

let tscPath = null;
let tscErr = null;
try {
  tscPath = require.resolve('typescript/bin/tsc', { paths: [__dirname, root] });
} catch (e) {
  tscErr = String(e && e.message ? e.message : e);
}
await agentLog('E', 'debug-vite-types.mjs:typescript', 'typescript package presence', {
  tscPath,
  tscErr,
  typescriptInRoot: fs.existsSync(path.join(root, 'node_modules', 'typescript')),
  typescriptInWeb: fs.existsSync(path.join(__dirname, 'node_modules', 'typescript')),
});

console.log('Diagnostic complete. Logs written to debug-6f5b39.log');
