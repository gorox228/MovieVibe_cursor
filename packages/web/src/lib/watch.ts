import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from './api'
import { pickStartFileIndex } from './media'
import { useTorrents } from './torrents-context'
import type { CatalogItem, HistoryEntry, MediaType, TitleDetails, TorrentInfo } from './types'

export function titlePath(type: MediaType, id: number | string): string {
  return `/title/${type}/${id}`
}

export function watchPath(opts: {
  infoHash: string
  fileIndex?: number | null
  title?: string
  original?: string | null
  poster?: string | null
  tmdbId?: number | null
  type?: MediaType | null
  year?: number | null
  imdbId?: string | null
  season?: number | null
  episode?: number | null
  at?: number | null
}): string {
  const params = new URLSearchParams()
  if (opts.fileIndex != null) params.set('file', String(opts.fileIndex))
  if (opts.title) params.set('title', opts.title)
  if (opts.original) params.set('original', opts.original)
  if (opts.poster) params.set('poster', opts.poster)
  if (opts.tmdbId) params.set('tmdbId', String(opts.tmdbId))
  if (opts.type) params.set('type', opts.type)
  if (opts.year) params.set('year', String(opts.year))
  if (opts.imdbId) params.set('imdbId', opts.imdbId)
  if (opts.season != null) params.set('season', String(opts.season))
  if (opts.episode != null) params.set('episode', String(opts.episode))
  if (opts.at != null && Number.isFinite(opts.at) && opts.at > 1) params.set('at', String(Math.floor(opts.at)))
  const query = params.toString()
  return `/watch/${opts.infoHash}${query ? `?${query}` : ''}`
}

export function historyKey(opts: {
  tmdbId?: number | null
  type?: string | null
  infoHash: string
  fileIndex: number
  season?: number | null
  episode?: number | null
}): string {
  if (opts.tmdbId && opts.type && opts.season != null && opts.episode != null) {
    return `${opts.type}:${opts.tmdbId}:s${opts.season}e${opts.episode}`
  }
  if (opts.tmdbId && opts.type) return `${opts.type}:${opts.tmdbId}`
  return `torrent:${opts.infoHash}:${opts.fileIndex}`
}

export function continuePath(entry: HistoryEntry): string | null {
  if (entry.infoHash) {
    return watchPath({
      infoHash: entry.infoHash,
      fileIndex: entry.fileIndex,
      title: entry.title,
      poster: entry.poster,
      tmdbId: entry.tmdbId,
      type: entry.type,
      season: entry.season,
      episode: entry.episode,
      at: entry.position
    })
  }
  if (entry.tmdbId && entry.type) return titlePath(entry.type, entry.tmdbId)
  return null
}

// У сериалов в истории отдельная запись на эпизод (tv:id:sSeE) — группируем в одну карточку на тайтл.
// Список от сервера отсортирован по свежести: берём лучшую запись и добираем постер из соседних.
export function latestHistoryByTitle(
  entries: HistoryEntry[],
  opts?: { activeHashes?: Set<string> }
): HistoryEntry[] {
  const groups = new Map<string, HistoryEntry[]>()
  const order: string[] = []
  for (const entry of entries) {
    const key =
      entry.tmdbId && entry.type
        ? `${entry.type}:${entry.tmdbId}`
        : entry.infoHash
          ? `torrent:${entry.infoHash}:${entry.fileIndex}`
          : entry.key
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)!.push(entry)
  }
  return order.map((key) => {
    const group = groups.get(key)!
    const freshest = group[0]
    const active = opts?.activeHashes?.size
      ? group.find(
          (item) =>
            item.infoHash &&
            opts.activeHashes!.has(item.infoHash.toLowerCase()) &&
            item.duration > 0 &&
            item.position >= 20
        ) ||
        group.find((item) => item.infoHash && opts.activeHashes!.has(item.infoHash.toLowerCase()))
      : undefined
    // Свежая запись без duration (плеер ещё не отдал мету) — лучше эпизод с реальным прогрессом.
    const withDuration = group.find((item) => item.duration > 0 && item.position >= 20)
    const base =
      active ||
      (freshest.duration > 0 || !withDuration ? freshest : withDuration)
    const withPoster = group.find((item) => item.poster)
    return {
      ...base,
      poster: base.poster || withPoster?.poster || null,
      title: base.title || withPoster?.title || freshest.title
    }
  })
}

export function isContinueWatching(entry: HistoryEntry): boolean {
  if (entry.position < 20) return false
  if (entry.duration > 0 && entry.position / entry.duration >= 0.97) return false
  return Boolean(entry.tmdbId || entry.infoHash)
}

function openWatch(opts: {
  torrent: TorrentInfo
  item: Pick<CatalogItem, 'id' | 'type' | 'title' | 'originalTitle' | 'poster' | 'year'> & {
    imdbId?: string | null
  }
  at?: number | null
  season?: number | null
  episode?: number | null
}): string {
  return watchPath({
    infoHash: opts.torrent.infoHash,
    fileIndex:
      pickStartFileIndex(opts.torrent.files, opts.torrent.name, {
        season: opts.season,
        episode: opts.episode
      }) ?? opts.torrent.mainFileIndex,
    title: opts.item.title,
    original: opts.item.originalTitle && opts.item.originalTitle !== opts.item.title ? opts.item.originalTitle : undefined,
    poster: opts.item.poster,
    tmdbId: opts.item.id,
    type: opts.item.type,
    year: opts.item.year,
    imdbId: opts.item.imdbId,
    at: opts.at
  })
}

export function useWatchTitle(item: (CatalogItem & Pick<Partial<TitleDetails>, 'imdbId'>) | null | undefined) {
  const navigate = useNavigate()
  const { torrents } = useTorrents()

  const releases = useQuery({
    queryKey: ['releases', item?.type, item?.id, item && 'imdbId' in item ? item.imdbId : null],
    queryFn: () =>
      api.searchSources({
        query: item!.title,
        original: item!.originalTitle && item!.originalTitle !== item!.title ? item!.originalTitle : undefined,
        year: item!.year,
        type: item!.type,
        imdbId: 'imdbId' in item! ? item!.imdbId : undefined
      }),
    enabled: Boolean(item),
    staleTime: 5 * 60 * 1000
  })

  const play = useMutation({
    mutationFn: async (opts: { torrentId: string; season?: number | null; episode?: number | null }) => {
      if (!item) throw new Error('Нет данных')
      return api.addTorrent(opts.torrentId, {
        title: item.title,
        tmdbId: item.id,
        type: item.type,
        season: opts.season ?? undefined,
        episode: opts.episode ?? undefined
      })
    },
    onSuccess: ({ torrent, warning }, vars) => {
      if (!item) return
      if (warning) window.alert(warning)
      navigate(openWatch({ torrent, item, season: vars.season, episode: vars.episode }))
    }
  })

  const existing = item
    ? torrents.filter((torrent) => Number(torrent.meta?.tmdbId) === item.id && torrent.meta?.type === item.type)
    : []

  const best = releases.data?.results[0] ?? null
  const fetching = releases.isFetching && !best && !existing.length

  const watchBest = (opts?: { season?: number | null; episode?: number | null }) => {
    if (!item || play.isPending) return
    if (existing[0]) {
      navigate(openWatch({ torrent: existing[0], item, season: opts?.season, episode: opts?.episode }))
      return
    }
    if (best) play.mutate({ torrentId: best.torrentId, season: opts?.season, episode: opts?.episode })
  }

  return {
    releases,
    best,
    existing: existing[0] ?? null,
    watchBest,
    playRelease: (torrentId: string, opts?: { season?: number | null; episode?: number | null }) =>
      play.mutate({ torrentId, season: opts?.season, episode: opts?.episode }),
    pending: play.isPending,
    pendingId: play.variables?.torrentId,
    fetching,
    error:
      play.error instanceof Error
        ? play.error.message
        : play.isError
          ? 'Не удалось начать просмотр'
          : null
  }
}
