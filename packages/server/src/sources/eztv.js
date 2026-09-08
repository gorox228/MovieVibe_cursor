import { parseRelease } from './parse.js'
import { fetchJsonMirrors, magnetFromHash } from './http.js'

const MIRRORS = ['https://eztv.re', 'https://eztv.wf', 'https://eztvx.to']

export const eztvSource = {
  id: 'eztv',
  name: 'EZTV',
  description: 'Сериалы через публичный API EZTV',
  requiresConfig: false,

  async search({ type, imdbId, signal }) {
    if (type !== 'tv') return []
    const imdb = String(imdbId || '').trim()
    const numeric = imdb.replace(/^tt/i, '')
    if (!/^\d+$/.test(numeric)) return []

    const path = `/api/get-torrents?imdb_id=${numeric}&limit=40`
    const data = await fetchJsonMirrors(
      MIRRORS.map((base) => base + path),
      { signal }
    )
    return (data?.torrents || [])
      .map((item) => {
        const title = String(item.filename || item.title || '').trim()
        const torrentId = item.magnet_url || magnetFromHash(item.hash, title)
        if (!title || !torrentId) return null
        return {
          id: `eztv:${item.hash || item.id || title}`,
          source: 'eztv',
          sourceName: 'EZTV',
          title,
          torrentId,
          size: Number(item.size_bytes) || null,
          seeders: Number(item.seeds) || 0,
          leechers: Number(item.peers) || 0,
          downloads: 0,
          year: null,
          publishedAt: item.date_released_unix
            ? new Date(Number(item.date_released_unix) * 1000).toISOString()
            : null,
          ...parseRelease(title)
        }
      })
      .filter(Boolean)
  }
}
