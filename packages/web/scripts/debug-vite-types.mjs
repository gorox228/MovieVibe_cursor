import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(webRoot, '../..')
const logPath = path.join(repoRoot, 'debug-021192.log')
const require = createRequire(path.join(webRoot, 'package.json'))

function log(hypothesisId, message, data) {
  const payload = {
    sessionId: '021192',
    runId: 'pre-fix',
    hypothesisId,
    location: 'packages/web/scripts/debug-vite-types.mjs',
    message,
    data,
    timestamp: Date.now(),
  }
  fs.appendFileSync(logPath, `${JSON.stringify(payload)}\n`)
  // #region agent log
  fetch('http://127.0.0.1:7674/ingest/bac076b0-5207-439c-9204-e51d25c33227', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Debug-Session-Id': '021192',
    },
    body: JSON.stringify(payload),
  }).catch(() => {})
  // #endregion
}

const ts = require('typescript')
const configPath = path.join(webRoot, 'tsconfig.json')
const read = ts.readConfigFile(configPath, ts.sys.readFile)
const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, webRoot)
const host = ts.createCompilerHost(parsed.options)

const typeName = 'vite/client'
const resolved = ts.resolveTypeReferenceDirective(
  typeName,
  path.join(webRoot, '__virtual__.ts'),
  parsed.options,
  host,
)

const localVite = path.join(webRoot, 'node_modules', 'vite', 'client.d.ts')
const rootVite = path.join(repoRoot, 'node_modules', 'vite', 'client.d.ts')
const localNm = path.join(webRoot, 'node_modules')

// A: workspace hoist leaves packages/web without node_modules
log('A', 'workspace node_modules layout', {
  webNodeModulesExists: fs.existsSync(localNm),
  localViteClientExists: fs.existsSync(localVite),
  rootViteClientExists: fs.existsSync(rootVite),
})

// B: compilerOptions.types entry fails to resolve as a type library
log('B', 'resolveTypeReferenceDirective for vite/client', {
  tsVersion: ts.version,
  typesOption: parsed.options.types ?? null,
  resolved: Boolean(resolved.resolvedTypeReferenceDirective?.resolvedFileName),
  resolvedFileName: resolved.resolvedTypeReferenceDirective?.resolvedFileName ?? null,
  failedLookupLocations: resolved.failedLookupLocations?.slice?.(0, 12) ?? null,
})

// C: missing vite-env.d.ts reference file
log('C', 'vite-env.d.ts presence', {
  viteEnvExists: fs.existsSync(path.join(webRoot, 'src', 'vite-env.d.ts')),
})

// D: paths without baseUrl may confuse IDE resolution
log('D', 'paths/baseUrl config', {
  baseUrl: parsed.options.baseUrl ?? null,
  paths: parsed.options.paths ?? null,
})

// E: program-level diagnostics for TS2688
const program = ts.createProgram({
  rootNames: parsed.fileNames,
  options: parsed.options,
})
const diagnostics = ts.getPreEmitDiagnostics(program)
const relevant = diagnostics
  .filter((d) => d.code === 2688 || String(d.messageText).includes('vite/client'))
  .map((d) => ({
    code: d.code,
    message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
    file: d.file?.fileName ?? null,
  }))

log('E', 'tsc program diagnostics for vite/client', {
  totalDiagnostics: diagnostics.length,
  relevant,
  sampleMessages: diagnostics.slice(0, 5).map((d) => ({
    code: d.code,
    message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
  })),
})

console.log('Wrote diagnostics to debug-021192.log')
