import { parseRelease } from './parse.js'
import { fetchJson, magnetFromHash, parseByteSize } from './http.js'

const BASE = 'https://torrentio.strem.fun'
const CONFIG = [
  'providers=yts,eztv,rarbg,1337x,thepiratebay,kickasstorrents,torrentgalaxy,nyaasi,rutor,rutracker',
  'language=russian',
  'sort=seeders'
].join('|')

function trackerUrls(stream) {
  const raw = stream?.sources
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === 'string' ? item : item?.url || item?.title || ''))
    .filter((item) => /^(udp|http|https|wss):/i.test(item))
}

function mapStream(stream, imdb) {
  const hash = String(stream.infoHash || '').toLowerCase()
  const blob = [stream.name, stream.title, stream.description].filter(Boolean).join('\n')
  const titleLine = String(stream.title || stream.name || hash).split('\n')[0].trim()
  const torrentId = magnetFromHash(hash, titleLine, trackerUrls(stream))
  if (!torrentId) return null

  const seeders = Number(
    blob.match(/👤\s*(\d+)/)?.[1] || blob.match(/(\d+)\s*(?:seed|сид)/i)?.[1] || 0
  )
  const size =
    parseByteSize(blob.match(/💾\s*([\d.,]+\s*(?:TB|GB|MB|KB))/i)?.[1] || '') ||
    (Number(stream.behaviorHints?.videoSize) || null)
  const provider = blob.match(/⚙️\s*([^\n]+)/)?.[1]?.trim() || 'Torrentio'

  return {
    id: `torrentio:${hash}`,
    source: 'torrentio',
    sourceName: provider,
    title: titleLine || `${imdb} ${stream.name || ''}`.trim(),
    torrentId,
    size,
    seeders,
    leechers: Number(blob.match(/👤.*?👤\s*(\d+)/)?.[1]) || null,
    downloads: 0,
    year: Number(titleLine.match(/\b((?:19|20)\d{2})\b/)?.[1]) || null,
    publishedAt: null,
    ...parseRelease(`${titleLine} ${blob}`)
  }
}

export const torrentioSource = {
  id: 'torrentio',
  name: 'Torrentio',
  description: 'Агрегатор раздач по IMDb (YTS, 1337x, TPB, RuTor и др.)',
  requiresConfig: false,

  async search({ type, imdbId, signal }) {
    const imdb = String(imdbId || '').trim()
    if (!/^tt\d+$/i.test(imdb)) return []
    const kind = type === 'tv' ? 'series' : 'movie'
    // Для сериала без серии Torrentio почти ничего не отдаёт — не дергаем впустую.
    if (kind === 'series') return []

    const url = `${BASE}/${CONFIG}/stream/${kind}/${imdb}.json`
    const data = await fetchJson(url, { signal })
    return (data?.streams || []).map((stream) => mapStream(stream, imdb)).filter(Boolean)
  }
}
