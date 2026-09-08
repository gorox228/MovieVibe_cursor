import { EXTRA_TRACKERS } from '../torrent/trackers.js'

export const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*'
}

export async function fetchJson(url, { signal, headers } = {}) {
  const response = await fetch(url, {
    signal,
    headers: { ...BROWSER_HEADERS, ...headers }
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export async function fetchJsonMirrors(urls, opts = {}) {
  let lastError = new Error('Ни одно зеркало не ответило')
  for (const url of urls) {
    try {
      return await fetchJson(url, opts)
    } catch (err) {
      lastError = err
      if (opts.signal?.aborted) throw err
    }
  }
  throw lastError
}

export function magnetFromHash(hash, name, extraTrackers = []) {
  const btih = String(hash || '').trim().toLowerCase()
  if (!/^[a-f0-9]{40}$/.test(btih)) return null
  const dn = name ? `&dn=${encodeURIComponent(name)}` : ''
  const trackers = [...extraTrackers, ...EXTRA_TRACKERS]
  const seen = new Set()
  const tr = trackers
    .map((item) => String(item || '').trim())
    .filter((item) => {
      if (!item || seen.has(item)) return false
      seen.add(item)
      return true
    })
    .map((item) => `&tr=${encodeURIComponent(item)}`)
    .join('')
  return `magnet:?xt=urn:btih:${btih}${dn}${tr}`
}

export function yearMatches(title, year) {
  if (!year) return true
  const years = [...String(title).matchAll(/\b((?:19|20)\d{2})\b/g)].map((match) => Number(match[1]))
  if (!years.length) return true
  return years.some((value) => Math.abs(value - year) <= 1)
}

export function parseByteSize(text) {
  const match = String(text || '')
    .replace(',', '.')
    .match(/([\d.]+)\s*(TB|GB|MB|KB|B)/i)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return null
  const mul = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 }
  return Math.round(amount * (mul[match[2].toUpperCase()] || 1))
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isRelevantTitle(title, { query, original } = {}) {
  const hay = normalizeName(title)
  if (!hay) return false
  const name = normalizeName(original || query)
  if (!name) return true
  const tokens = name.split(' ').filter((token) => token.length > 3)
  const need = tokens.length ? tokens : name.split(' ').filter(Boolean)
  if (!need.length) return true
  const hits = need.filter((token) => hay.includes(token)).length
  if (hits < Math.max(1, Math.ceil(need.length * 0.6))) return false
  if (/\b(pack|collection|gdrive|imdb top|top \d+|complete movies)\b/i.test(title) && hits < need.length) {
    return false
  }
  return true
}
