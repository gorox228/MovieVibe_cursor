import { parseRelease } from './parse.js'
import { getConfig } from '../config.js'

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Cache-Control': 'no-cache'
}

const DEFAULT_MIRRORS = ['https://rutor.info', 'https://rutor.is']
const SKIP_TITLE = /\b(trailer|teaser|sample|preview|трейлер|тизер)\b/i
const MIRROR_TTL = 15 * 60 * 1000
const MIRROR_TIMEOUT = 8_000

const MONTHS = {
  янв: 0,
  фев: 1,
  мар: 2,
  апр: 3,
  май: 4,
  июн: 5,
  июл: 6,
  авг: 7,
  сен: 8,
  окт: 9,
  ноя: 10,
  дек: 11
}

let cachedBase = null
let cachedAt = 0

function joinUrl(base, path) {
  const root = String(base || '').replace(/\/+$/, '')
  const rel = String(path || '').startsWith('/') ? path : `/${path}`
  return `${root}${rel}`
}

function unique(values) {
  const seen = new Set()
  const out = []
  for (const value of values) {
    const key = String(value || '').trim().replace(/\/+$/, '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function stripTags(value) {
  return decodeEntities(String(value || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function parseSize(text) {
  const match = String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(',', '.')
    .match(/([\d.]+)\s*(TB|GB|MB|KB|B)\b/i)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return null
  const unit = match[2].toUpperCase()
  const mul = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 }
  return Math.round(amount * (mul[unit] || 1))
}

function parseRutorDate(text) {
  const match = String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .match(/^(\d{1,2})\s+([А-Яа-яЁё]{3})\s+(\d{2})$/)
  if (!match) return null
  const month = MONTHS[match[2].toLowerCase()]
  if (month == null) return null
  const year = 2000 + Number(match[3])
  const day = Number(match[1])
  const date = new Date(Date.UTC(year, month, day))
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function spanNumber(row, className) {
  const match = row.match(
    new RegExp(`<span[^>]*class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)</span>`, 'i')
  )
  if (!match) return null
  const digits = stripTags(match[1]).replace(/[^\d]/g, '')
  return digits ? Number(digits) : 0
}

function looksBlocked(html) {
  if (/magnet:\?xt=/i.test(html)) return false
  return /just a moment|cf-browser-verification|attention required|cloudflare|проверка браузера/i.test(
    html
  )
}

function yearMatches(title, year) {
  if (!year) return true
  const years = [...String(title).matchAll(/\b((?:19|20)\d{2})\b/g)].map((match) => Number(match[1]))
  if (!years.length) return true
  return years.some((value) => Math.abs(value - year) <= 1)
}

function sanitizeQuery(query) {
  return String(query || '')
    .replace(/[/:?#\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function mirrorList(preferred) {
  const cfg = getConfig().sources.rutor || {}
  const configured = String(preferred || cfg.url || '').trim()
  const ordered = unique([
    Date.now() - cachedAt < MIRROR_TTL ? cachedBase : null,
    configured,
    ...DEFAULT_MIRRORS
  ])
  return ordered
}

function combineSignals(parent, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!parent) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([parent, timeout])
  if (parent.aborted) return parent
  const controller = new AbortController()
  const abort = () => controller.abort(parent.reason || timeout.reason)
  parent.addEventListener('abort', abort, { once: true })
  timeout.addEventListener('abort', abort, { once: true })
  return controller.signal
}

function rutorError(err) {
  const name = err?.name || ''
  const code = err?.cause?.code || err?.code || ''
  if (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET'
  ) {
    return new Error('RuTor не отвечает. Укажите актуальное зеркало в Настройках.')
  }
  return err
}

async function getHtml(url, signal) {
  try {
    const response = await fetch(url, {
      signal,
      headers: HEADERS,
      redirect: 'follow'
    })
    if (!response.ok) throw new Error(`RuTor ответил ${response.status}`)
    const html = await response.text()
    if (looksBlocked(html)) throw new Error('RuTor показал защиту (Cloudflare). Попробуйте другое зеркало.')
    return html
  } catch (err) {
    throw rutorError(err)
  }
}

async function fetchWithMirrors(path, signal, preferred) {
  const mirrors = mirrorList(preferred)
  let lastError = new Error('RuTor недоступен: ни одно зеркало не ответило')
  for (const base of mirrors) {
    try {
      const html = await getHtml(joinUrl(base, path), combineSignals(signal, MIRROR_TIMEOUT))
      cachedBase = base
      cachedAt = Date.now()
      return { html, base }
    } catch (err) {
      lastError = rutorError(err)
      if (signal?.aborted) throw lastError
    }
  }
  throw lastError
}

export function parseTorrentList(html, baseUrl = DEFAULT_MIRRORS[0]) {
  const torrents = []
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  let rowMatch
  while ((rowMatch = rowRe.exec(html))) {
    const row = rowMatch[1]
    const magnetRaw = row.match(/href=["'](magnet:\?xt=[^"']+)/i)?.[1]
    const titleMatch = row.match(/<a[^>]+href=["'](\/torrent\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if (!titleMatch) continue

    const title = stripTags(titleMatch[2])
    if (!title || SKIP_TITLE.test(title)) continue

    const magnet = magnetRaw ? decodeEntities(magnetRaw) : null
    const hash = magnet?.match(/btih:([a-z0-9]+)/i)?.[1]?.toLowerCase()
    const sizeMatch = stripTags(row).match(/([\d.,]+)\s*(TB|GB|MB|KB|B)\b/i)
    const dateTd = row.match(/<td\b[^>]*>([\s\S]*?)<\/td>/i)

    torrents.push({
      id: `rutor:${hash || titleMatch[1]}`,
      source: 'rutor',
      sourceName: 'RuTor',
      title,
      torrentId: magnet,
      pageUrl: joinUrl(baseUrl, titleMatch[1]),
      size: parseSize(sizeMatch ? sizeMatch[0] : ''),
      seeders: spanNumber(row, 'green'),
      leechers: spanNumber(row, 'red'),
      downloads: 0,
      year: Number(title.match(/\b((?:19|20)\d{2})\b/)?.[1]) || null,
      publishedAt: parseRutorDate(stripTags(dateTd?.[1] || '')),
      ...parseRelease(title)
    })
  }
  return torrents
}

async function magnetFromPage(pageUrl, signal) {
  const html = await getHtml(pageUrl, signal)
  const raw = html.match(/href=["'](magnet:\?xt=[^"']+)/i)?.[1]
  return raw ? decodeEntities(raw) : null
}

function searchPath(query, { imdb = false } = {}) {
  const encoded = encodeURIComponent(query)
  const bitmask = imdb ? '010' : '100'
  // page / category(all) / where / sort(seeders desc) / query
  return `/search/0/0/${bitmask}/2/${encoded}`
}

function mapReady(items, year) {
  return items
    .filter((item) => item.torrentId)
    .filter((item) => yearMatches(item.title, year))
    .map(({ pageUrl: _pageUrl, ...item }) => item)
}

async function searchOnce(query, { imdb, year, signal }) {
  const { html, base } = await fetchWithMirrors(searchPath(query, { imdb }), signal)
  const parsed = parseTorrentList(html, base)
  const missing = parsed.filter((item) => !item.torrentId).slice(0, 3)
  if (missing.length) {
    const filled = await Promise.all(
      missing.map(async (item) => {
        try {
          item.torrentId = await magnetFromPage(item.pageUrl, signal)
          const hash = item.torrentId?.match(/btih:([a-z0-9]+)/i)?.[1]?.toLowerCase()
          if (hash) item.id = `rutor:${hash}`
        } catch {
          // оставляем без magnet — отфильтруется ниже
        }
        return item
      })
    )
    void filled
  }
  return mapReady(parsed, year)
}

export const rutorSource = {
  id: 'rutor',
  name: 'RuTor',
  description: 'Публичный поиск раздач на rutor.info и зеркалах',
  requiresConfig: false,

  async search({ query, original, year, imdbId, signal }) {
    const terms = []
    const imdb = String(imdbId || '').trim()
    if (/^tt\d+$/i.test(imdb)) terms.push({ query: imdb, imdb: true })

    const ru = sanitizeQuery(query)
    const en = sanitizeQuery(original)
    if (ru) terms.push({ query: year ? `${ru} ${year}` : ru, imdb: false })
    if (en && en.toLowerCase() !== ru.toLowerCase()) {
      terms.push({ query: year ? `${en} ${year}` : en, imdb: false })
    }
    if (ru && year) terms.push({ query: ru, imdb: false })
    if (en && year && en.toLowerCase() !== ru.toLowerCase()) terms.push({ query: en, imdb: false })

    const seen = new Set()
    let lastError = null
    for (const term of terms) {
      const key = `${term.imdb ? 'imdb' : 'q'}:${term.query.toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      try {
        const found = await searchOnce(term.query, { imdb: term.imdb, year, signal })
        if (found.length) return found
      } catch (err) {
        lastError = err
        if (signal?.aborted) throw err
        if (!cachedBase) throw err
      }
    }
    if (lastError) throw lastError
    return []
  }
}

export async function probeRutor(url) {
  cachedBase = null
  cachedAt = 0
  const preferred = String(url || '').trim()
  try {
    const { html, base } = await fetchWithMirrors(
      searchPath('matrix', { imdb: false }),
      AbortSignal.timeout(30_000),
      preferred
    )
    const count = parseTorrentList(html, base).length
    if (preferred && base.replace(/\/+$/, '') !== preferred.replace(/\/+$/, '')) {
      return {
        ok: count > 0,
        url: base,
        message:
          count > 0
            ? `Ответило зеркало ${base} (${count} раздач на проверке)`
            : `Зеркало ${base} открылось, но таблица раздач не распознана`
      }
    }
    return {
      ok: count > 0,
      url: base,
      message:
        count > 0
          ? `RuTor отвечает: ${base} (${count} раздач на проверке)`
          : 'Зеркало открылось, но таблица раздач не распознана. Возможно, сменилась вёрстка.'
    }
  } catch (err) {
    return {
      ok: false,
      error:
        err.name === 'TimeoutError' || err.name === 'AbortError'
          ? 'RuTor не отвечает. Укажите актуальное зеркало в поле URL.'
          : err.message
    }
  }
}
