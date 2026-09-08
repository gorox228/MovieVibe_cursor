import fs from 'node:fs'
import { storeFile, ensureDirs } from './paths.js'
import { writeAtomic } from './atomic-write.js'
import { log } from './log.js'

const empty = { library: [], history: [], torrents: [], notices: [], metrics: [], subscriptions: [] }

let data = null
let writeTimer = null

function load() {
  if (data) return data
  ensureDirs()
  try {
    data = { ...empty, ...JSON.parse(fs.readFileSync(storeFile, 'utf8')) }
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn('store.json не прочитан, начинаем с пустого', { error: err.message })
    data = structuredClone(empty)
  }
  return data
}

// Прогресс просмотра пишется часто, поэтому запись на диск дебаунсим.
function persist() {
  clearTimeout(writeTimer)
  writeTimer = setTimeout(() => {
    try {
      writeAtomic(storeFile, JSON.stringify(data, null, 2))
    } catch (err) {
      log.error('не удалось записать store.json', { error: err.message })
    }
  }, 300)
  writeTimer.unref?.()
}

export function flush() {
  clearTimeout(writeTimer)
  if (!data) return
  writeAtomic(storeFile, JSON.stringify(data, null, 2))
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

export const notices = {
  list: () => load().notices || [],
  add(entry) {
    const db = load()
    db.notices = [entry, ...(db.notices || [])].slice(0, 80)
    persist()
    return entry
  },
  markRead(id) {
    const db = load()
    db.notices = (db.notices || []).map((item) =>
      !id || item.id === id ? { ...item, read: true } : item
    )
    persist()
  },
  remove(id) {
    const db = load()
    db.notices = (db.notices || []).filter((item) => item.id !== id)
    persist()
  },
  clear() {
    const db = load()
    db.notices = []
    persist()
  }
}

export const metrics = {
  list: () => load().metrics || [],
  add(entry) {
    const db = load()
    db.metrics = [entry, ...(db.metrics || [])].slice(0, 400)
    persist()
    return entry
  }
}

export const subscriptions = {
  list: () => load().subscriptions || [],
  add(item) {
    const db = load()
    const list = db.subscriptions || []
    db.subscriptions = [item, ...list.filter((x) => !(x.id === item.id && x.type === item.type))]
    persist()
    return item
  },
  remove(id) {
    const db = load()
    db.subscriptions = (db.subscriptions || []).filter((x) => String(x.id) !== String(id))
    persist()
  },
  has: (id) => (load().subscriptions || []).some((x) => String(x.id) === String(id))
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
