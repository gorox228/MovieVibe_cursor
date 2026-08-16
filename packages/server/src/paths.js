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
