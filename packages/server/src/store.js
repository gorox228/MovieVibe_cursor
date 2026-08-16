import fs from 'node:fs'
import { storeFile, ensureDirs } from './paths.js'

const empty = { library: [], history: [], torrents: [] }

let data = null
let writeTimer = null

function load() {
  if (data) return data
  ensureDirs()
  try {
    data = { ...empty, ...JSON.parse(fs.readFileSync(storeFile, 'utf8')) }
  } catch {
    data = structuredClone(empty)
  }
  return data
}

// Прогресс просмотра пишется часто, поэтому запись на диск дебаунсим.
function persist() {
  clearTimeout(writeTimer)
  writeTimer = setTimeout(() => {
    fs.writeFileSync(storeFile, JSON.stringify(data, null, 2), 'utf8')
  }, 300)
  writeTimer.unref?.()
}

export function flush() {
  clearTimeout(writeTimer)
  if (data) fs.writeFileSync(storeFile, JSON.stringify(data, null, 2), 'utf8')
}

export const library = {
  list: () => load().library,
  add(item) {
    const db = load()
    db.library = [item, ...db.library.filter((x) => x.id !== item.id)]
    persist()
    return item
  },
  remove(id) {
    const db = load()
    db.library = db.library.filter((x) => String(x.id) !== String(id))
    persist()
  },
  has: (id) => load().library.some((x) => String(x.id) === String(id))
}

export const history = {
  list: () => load().history,
  get: (key) => load().history.find((x) => x.key === key) || null,
  save(entry) {
    const db = load()
    const existing = db.history.find((x) => x.key === entry.key)
    const merged = { ...existing, ...entry, updatedAt: Date.now() }
    db.history = [merged, ...db.history.filter((x) => x.key !== entry.key)].slice(0, 500)
    persist()
    return merged
  },
  remove(key) {
    const db = load()
    db.history = db.history.filter((x) => x.key !== key)
    persist()
  }
}

// Список раздач для восстановления после перезапуска приложения.
export const torrents = {
  list: () => load().torrents,
  save(entry) {
    const db = load()
    db.torrents = [entry, ...db.torrents.filter((x) => x.infoHash !== entry.infoHash)]
    persist()
  },
  remove(infoHash) {
    const db = load()
    db.torrents = db.torrents.filter((x) => x.infoHash !== infoHash)
    persist()
  }
}
