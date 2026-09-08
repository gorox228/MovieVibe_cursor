import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const here = path.dirname(fileURLToPath(import.meta.url))
const destDir = path.resolve(here, '../resources/ffmpeg')
fs.mkdirSync(destDir, { recursive: true })

let src
try {
  src = require('ffmpeg-static')
} catch {
  console.error('[movievibe] пакет ffmpeg-static не установлен')
  process.exit(1)
}

if (!src || !fs.existsSync(src)) {
  console.error('[movievibe] бинарник ffmpeg-static не найден')
  process.exit(1)
}

const destName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
const dest = path.join(destDir, destName)
fs.copyFileSync(src, dest)
if (process.platform !== 'win32') fs.chmodSync(dest, 0o755)
console.log('[movievibe] ffmpeg →', dest)
