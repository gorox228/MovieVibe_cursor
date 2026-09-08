import { timingSafeEqual } from 'node:crypto'

const COOKIE = 'mv_token'

export function apiToken() {
  return (process.env.MOVIEVIBE_API_TOKEN || '').trim()
}

export function isLoopbackAddress(address) {
  if (!address) return false
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === 'localhost' ||
    address.startsWith('::ffff:127.0.0.1')
  )
}

export function isLoopbackHost(host) {
  return isLoopbackAddress(host) || host === '127.0.0.1' || host === '::'
}

function tokensEqual(provided, expected) {
  const a = Buffer.from(String(provided))
  const b = Buffer.from(String(expected))
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function cookieValue(header, name) {
  if (!header) return ''
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=')
    if (rawKey === name) return decodeURIComponent(rest.join('='))
  }
  return ''
}

function extractToken(req) {
  const header = req.headers.authorization || ''
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim()
  if (req.headers['x-api-token']) return String(req.headers['x-api-token']).trim()
  if (req.query?.token) return String(req.query.token).trim()
  return cookieValue(req.headers.cookie, COOKIE)
}

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https')
}

function setAuthCookie(res, token, { secure = false } = {}) {
  const flags = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000'
  ]
  if (secure) flags.push('Secure')
  res.setHeader('Set-Cookie', flags.join('; '))
}

function clearAuthCookie(res, { secure = false } = {}) {
  const flags = [`${COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0']
  if (secure) flags.push('Secure')
  res.setHeader('Set-Cookie', flags.join('; '))
}

export function login(req, res) {
  const expected = apiToken()
  if (!expected) {
    return res.status(400).json({ error: 'На сервере не задан MOVIEVIBE_API_TOKEN' })
  }
  const provided = String(req.body?.token || '').trim()
  if (!provided || !tokensEqual(provided, expected)) {
    return res.status(401).json({ error: 'Неверный ключ доступа' })
  }
  setAuthCookie(res, expected, { secure: isSecureRequest(req) })
  res.json({ ok: true })
}

export function logout(req, res) {
  clearAuthCookie(res, { secure: isSecureRequest(req) })
  res.json({ ok: true })
}

export function authStatus(req, res) {
  const expected = apiToken()
  const loopback = isLoopbackAddress(req.socket.remoteAddress)
  const provided = extractToken(req)
  const authenticated =
    loopback || Boolean(expected && provided && tokensEqual(provided, expected))
  res.json({
    tokenConfigured: Boolean(expected),
    tokenRequired: Boolean(expected) && !loopback,
    authenticated
  })
}

/**
 * Локальные запросы (Electron, Vite-прокси, браузер на этой машине) проходят всегда.
 * С другой машины — только с MOVIEVIBE_API_TOKEN (заголовок, cookie или ?token=).
 */
export function accessGuard(req, res, next) {
  if (isLoopbackAddress(req.socket.remoteAddress)) return next()

  const expected = apiToken()
  if (!expected) {
    return res.status(403).json({
      error:
        'API доступен только с этой машины. Для доступа по LAN задайте MOVIEVIBE_API_TOKEN и передайте его при входе.'
    })
  }

  const provided = extractToken(req)
  if (!provided || !tokensEqual(provided, expected)) {
    return res.status(401).json({ error: 'Нужен ключ доступа' })
  }
  next()
}

export function assertBindAllowed(host) {
  if (isLoopbackHost(host)) return
  if (apiToken()) return
  throw new Error(
    `HOST=${host} слушает не только localhost. Задайте MOVIEVIBE_API_TOKEN в .env, иначе API останется открытым.`
  )
}
