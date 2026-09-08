import fs from 'node:fs'
import { configFile, defaultDownloadDir, ensureDirs } from './paths.js'
import { detectJackett } from './sources/detect-jackett.js'
import { writeAtomic } from './atomic-write.js'
import { log } from './log.js'

const defaults = {
  tmdbApiKey: process.env.TMDB_API_KEY || '',
  language: 'ru-RU',
  region: 'RU',
  downloadDir: defaultDownloadDir,
  // 0 = без ограничения, значения в байтах в секунду
  downloadLimit: 0,
  uploadLimit: 0,
  maxConnections: 200,
  // 0 = без ограничения
  maxActiveTorrents: 10,
  minFreeDiskGb: 2,
  // Удалять файлы раздачи при удалении из списка
  deleteFilesOnRemove: false,
  disclaimerAccepted: false,
  disclaimerAcceptedAt: null,
  metricsEnabled: false,
  preferredQuality: '',
  sources: {
    torrentio: { enabled: true },
    yts: { enabled: true },
    apibay: { enabled: true },
    eztv: { enabled: true },
    rutor: { enabled: true, url: '' },
    jackett: { enabled: false, url: 'http://127.0.0.1:9117', apiKey: '', indexers: 'all' }
  }
}

let cache = null

function deepMerge(base, override) {
  if (override === null || typeof override !== 'object' || Array.isArray(override)) {
    return override === undefined ? base : override
  }
  const out = Array.isArray(base) ? [...base] : { ...base }
  for (const [key, value] of Object.entries(override)) {
    out[key] = key in out ? deepMerge(out[key], value) : value
  }
  return out
}

export function getConfig() {
  if (cache) return cache
  ensureDirs()
  let stored = {}
  try {
    stored = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  } catch {
    // первый запуск или битый файл — берём значения по умолчанию
  }
  cache = deepMerge(defaults, stored)
  // Пустой ключ в config.json не должен перекрывать TMDB_API_KEY из .env
  if (!String(cache.tmdbApiKey || '').trim() && process.env.TMDB_API_KEY) {
    cache.tmdbApiKey = process.env.TMDB_API_KEY
  }

  const jackett = cache.sources.jackett
  if (!String(jackett?.apiKey || '').trim()) {
    const found = detectJackett()
    if (found) {
      cache.sources.jackett = {
        ...jackett,
        enabled: true,
        url: found.url || jackett.url,
        apiKey: found.apiKey
      }
      try {
        writeAtomic(configFile, JSON.stringify(cache, null, 2))
      } catch {
        // ключ останется в памяти до явного сохранения в настройках
      }
      console.log(`[movievibe] Jackett найден (${found.source}): ${found.url}`)
    }
  }
  return cache
}

export function updateConfig(patch) {
  cache = deepMerge(getConfig(), patch)
  ensureDirs()
  writeAtomic(configFile, JSON.stringify(cache, null, 2))
  log.info('config saved')
  return cache
}

// Ключ TMDB — секрет, наружу его не отдаём, только факт наличия.
export function publicConfig() {
  const { tmdbApiKey, sources, ...rest } = getConfig()
  return {
    ...rest,
    hasTmdbKey: Boolean(String(tmdbApiKey || '').trim()),
    disclaimerAccepted: Boolean(rest.disclaimerAccepted),
    metricsEnabled: Boolean(rest.metricsEnabled),
    preferredQuality: rest.preferredQuality || '',
    sources: {
      ...sources,
      jackett: { ...sources.jackett, apiKey: sources.jackett.apiKey ? '********' : '' }
    }
  }
}
