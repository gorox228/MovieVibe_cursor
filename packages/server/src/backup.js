import fs from 'node:fs'
import path from 'node:path'
import { configFile, dataDir, storeFile, ensureDirs } from './paths.js'
import { log } from './log.js'

const KEEP = Number(process.env.MOVIEVIBE_BACKUP_KEEP) || 7

function backupDir() {
  return process.env.MOVIEVIBE_BACKUP_DIR || path.join(dataDir, 'backups')
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return false
  fs.copyFileSync(src, dest)
  return true
}

function prune(dir) {
  const groups = new Map()
  for (const name of fs.readdirSync(dir)) {
    const match = name.match(/^(config|store)-(.+)\.json$/)
    if (!match) continue
    const stampKey = match[2]
    const list = groups.get(stampKey) || []
    list.push(name)
    groups.set(stampKey, list)
  }
  const stamps = [...groups.keys()].sort().reverse()
  for (const extra of stamps.slice(KEEP)) {
    for (const name of groups.get(extra)) {
      fs.unlinkSync(path.join(dir, name))
    }
  }
}

export function backupNow() {
  ensureDirs()
  const dir = backupDir()
  fs.mkdirSync(dir, { recursive: true })
  const id = stamp()
  const copied = {
    config: copyIfExists(configFile, path.join(dir, `config-${id}.json`)),
    store: copyIfExists(storeFile, path.join(dir, `store-${id}.json`))
  }
  prune(dir)
  log.info('backup written', { dir, id, copied })
  return { dir, id, copied }
}

let timer = null
export function startBackupLoop() {
  if (timer) return
  try {
    backupNow()
  } catch (err) {
    log.warn('backup failed', { error: err.message })
  }
  timer = setInterval(() => {
    try {
      backupNow()
    } catch (err) {
      log.warn('backup failed', { error: err.message })
    }
  }, 24 * 60 * 60 * 1000)
  timer.unref?.()
}
