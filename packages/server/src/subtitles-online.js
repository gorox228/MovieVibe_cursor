import { fetchJson } from './sources/http.js'
import { toVtt } from './subtitles.js'

const MIRRORS = [
  'https://opensubtitles-v3.strem.io',
  'https://opensubtitles.strem.io'
]

const LANG_LABELS = {
  rus: 'Русский',
  ru: 'Русский',
  eng: 'English',
  en: 'English',
  ukr: 'Украинский',
  uk: 'Украинский',
  spa: 'Español',
  es: 'Español',
  fre: 'Français',
  fr: 'Français',
  ger: 'Deutsch',
  de: 'Deutsch',
  por: 'Português',
  pob: 'Português (BR)',
  ita: 'Italiano',
  pol: 'Polski',
  tur: 'Türkçe',
  ara: 'العربية',
  chi: '中文',
  zht: '中文',
  kor: '한국어',
  jpn: '日本語'
}

const LANG_PRIORITY = ['rus', 'ru', 'ukr', 'uk', 'eng', 'en']

const ALLOWED_HOSTS = [
  /(^|\.)strem\.io$/i,
  /(^|\.)opensubtitles\.org$/i,
  /(^|\.)opensubtitles\.com$/i
]

function langLabel(code) {
  const key = String(code || '').toLowerCase()
  return LANG_LABELS[key] || key.toUpperCase() || 'Unknown'
}

function langRank(code) {
  const key = String(code || '').toLowerCase()
  const idx = LANG_PRIORITY.indexOf(key)
  return idx === -1 ? 100 : idx
}

function normalizeImdb(imdbId) {
  const raw = String(imdbId || '').trim()
  if (!raw) return null
  return raw.startsWith('tt') ? raw : `tt${raw}`
}

export function isAllowedSubtitleUrl(url) {
  try {
    const host = new URL(url).hostname
    return ALLOWED_HOSTS.some((pattern) => pattern.test(host))
  } catch {
    return false
  }
}

export async function searchOnlineSubtitles({ imdbId, type, season, episode }) {
  const id = normalizeImdb(imdbId)
  if (!id) return []

  const isEpisode = (type === 'tv' || type === 'series') && season != null && episode != null
  const slug = isEpisode ? `series/${id}:${season}:${episode}` : `movie/${id}`
  const urls = MIRRORS.map((base) => `${base}/subtitles/${slug}.json`)

  let data = null
  let lastError = null
  for (const url of urls) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20_000)
      data = await fetchJson(url, { signal: controller.signal })
      clearTimeout(timer)
      break
    } catch (err) {
      lastError = err
    }
  }
  if (!data) throw lastError || new Error('Субтитры недоступны')

  const seen = new Set()
  const items = []
  for (const item of data.subtitles || []) {
    const url = String(item.url || '').trim()
    if (!url || !isAllowedSubtitleUrl(url)) continue
    const lang = String(item.lang || 'und').toLowerCase()
    const fileName = item.subtitleFileName || item.filename || ''
    const release = item.movieReleaseName || item.release || ''
    const key = `${lang}:${fileName}:${url}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push({
      id: String(item.id || key),
      lang,
      label: `${langLabel(lang)}${release ? ` · ${String(release).slice(0, 48)}` : fileName ? ` · ${String(fileName).slice(0, 48)}` : ''}`,
      url,
      fileName,
      release
    })
  }

  items.sort((a, b) => langRank(a.lang) - langRank(b.lang) || a.label.localeCompare(b.label, 'ru'))

  // Не раздуваем селект: приоритетные языки + немного остальных.
  const preferred = items.filter((item) => langRank(item.lang) < 100)
  const other = items.filter((item) => langRank(item.lang) >= 100).slice(0, 12)
  return [...preferred.slice(0, 24), ...other]
}

export async function fetchOnlineSubtitleVtt(url) {
  if (!isAllowedSubtitleUrl(url)) {
    const error = new Error('Недопустимый источник субтитров')
    error.status = 400
    throw error
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60_000)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'MovieVibe/0.1',
        Accept: 'text/plain,application/x-subrip,*/*'
      }
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const reader = response.body?.getReader()
    if (!reader) {
      const buffer = Buffer.from(await response.arrayBuffer())
      return toVtt(buffer, '.srt')
    }
    const chunks = []
    let total = 0
    const max = 2 * 1024 * 1024
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(Buffer.from(value))
      total += value.byteLength
      if (total > max) {
        await reader.cancel()
        break
      }
    }
    const buffer = Buffer.concat(chunks)
    const name = String(response.headers.get('content-disposition') || url)
    const ext = /\.ass\b/i.test(name) ? '.ass' : /\.ssa\b/i.test(name) ? '.ssa' : /\.vtt\b/i.test(name) ? '.vtt' : '.srt'
    return toVtt(buffer, ext)
  } finally {
    clearTimeout(timer)
  }
}
