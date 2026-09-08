import { isLoopbackAddress } from './auth.js'

const SKIP_PREFIXES = ['/api/health', '/api/stream/', '/api/transcode/', '/api/subtitles/', '/api/events']

export function rateLimit({ windowMs = 60_000, max = 180 } = {}) {
  const hits = new Map()

  setInterval(() => {
    const cutoff = Date.now() - windowMs * 2
    for (const [key, bucket] of hits) {
      if (bucket.reset < cutoff) hits.delete(key)
    }
  }, windowMs).unref?.()

  return (req, res, next) => {
    if (isLoopbackAddress(req.socket.remoteAddress)) return next()
    const path = req.originalUrl || req.url || ''
    if (SKIP_PREFIXES.some((prefix) => path.startsWith(prefix))) return next()

    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const now = Date.now()
    let bucket = hits.get(key)
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs }
      hits.set(key, bucket)
    }
    bucket.count += 1
    res.setHeader('X-RateLimit-Limit', String(max))
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)))
    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.reset - now) / 1000)))
      return res.status(429).json({ error: 'Слишком много запросов, подождите минуту' })
    }
    next()
  }
}

export function tightLimit({ windowMs = 15 * 60_000, max = 20 } = {}) {
  const hits = new Map()
  return (req, res, next) => {
    if (isLoopbackAddress(req.socket.remoteAddress)) return next()
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const now = Date.now()
    let bucket = hits.get(key)
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs }
      hits.set(key, bucket)
    }
    bucket.count += 1
    if (bucket.count > max) {
      return res.status(429).json({ error: 'Слишком много попыток входа' })
    }
    next()
  }
}
