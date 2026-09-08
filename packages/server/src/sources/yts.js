import { parseRelease } from './parse.js'
import { fetchJsonMirrors, magnetFromHash, yearMatches } from './http.js'

const MIRRORS = ['https://yts.mx', 'https://yts.lt', 'https://yts.rs']

function mapTorrent(movie, torrent) {
  const title = `${movie.title_long || movie.title} [${torrent.quality} ${torrent.type || 'web'}]`
  const torrentId = magnetFromHash(torrent.hash, title)
  if (!torrentId) return null
  return {
    id: `yts:${torrent.hash}`,
    source: 'yts',
    sourceName: 'YTS',
    title,
    torrentId,
    size: Number(torrent.size_bytes) || parseByteSizeLoose(torrent.size),
    seeders: Number(torrent.seeds) || 0,
    leechers: Number(torrent.peers) || 0,
    downloads: 0,
    year: Number(movie.year) || null,
    publishedAt: torrent.date_uploaded ? new Date(torrent.date_uploaded).toISOString() : null,
    ...parseRelease(title)
  }
}

function parseByteSizeLoose(value) {
  const n = Number(String(value || '').replace(/[^\d.]/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  if (n > 1024 ** 3) return Math.round(n)
  return null
}

async function lookup(term, signal) {
  const path = `/api/v2/list_movies.json?query_term=${encodeURIComponent(term)}&limit=20&sort_by=seeds`
  const data = await fetchJsonMirrors(
    MIRRORS.map((base) => base + path),
    { signal }
  )
  if (data?.status && data.status !== 'ok') throw new Error(`YTS: ${data.status_message || data.status}`)
  return data?.data?.movies || []
}

export const ytsSource = {
  id: 'yts',
  name: 'YTS',
  description: 'Фильмы через публичный JSON API YTS',
  requiresConfig: false,

  async search({ query, original, year, type, imdbId, signal }) {
    if (type === 'tv') return []
    const terms = []
    const imdb = String(imdbId || '').trim()
    if (/^tt\d+$/i.test(imdb)) terms.push(imdb)
    const en = String(original || '').trim()
    const ru = String(query || '').trim()
    if (en) terms.push(year ? `${en} ${year}` : en)
    if (ru && ru.toLowerCase() !== en.toLowerCase()) terms.push(year ? `${ru} ${year}` : ru)

    let lastError = null
    for (const term of terms) {
      try {
        const movies = await lookup(term, signal)
        const matched = movies.filter((movie) => {
          if (imdb && movie.imdb_code && movie.imdb_code.toLowerCase() === imdb.toLowerCase()) return true
          if (imdb && movie.imdb_code) return false
          return yearMatches(`${movie.title} ${movie.year || ''}`, year)
        })
        const rows = matched.flatMap((movie) => (movie.torrents || []).map((torrent) => mapTorrent(movie, torrent)))
        const found = rows.filter(Boolean)
        if (found.length) return found
      } catch (err) {
        lastError = err
        if (signal?.aborted) throw err
      }
    }
    if (lastError) throw lastError
    return []
  }
}
