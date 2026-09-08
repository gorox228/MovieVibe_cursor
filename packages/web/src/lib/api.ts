import type {
  AppConfig,
  AppNotice,
  CatalogPage,
  HistoryEntry,
  LibraryItem,
  MediaType,
  MetricEvent,
  SeasonEpisodes,
  ServerStatus,
  SourceDescriptor,
  SourceResult,
  TitleDetails,
  TorrentInfo
} from './types'
import { getServerToken, resolveApiBase } from './server-connection'

export interface OnlineSubtitle {
  id: string
  lang: string
  label: string
  url: string
  fileName?: string
  release?: string
}

// В Electron фронтенд отдаётся тем же сервером, в dev — через прокси Vite,
// в Android-сборке адрес сервера задаёт пользователь (см. server-connection.ts).
export const API_BASE = resolveApiBase()

/** Абсолютный адрес API — значит, фронтенд и сервер на разных origin (APK). */
export const API_IS_REMOTE = /^https?:\/\//i.test(API_BASE)

// Токен читается один раз: как и API_BASE, он меняется только с перезагрузкой.
const API_TOKEN = getServerToken()

/**
 * Для <video>/<track> заголовки задать нельзя, поэтому ключ доступа уходит
 * в query-параметре — сервер принимает оба варианта (см. server/src/auth.js).
 */
function withToken(url: string): string {
  if (!API_TOKEN) return url
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(API_TOKEN)}`
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: API_IS_REMOTE ? 'omit' : 'same-origin',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(API_TOKEN ? { 'x-api-token': API_TOKEN } : {}),
      ...init?.headers
    }
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}) as { error?: string })
    throw new ApiError(body.error || `Ошибка запроса (${response.status})`, response.status)
  }

  return response.json() as Promise<T>
}

const qs = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const s = search.toString()
  return s ? `?${s}` : ''
}

export function apiErrorMessage(error: unknown, fallback: string): string | null {
  if (error instanceof ApiError) return error.message
  if (error) return fallback
  return null
}

export const api = {
  login: (token: string) =>
    request<{ ok: boolean }>('/auth', { method: 'POST', body: JSON.stringify({ token }) }),

  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  status: () => request<ServerStatus>('/status'),

  backup: () =>
    request<{ ok: boolean; backup: { dir: string; id: string; copied: { config: boolean; store: boolean } } }>(
      '/backup',
      { method: 'POST' }
    ),

  trending: (page = 1, window: 'day' | 'week' = 'week') =>
    request<CatalogPage>(`/catalog/trending${qs({ page, window })}`),

  list: (kind: 'popular' | 'top' | 'now' | 'upcoming', type: MediaType = 'movie', page = 1) =>
    request<CatalogPage>(`/catalog/list/${kind}${qs({ type, page })}`),

  search: (q: string, page = 1) => request<CatalogPage>(`/catalog/search${qs({ q, page })}`),

  discover: (params: {
    type?: MediaType
    genre?: number | string
    keywords?: string
    withoutGenre?: number | string
    withoutKeywords?: string
    language?: string
    runtimeLte?: number | string
    runtimeGte?: number | string
    year?: number | string
    sort?: string
    page?: number
    rating?: number | string
    country?: string
    from?: string
    to?: string
  }) => request<CatalogPage>(`/catalog/discover${qs(params)}`),

  genres: (type: MediaType = 'movie') =>
    request<{ genres: { id: number; name: string }[] }>(`/catalog/genres${qs({ type })}`),

  details: (type: MediaType, id: number | string) =>
    request<TitleDetails>(`/catalog/${type}/${id}`),

  seasonEpisodes: (id: number | string, season: number) =>
    request<SeasonEpisodes>(`/catalog/tv/${id}/season/${season}`),

  sources: () => request<{ sources: SourceDescriptor[] }>('/sources'),

  searchSources: (params: {
    query: string
    original?: string | null
    year?: number | null
    type?: MediaType
    imdbId?: string | null
  }) =>
    request<{ results: SourceResult[]; errors: { source: string; message: string }[] }>(
      `/sources/search${qs({
        query: params.query,
        original: params.original ?? undefined,
        year: params.year ?? undefined,
        type: params.type,
        imdbId: params.imdbId ?? undefined
      })}`
    ),

  torrents: () => request<{ torrents: TorrentInfo[] }>('/torrents'),

  torrent: (infoHash: string) => request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}`),

  addTorrent: (torrentId: string, meta?: Record<string, unknown>) =>
    request<{ torrent: TorrentInfo; warning?: string | null }>('/torrents', {
      method: 'POST',
      body: JSON.stringify({ torrentId, meta })
    }),

  addTorrentFile: (torrentFile: string, meta?: Record<string, unknown>) =>
    request<{ torrent: TorrentInfo; warning?: string | null }>('/torrents', {
      method: 'POST',
      body: JSON.stringify({ torrentFile, meta })
    }),

  selectFile: (infoHash: string, fileIndex: number) =>
    request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}/select`, {
      method: 'POST',
      body: JSON.stringify({ fileIndex })
    }),

  setCursor: (
    infoHash: string,
    body: { fileIndex: number; position: number; duration: number }
  ) =>
    request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}/cursor`, {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  pauseTorrent: (infoHash: string) =>
    request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}/pause`, { method: 'POST' }),

  resumeTorrent: (infoHash: string) =>
    request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}/resume`, { method: 'POST' }),

  removeTorrent: (infoHash: string, deleteFiles: boolean) =>
    request<{ ok: boolean }>(`/torrents/${infoHash}${qs({ deleteFiles: String(deleteFiles) })}`, {
      method: 'DELETE'
    }),

  library: () => request<{ items: LibraryItem[] }>('/library'),
  addToLibrary: (item: LibraryItem) =>
    request<{ item: LibraryItem }>('/library', { method: 'POST', body: JSON.stringify(item) }),
  removeFromLibrary: (id: number | string) =>
    request<{ ok: boolean }>(`/library/${id}`, { method: 'DELETE' }),

  history: () => request<{ items: HistoryEntry[] }>('/history'),
  historyEntry: (key: string) => request<{ item: HistoryEntry | null }>(`/history/${key}`),
  saveHistory: (key: string, entry: Partial<HistoryEntry>) =>
    request<{ item: HistoryEntry }>(`/history/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify(entry)
    }),

  searchSubtitles: (params: {
    imdbId: string
    type?: MediaType | null
    season?: number | null
    episode?: number | null
  }) =>
    request<{ items: OnlineSubtitle[] }>(
      `/subtitles/search${qs({
        imdbId: params.imdbId,
        type: params.type ?? undefined,
        season: params.season ?? undefined,
        episode: params.episode ?? undefined
      })}`
    ),

  config: () => request<{ config: AppConfig }>('/config'),
  saveConfig: (patch: Record<string, unknown>) =>
    request<{ config: AppConfig }>('/config', { method: 'PUT', body: JSON.stringify(patch) }),
  testTmdb: (apiKey?: string) =>
    request<{ ok: boolean; error?: string }>('/config/test-tmdb', {
      method: 'POST',
      body: JSON.stringify({ apiKey })
    }),

  testJackett: (body?: { url?: string; apiKey?: string }) =>
    request<{ ok: boolean; error?: string; message?: string; indexerCount?: number; configuredCount?: number }>(
      '/config/test-jackett',
      { method: 'POST', body: JSON.stringify(body || {}) }
    ),

  testRutor: (body?: { url?: string }) =>
    request<{ ok: boolean; error?: string; message?: string; url?: string }>(
      '/config/test-rutor',
      { method: 'POST', body: JSON.stringify(body || {}) }
    ),

  detectJackett: () =>
    request<{ ok: boolean; error?: string; url?: string; source?: string; config?: AppConfig }>(
      '/config/detect-jackett',
      { method: 'POST', body: JSON.stringify({}) }
    ),

  notices: () => request<{ items: AppNotice[] }>('/notices'),
  markNoticesRead: (id?: string) =>
    request<{ items: AppNotice[] }>('/notices/read', {
      method: 'POST',
      body: JSON.stringify({ id })
    }),
  removeNotice: (id: string) => request<{ ok: boolean }>(`/notices/${id}`, { method: 'DELETE' }),
  clearNotices: () => request<{ ok: boolean }>('/notices', { method: 'DELETE' }),

  subscriptions: () => request<{ items: LibraryItem[] }>('/subscriptions'),
  addSubscription: (item: LibraryItem) =>
    request<{ item: LibraryItem }>('/subscriptions', { method: 'POST', body: JSON.stringify(item) }),
  removeSubscription: (id: number | string) =>
    request<{ ok: boolean }>(`/subscriptions/${id}`, { method: 'DELETE' }),

  metrics: () =>
    request<{ enabled: boolean; totals: Record<string, number>; items: MetricEvent[] }>('/metrics'),
  trackMetric: (name: string, extra?: Record<string, unknown>) =>
    request<{ ok?: boolean; skipped?: boolean; item?: MetricEvent }>('/metrics', {
      method: 'POST',
      body: JSON.stringify({ name, extra })
    })
}

export const streamUrl = (infoHash: string, fileIndex: number) =>
  withToken(`${API_BASE}/stream/${infoHash}/${fileIndex}`)

export const transcodeUrl = (infoHash: string, fileIndex: number, seconds = 0) =>
  withToken(`${API_BASE}/transcode/${infoHash}/${fileIndex}${seconds ? `?t=${Math.floor(seconds)}` : ''}`)

export const subtitleUrl = (infoHash: string, fileIndex: number) =>
  withToken(`${API_BASE}/subtitles/${infoHash}/${fileIndex}.vtt`)

export const onlineSubtitleUrl = (url: string) =>
  withToken(`${API_BASE}/subtitles/online.vtt?url=${encodeURIComponent(url)}`)

// EventSource не умеет задавать заголовки — ключ доступа уходит в query.
export const eventsUrl = () => withToken(`${API_BASE}/events`)
