import fs from 'node:fs'
import { configFile, defaultDownloadDir, ensureDirs } from './paths.js'

const defaults = {
  tmdbApiKey: process.env.TMDB_API_KEY || '',
  language: 'ru-RU',
  region: 'RU',
  downloadDir: defaultDownloadDir,
  // 0 = без ограничения, значения в байтах в секунду
  downloadLimit: 0,
  uploadLimit: 0,
  maxConnections: 100,
  // Удалять файлы раздачи при удалении из списка
  deleteFilesOnRemove: false,
  sources: {
    archive: { enabled: true },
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
  return cache
}

export function updateConfig(patch) {
  cache = deepMerge(getConfig(), patch)
  ensureDirs()
  fs.writeFileSync(configFile, JSON.stringify(cache, null, 2), 'utf8')
  return cache
}

// Ключ TMDB — секрет, наружу его не отдаём, только факт наличия.
export function publicConfig() {
  const { tmdbApiKey, sources, ...rest } = getConfig()
  return {
    ...rest,
    hasTmdbKey: Boolean(tmdbApiKey),
    sources: {
      ...sources,
      jackett: { ...sources.jackett, apiKey: sources.jackett.apiKey ? '********' : '' }
    }
  }
}
