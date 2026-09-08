import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

// В упакованном виде Electron передаёт свой userData, иначе живём рядом с проектом.
const root =
  process.env.MOVIEVIBE_DATA_DIR ||
  path.join(os.homedir(), '.movievibe')

export const dataDir = root
export const configFile = path.join(root, 'config.json')
export const storeFile = path.join(root, 'store.json')
export const defaultDownloadDir =
  process.env.MOVIEVIBE_DOWNLOAD_DIR || path.join(root, 'downloads')

export function ensureDirs() {
  for (const dir of [dataDir, defaultDownloadDir]) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

export function ensureDownloadDir(dir) {
  const raw = String(dir || '').trim()
  if (!raw) throw new Error('путь пустой')
  const resolved = path.resolve(raw)
  try {
    fs.mkdirSync(resolved, { recursive: true })
    const stat = fs.statSync(resolved)
    if (!stat.isDirectory()) throw new Error('указанный путь не является папкой')
    fs.accessSync(resolved, fs.constants.W_OK)
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM') {
      throw new Error(`не удалось создать или записать в «${resolved}»`)
    }
    throw err
  }
  return resolved
}
