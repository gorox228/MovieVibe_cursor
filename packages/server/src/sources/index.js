import { torrentioSource } from './torrentio.js'
import { ytsSource } from './yts.js'
import { apibaySource } from './apibay.js'
import { eztvSource } from './eztv.js'
import { rutorSource } from './rutor.js'
import { jackettSource } from './jackett.js'
import { getConfig } from '../config.js'
import { sortByScore, scoreRelease } from './rank.js'
import { isRelevantTitle } from './http.js'

const sources = [torrentioSource, ytsSource, apibaySource, eztvSource, rutorSource, jackettSource]

export function describeSources() {
  const cfg = getConfig().sources
  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    description: source.description,
    requiresConfig: source.requiresConfig,
    enabled: Boolean(cfg[source.id]?.enabled),
    configured: source.isConfigured ? source.isConfigured() : true
  }))
}

function dedupe(results) {
  const seen = new Map()
  for (const item of results) {
    const magnet = String(item.torrentId || '').toLowerCase()
    const hash = magnet.match(/btih:([a-z0-9]+)/)?.[1]
    const key = hash || item.id || magnet || item.title
    const existing = seen.get(key)
    if (!existing || (item.seeders ?? -1) > (existing.seeders ?? -1)) seen.set(key, item)
  }
  return [...seen.values()]
}

function sortResults(results) {
  const preferred = getConfig().preferredQuality || ''
  return sortByScore(results, preferred).map((item) => ({
    ...item,
    score: Math.round(scoreRelease(item, preferred))
  }))
}

export async function searchAll({ query, original, year, type, imdbId, timeoutMs = 12_000 }) {
  const cfg = getConfig().sources
  const active = sources.filter((source) => {
    if (!cfg[source.id]?.enabled) return false
    return source.isConfigured ? source.isConfigured() : true
  })

  const settled = await Promise.allSettled(
    active.map((source) => {
      const signal = AbortSignal.timeout(timeoutMs)
      return source.search({ query, original, year, type, imdbId, signal })
    })
  )

  const results = []
  const errors = []
  settled.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled') results.push(...outcome.value)
    else {
      const err = outcome.reason
      const message =
        err?.name === 'TimeoutError' || err?.name === 'AbortError'
          ? 'Источник не ответил вовремя'
          : err?.message || 'Ошибка источника'
      errors.push({ source: active[i].id, message })
    }
  })

  const filtered = results.filter((item) => isRelevantTitle(item.title, { query, original }))
  return { results: sortResults(dedupe(filtered.length ? filtered : results)), errors }
}
