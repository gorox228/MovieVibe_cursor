import dns from 'node:dns/promises'
import { Agent, fetch as undiciFetch } from 'undici'

const LOOPBACK = /^(127\.|::1$|0\.0\.0\.0$)/
const DOH = 'https://cloudflare-dns.com/dns-query'
const cache = new Map()
const TTL = 60_000

function isLoopback(address) {
  return LOOPBACK.test(String(address || ''))
}

async function dohLookup(hostname) {
  const response = await fetch(`${DOH}?name=${encodeURIComponent(hostname)}&type=A`, {
    headers: { accept: 'application/dns-json' }
  })
  if (!response.ok) throw new Error(`DoH ответил ${response.status}`)
  const data = await response.json()
  return (data.Answer || [])
    .filter((row) => row.type === 1 && row.data && !isLoopback(row.data))
    .map((row) => ({ address: row.data, family: 4 }))
}

export async function lookupPublic(hostname) {
  const hit = cache.get(hostname)
  if (hit && Date.now() - hit.at < TTL) return hit

  let records = []
  let via = 'system'
  try {
    records = (await dns.lookup(hostname, { all: true })).filter((row) => !isLoopback(row.address))
  } catch {
    records = []
  }
  if (!records.length) {
    via = 'doh'
    records = await dohLookup(hostname)
  }
  if (!records.length) {
    const err = new Error(
      `TMDB недоступен: ${hostname} указывает на localhost. Проверьте DNS, AdGuard или файл hosts.`
    )
    err.code = 'ENOTFOUND'
    throw err
  }
  const result = { records, via, at: Date.now() }
  cache.set(hostname, result)
  return result
}

const agent = new Agent({
  connect: {
    lookup(hostname, _opts, callback) {
      lookupPublic(hostname)
        .then((resolved) => callback(null, resolved.records))
        .catch(callback)
    }
  }
})

export async function tmdbFetch(url, init = {}) {
  return undiciFetch(url, { ...init, dispatcher: agent })
}
