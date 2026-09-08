// Выбор бэкенда MovieVibe для мобильной сборки.
//
// В браузере и в Electron фронтенд отдаётся тем же сервером, поэтому работает
// относительный '/api'. В APK страница грузится с http://localhost, и адрес
// сервера нужно знать явно: его вводят руками или находят сканированием подсети.
//
// Модуль намеренно не зависит от api.ts, чтобы не было циклического импорта.

const URL_KEY = 'movievibe.server.url'
const TOKEN_KEY = 'movievibe.server.token'
const PROFILES_KEY = 'movievibe.server.profiles'

export const DEFAULT_SERVER_PORT = 7777

export interface ServerHealth {
  ok: boolean
  version?: string
  torrents?: number
  ffmpeg?: boolean
}

export interface ServerProbeResult {
  url: string
  ok: boolean
  health?: ServerHealth
  error?: string
  /** Сервер ответил 401/403 — адрес верный, но нужен ключ доступа. */
  needsToken?: boolean
}

/* ------------------------------- storage -------------------------------- */

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    // Приватный режим или заблокированное хранилище — работаем без сохранения.
    return null
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // Игнорируем: настройка просто не переживёт перезапуск.
  }
}

/* ------------------------------ normalize ------------------------------- */

/**
 * Приводит ввод пользователя к виду `http://host:port`.
 * Принимает `192.168.1.5`, `192.168.1.5:7777`, `http://nas.local:7777/`.
 * Возвращает null, если строку не удалось разобрать.
 */
export function normalizeServerUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null

  const hadScheme = /^https?:\/\//i.test(raw)
  try {
    const url = new URL(hadScheme ? raw : `http://${raw}`)
    if (!url.hostname) return null
    // Голый IP без порта — почти наверняка сервер MovieVibe на 7777.
    if (!hadScheme && !url.port) url.port = String(DEFAULT_SERVER_PORT)
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

/* -------------------------- сохранённый сервер --------------------------- */

export function getServerUrl(): string | null {
  return readStorage(URL_KEY)
}

export function setServerUrl(url: string | null) {
  writeStorage(URL_KEY, url)
}

export function getServerToken(): string {
  return readStorage(TOKEN_KEY) || ''
}

export function setServerToken(token: string | null) {
  writeStorage(TOKEN_KEY, token && token.trim() ? token.trim() : null)
}

export function getServerProfiles(): string[] {
  const raw = readStorage(PROFILES_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function rememberServerProfile(url: string) {
  const next = [url, ...getServerProfiles().filter((item) => item !== url)].slice(0, 8)
  writeStorage(PROFILES_KEY, JSON.stringify(next))
}

export function forgetServerProfile(url: string) {
  writeStorage(PROFILES_KEY, JSON.stringify(getServerProfiles().filter((item) => item !== url)))
}

/**
 * Базовый адрес API. Значение вычисляется один раз при загрузке модуля api.ts,
 * поэтому смена сервера сопровождается перезагрузкой страницы.
 */
export function resolveApiBase(): string {
  const injected = window.MOVIEVIBE_API
  if (injected) return injected
  const saved = getServerUrl()
  return saved ? `${saved}/api` : '/api'
}

/** В APK без сохранённого адреса показываем экран подключения. */
export function needsServerSetup(): boolean {
  return !window.MOVIEVIBE_API && !getServerUrl()
}

/** Смена сервера требует перезагрузки: сброс API_BASE, кэша запросов и SSE. */
export function applyServerUrl(url: string | null, token?: string | null) {
  setServerUrl(url)
  if (token !== undefined) setServerToken(token)
  if (url) rememberServerProfile(url)
  window.location.reload()
}

/* -------------------------------- probe --------------------------------- */

function withTimeout(timeoutMs: number, signal?: AbortSignal): [AbortSignal, () => void] {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  return [
    controller.signal,
    () => {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  ]
}

/** Проверяет, что по адресу отвечает именно сервер MovieVibe. */
export async function probeServer(
  url: string,
  options: { token?: string; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<ServerProbeResult> {
  const { token = '', timeoutMs = 4000, signal } = options
  const [timeoutSignal, cleanup] = withTimeout(timeoutMs, signal)

  try {
    const response = await fetch(`${url}/api/health`, {
      signal: timeoutSignal,
      headers: token ? { 'x-api-token': token } : undefined
    })

    if (response.status === 401 || response.status === 403) {
      return { url, ok: false, needsToken: true, error: 'Нужен ключ доступа' }
    }
    if (!response.ok) {
      return { url, ok: false, error: `Сервер ответил ${response.status}` }
    }

    const health = (await response.json()) as ServerHealth
    if (!health || health.ok !== true) {
      return { url, ok: false, error: 'По адресу отвечает не MovieVibe' }
    }
    return { url, ok: true, health }
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError'
    return { url, ok: false, error: aborted ? 'Нет ответа' : 'Не удалось подключиться' }
  } finally {
    cleanup()
  }
}

/* ------------------------------ LAN-скан -------------------------------- */

/** `192.168.1.42` → `192.168.1.` */
export function subnetPrefix(ip: string): string | null {
  const match = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(ip.trim())
  return match ? `${match[1]}.` : null
}

export interface ScanOptions {
  port?: number
  token?: string
  timeoutMs?: number
  concurrency?: number
  signal?: AbortSignal
  onProgress?: (checked: number, total: number) => void
  onFound?: (result: ServerProbeResult) => void
}

/**
 * Последовательно-параллельно опрашивает `prefix.1 … prefix.254` на предмет
 * `/api/health`. Обычная домашняя подсеть проверяется за несколько секунд.
 */
export async function scanSubnet(prefix: string, options: ScanOptions = {}): Promise<ServerProbeResult[]> {
  const {
    port = DEFAULT_SERVER_PORT,
    token,
    timeoutMs = 1200,
    concurrency = 24,
    signal,
    onProgress,
    onFound
  } = options

  const hosts = Array.from({ length: 254 }, (_, index) => `http://${prefix}${index + 1}:${port}`)
  const found: ServerProbeResult[] = []
  let checked = 0
  let cursor = 0

  const worker = async () => {
    while (cursor < hosts.length && !signal?.aborted) {
      const url = hosts[cursor]
      cursor += 1
      const result = await probeServer(url, { token, timeoutMs, signal })
      checked += 1
      onProgress?.(checked, hosts.length)
      if (result.ok || result.needsToken) {
        found.push(result)
        onFound?.(result)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, hosts.length) }, worker))
  return found
}
