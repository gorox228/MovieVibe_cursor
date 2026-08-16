import type {
  AppConfig,
  CatalogPage,
  HistoryEntry,
  LibraryItem,
  MediaType,
  SourceDescriptor,
  SourceResult,
  TitleDetails,
  TorrentInfo
} from './types'

// В Electron фронтенд отдаётся тем же сервером, в dev — через прокси Vite.
export const API_BASE =
  (window as unknown as { MOVIEVIBE_API?: string }).MOVIEVIBE_API || '/api'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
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

export const api = {
  health: () => request<{ ok: boolean; version: string }>('/health'),

  trending: (page = 1, window: 'day' | 'week' = 'week') =>
    request<CatalogPage>(`/catalog/trending${qs({ page, window })}`),

  list: (kind: 'popular' | 'top' | 'now' | 'upcoming', type: MediaType = 'movie', page = 1) =>
    request<CatalogPage>(`/catalog/list/${kind}${qs({ type, page })}`),

  search: (q: string, page = 1) => request<CatalogPage>(`/catalog/search${qs({ q, page })}`),

  discover: (params: {
    type?: MediaType
    genre?: number | string
    year?: number | string
    sort?: string
    page?: number
  }) => request<CatalogPage>(`/catalog/discover${qs(params)}`),

  genres: (type: MediaType = 'movie') =>
    request<{ genres: { id: number; name: string }[] }>(`/catalog/genres${qs({ type })}`),

  details: (type: MediaType, id: number | string) =>
    request<TitleDetails>(`/catalog/${type}/${id}`),

  sources: () => request<{ sources: SourceDescriptor[] }>('/sources'),

  searchSources: (params: { query: string; year?: number | null; type?: MediaType }) =>
    request<{ results: SourceResult[]; errors: { source: string; message: string }[] }>(
      `/sources/search${qs({ query: params.query, year: params.year ?? undefined, type: params.type })}`
    ),

  torrents: () => request<{ torrents: TorrentInfo[] }>('/torrents'),

  torrent: (infoHash: string) => request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}`),

  addTorrent: (torrentId: string, meta?: Record<string, unknown>) =>
    request<{ torrent: TorrentInfo }>('/torrents', {
      method: 'POST',
      body: JSON.stringify({ torrentId, meta })
    }),

  selectFile: (infoHash: string, fileIndex: number) =>
    request<{ torrent: TorrentInfo }>(`/torrents/${infoHash}/select`, {
      method: 'POST',
      body: JSON.stringify({ fileIndex })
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
  removeHistory: (key: string) =>
    request<{ ok: boolean }>(`/history/${encodeURIComponent(key)}`, { method: 'DELETE' }),

  config: () => request<{ config: AppConfig }>('/config'),
  saveConfig: (patch: Record<string, unknown>) =>
    request<{ config: AppConfig }>('/config', { method: 'PUT', body: JSON.stringify(patch) }),
  testTmdb: (apiKey?: string) =>
    request<{ ok: boolean; error?: string }>('/config/test-tmdb', {
      method: 'POST',
      body: JSON.stringify({ apiKey })
    })
}

export const streamUrl = (infoHash: string, fileIndex: number) =>
  `${API_BASE}/stream/${infoHash}/${fileIndex}`

export const transcodeUrl = (infoHash: string, fileIndex: number, seconds = 0) =>
  `${API_BASE}/transcode/${infoHash}/${fileIndex}${seconds ? `?t=${Math.floor(seconds)}` : ''}`

export const subtitleUrl = (infoHash: string, fileIndex: number) =>
  `${API_BASE}/subtitles/${infoHash}/${fileIndex}.vtt`
