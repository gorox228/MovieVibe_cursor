import { parseRelease } from './parse.js'
import { fetchJson, magnetFromHash, yearMatches } from './http.js'

const SEARCH = 'https://apibay.org/q.php'
const MOVIE_CATS = new Set(['201', '202', '207', '209'])
const TV_CATS = new Set(['205', '208'])

function mapItem(item) {
  const title = String(item.name || '').trim()
  const torrentId = magnetFromHash(item.info_hash, title)
  if (!title || !torrentId || title === 'No results returned') return null
  return {
    id: `apibay:${String(item.info_hash).toLowerCase()}`,
    source: 'apibay',
    sourceName: 'Pirate Bay',
    title,
    torrentId,
    size: Number(item.size) || null,
    seeders: Number(item.seeders) || 0,
    leechers: Number(item.leechers) || 0,
    downloads: 0,
    year: Number(title.match(/\b((?:19|20)\d{2})\b/)?.[1]) || null,
    publishedAt: item.added ? new Date(Number(item.added) * 1000).toISOString() : null,
    ...parseRelease(title)
  }
}

async function lookup(query, signal) {
  const url = `${SEARCH}?q=${encodeURIComponent(query)}`
  const data = await fetchJson(url, { signal })
  return Array.isArray(data) ? data : []
}

export const apibaySource = {
  id: 'apibay',
  name: 'Pirate Bay',
  description: 'Поиск по названию через apibay.org',
  requiresConfig: false,

  async search({ query, original, year, type, signal }) {
    const terms = []
    const en = String(original || '').trim()
    const ru = String(query || '').trim()
    if (en) terms.push(year ? `${en} ${year}` : en)
    if (ru && ru.toLowerCase() !== en.toLowerCase()) terms.push(year ? `${ru} ${year}` : ru)

    const cats = type === 'tv' ? TV_CATS : MOVIE_CATS
    let lastError = null
    for (const term of terms) {
      try {
        const rows = await lookup(term, signal)
        const mapped = rows
          .filter((item) => cats.has(String(item.category)))
          .map(mapItem)
          .filter(Boolean)
          .filter((item) => yearMatches(item.title, year))
        if (mapped.length) return mapped
        const fallback = rows.map(mapItem).filter(Boolean).filter((item) => yearMatches(item.title, year))
        if (fallback.length) return fallback
      } catch (err) {
        lastError = err
        if (signal?.aborted) throw err
      }
    }
    if (lastError) throw lastError
    return []
  }
}
