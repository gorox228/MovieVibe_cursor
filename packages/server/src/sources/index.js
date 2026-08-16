import { archiveSource } from './archive.js'
import { jackettSource } from './jackett.js'
import { getConfig } from '../config.js'

export const sources = [archiveSource, jackettSource]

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
    const key = item.title.toLowerCase().replace(/[^a-zа-я0-9]/gi, '')
    const existing = seen.get(key)
    // При дублях оставляем раздачу с большим числом сидов.
    if (!existing || (item.seeders ?? -1) > (existing.seeders ?? -1)) seen.set(key, item)
  }
  return [...seen.values()]
}

export function sortResults(results) {
  return results.sort((a, b) => {
    const seeds = (b.seeders ?? 0) - (a.seeders ?? 0)
    if (seeds !== 0) return seeds
    return b.qualityRank - a.qualityRank
  })
}

export async function searchAll({ query, year, type, timeoutMs = 20_000 }) {
  const cfg = getConfig().sources
  const active = sources.filter((source) => {
    if (!cfg[source.id]?.enabled) return false
    return source.isConfigured ? source.isConfigured() : true
  })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const settled = await Promise.allSettled(
      active.map((source) => source.search({ query, year, type, signal: controller.signal }))
    )

    const results = []
    const errors = []
    settled.forEach((outcome, i) => {
      if (outcome.status === 'fulfilled') results.push(...outcome.value)
      else errors.push({ source: active[i].id, message: outcome.reason?.message || 'Ошибка источника' })
    })

    return { results: sortResults(dedupe(results)), errors }
  } finally {
    clearTimeout(timer)
  }
}
