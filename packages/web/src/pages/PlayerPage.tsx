import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PlayerPicks } from '../components/PlayerPicks'
import {
  IconBack,
  IconFullscreen,
  IconPause,
  IconPeers,
  IconPip,
  IconPlay,
  IconSeekBack,
  IconSeekForward,
  IconVolume,
  IconVolumeMute
} from '../components/PlayerIcons'
import { api, API_IS_REMOTE, onlineSubtitleUrl, streamUrl, subtitleUrl, transcodeUrl } from '../lib/api'
import { formatBytes, formatDuration, formatSpeed } from '../lib/format'
import { useDeviceMode } from '../lib/device-mode'
import { allowScreenSleep, keepScreenOn, registerBackHandler } from '../lib/native'
import { focusFirstIn, moveFocus } from '../lib/spatial-nav'
import { usePlayerGestures } from '../lib/use-player-gestures'
import {
  collectPlaySources,
  currentHint,
  findPlaySource,
  formatEpisodeLabel,
  listDubs,
  listEpisodes,
  listQualities,
  listSeasons,
  looksLikeTv,
  pickStartFileIndex,
  type PlaySource,
  type VideoQuality
} from '../lib/media'
import { historyKey, watchPath } from '../lib/watch'
import { useTorrent, useTorrents } from '../lib/torrents-context'
import { trackMetric } from '../lib/metrics'
import type { MediaType, TorrentFile } from '../lib/types'

const SEEK_STEP = 10
/** Пультом удобнее прыгать крупнее, чем мышью. */
const TV_SEEK_STEP = 30
const SAVE_EVERY_MS = 5000
const IDLE_MS = 2800

/** Медиа-кнопки пульта приходят в WebView отдельными key-значениями. */
const MEDIA_PLAY_PAUSE = new Set(['MediaPlayPause', 'MediaPlay', 'MediaPause'])

type PlayMode = 'direct' | 'remux' | 'h264'

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function PlayerPage() {
  const { infoHash = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const live = useTorrent(infoHash)
  const { torrents } = useTorrents()

  const title = searchParams.get('title') || live?.name || 'Просмотр'
  const original = searchParams.get('original')
  const poster = searchParams.get('poster')
  const tmdbId = searchParams.get('tmdbId') ? Number(searchParams.get('tmdbId')) : null
  const mediaType = (searchParams.get('type') as MediaType | null) || null
  const year = searchParams.get('year') ? Number(searchParams.get('year')) : null
  const imdbId = searchParams.get('imdbId')
  const requestedFile = searchParams.get('file') ? Number(searchParams.get('file')) : null
  const resumeSeason = searchParams.get('season') ? Number(searchParams.get('season')) : null
  const resumeEpisode = searchParams.get('episode') ? Number(searchParams.get('episode')) : null

  const { isTV, isMobile, isTouch } = useDeviceMode()
  const seekStep = isTV ? TV_SEEK_STEP : SEEK_STEP

  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<HTMLDivElement>(null)
  const idleTimer = useRef<number | null>(null)
  const initialAt = Number(searchParams.get('at') || 0)
  const resumeAt = useRef<number | null>(initialAt > 1 ? initialAt : null)
  const resumeLock = useRef<number | null>(initialAt > 1 ? initialAt : null)
  const recoverKey = useRef<string | null>(null)

  const [fileIndex, setFileIndex] = useState<number | null>(requestedFile)
  const [mode, setMode] = useState<PlayMode>('direct')
  const [seekBase, setSeekBase] = useState(0)
  const [localTime, setLocalTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(true)
  const [idle, setIdle] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [fatal, setFatal] = useState<string | null>(null)
  const [subtitleId, setSubtitleId] = useState('off')
  const [rate, setRate] = useState(1)
  const [bootError, setBootError] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [activeHash, setActiveHash] = useState(infoHash)
  // Программная «яркость»: системную из WebView не подкрутить, поэтому затемняем картинку.
  const [brightness, setBrightness] = useState(1)
  // Пока фокус пультом внутри панели управления, прятать её нельзя.
  const [controlsFocused, setControlsFocused] = useState(false)
  const [subtitleTrackSrc, setSubtitleTrackSrc] = useState<string | null>(null)
  const posRef = useRef(0)
  const startedAt = useRef(Date.now())
  const trackedPlay = useRef(false)

  if (infoHash !== activeHash) {
    setActiveHash(infoHash)
    setFileIndex(requestedFile)
    setArmed(false)
    setFatal(null)
    setBootError(null)
    setSeekBase(0)
    setLocalTime(0)
    setDuration(0)
    setSwitching(false)
    startedAt.current = Date.now()
    trackedPlay.current = false
    recoverKey.current = null
    const at = Number(searchParams.get('at') || 0)
    resumeLock.current = at > 1 ? at : null
    resumeAt.current = at > 1 ? at : null
  }

  const details = useQuery({
    queryKey: ['details', mediaType, tmdbId],
    queryFn: () => api.details(mediaType!, tmdbId!),
    enabled: Boolean(mediaType && tmdbId),
    staleTime: 5 * 60 * 1000
  })

  const searchTitle = details.data?.title || title
  const searchOriginal = details.data?.originalTitle || original
  const searchYear = details.data?.year ?? year
  const searchImdb = details.data?.imdbId || imdbId

  const releases = useQuery({
    queryKey: ['releases', mediaType, tmdbId, searchImdb],
    queryFn: () =>
      api.searchSources({
        query: searchTitle,
        original: searchOriginal && searchOriginal !== searchTitle ? searchOriginal : undefined,
        year: searchYear,
        type: mediaType!,
        imdbId: searchImdb
      }),
    enabled: Boolean(mediaType && tmdbId && searchTitle),
    staleTime: 5 * 60 * 1000
  })

  useEffect(() => {
    if (live || !infoHash) return
    if (recoverKey.current === infoHash) return
    recoverKey.current = infoHash
    let cancelled = false

    const recover = async () => {
      try {
        await api.torrent(infoHash)
        return
      } catch {
        // Раздача снята с движка (рестарт, удаление) — поднимаем снова.
      }

      const meta = {
        title,
        tmdbId: tmdbId ?? undefined,
        type: mediaType ?? undefined
      }

      try {
        const torrentId = /^[a-fA-F0-9]{40}$/.test(infoHash)
          ? `magnet:?xt=urn:btih:${infoHash}`
          : infoHash
        const { torrent } = await api.addTorrent(torrentId, meta)
        if (cancelled) return
        if (requestedFile != null && torrent.files[requestedFile]) {
          await api.selectFile(torrent.infoHash, requestedFile).catch(() => undefined)
        }
        setBootError(null)
        return
      } catch {
        // Старая раздача могла умереть — ищем замену по тайтлу.
      }

      if (!mediaType || !tmdbId) {
        if (!cancelled) {
          recoverKey.current = null
          setBootError('Раздача не найдена')
        }
        return
      }

      try {
        const { results } = await api.searchSources({
          query: searchTitle || title,
          original: searchOriginal && searchOriginal !== (searchTitle || title) ? searchOriginal : undefined,
          year: searchYear,
          type: mediaType,
          imdbId: searchImdb
        })
        const needle = infoHash.toLowerCase()
        const match =
          results.find((item) => item.torrentId.toLowerCase().includes(needle)) || results[0]
        if (!match) {
          if (!cancelled) {
            recoverKey.current = null
            setBootError('Раздача не найдена')
          }
          return
        }
        const { torrent } = await api.addTorrent(match.torrentId, meta)
        if (cancelled) return
        const nextFile =
          pickStartFileIndex(torrent.files, torrent.name, {
            season: resumeSeason,
            episode: resumeEpisode
          }) ?? torrent.mainFileIndex
        navigate(
          watchPath({
            infoHash: torrent.infoHash,
            fileIndex: nextFile,
            title,
            original,
            poster,
            tmdbId,
            type: mediaType,
            year,
            imdbId,
            season: resumeSeason,
            episode: resumeEpisode,
            at: initialAt > 1 ? initialAt : null
          }),
          { replace: true }
        )
        setBootError(null)
      } catch (err) {
        if (!cancelled) {
          recoverKey.current = null
          setBootError(err instanceof Error ? err.message : 'Раздача не найдена')
        }
      }
    }

    void recover()
    return () => {
      cancelled = true
    }
  }, [
    live,
    infoHash,
    title,
    original,
    poster,
    tmdbId,
    mediaType,
    year,
    imdbId,
    searchTitle,
    searchOriginal,
    searchYear,
    searchImdb,
    requestedFile,
    resumeSeason,
    resumeEpisode,
    initialAt,
    navigate
  ])

  const file: TorrentFile | null = useMemo(() => {
    if (!live?.files.length) return null
    if (fileIndex != null && live.files[fileIndex]) return live.files[fileIndex]
    if (live.mainFileIndex != null) return live.files[live.mainFileIndex] ?? null
    return live.files.find((item) => item.isVideo) ?? null
  }, [live, fileIndex])

  const hint = useMemo(() => currentHint(file, live?.name || title), [file, live?.name, title])
  const subSeason = hint.season ?? resumeSeason
  const subEpisode = hint.episode ?? resumeEpisode

  const onlineSubs = useQuery({
    queryKey: ['online-subs', searchImdb, mediaType, subSeason, subEpisode],
    queryFn: () =>
      api.searchSubtitles({
        imdbId: searchImdb!,
        type: mediaType,
        season: subSeason,
        episode: subEpisode
      }),
    enabled: Boolean(searchImdb),
    staleTime: 10 * 60 * 1000
  })

  const sources = useMemo(
    () =>
      collectPlaySources({
        current: live,
        torrents,
        releases: releases.data?.results ?? [],
        tmdbId,
        type: mediaType
      }),
    [live, torrents, releases.data?.results, tmdbId, mediaType]
  )

  const dubs = useMemo(() => listDubs(sources, hint, infoHash), [sources, hint, infoHash])
  const qualities = useMemo(() => listQualities(sources, hint, infoHash), [sources, hint, infoHash])
  const seasons = useMemo(() => {
    const fromSources = listSeasons(sources)
    if (fromSources.length) return fromSources
    return (details.data?.seasons ?? []).filter((item) => item.number > 0).map((item) => item.number)
  }, [sources, details.data?.seasons])
  const seasonForList = hint.season ?? seasons[0] ?? null
  const sourceEpisodes = useMemo(
    () => (seasonForList != null ? listEpisodes(sources, seasonForList, hint, infoHash) : []),
    [sources, seasonForList, hint, infoHash]
  )
  const seasonMeta = useQuery({
    queryKey: ['season', tmdbId, seasonForList],
    queryFn: () => api.seasonEpisodes(tmdbId!, seasonForList!),
    enabled: Boolean(mediaType === 'tv' && tmdbId && seasonForList),
    staleTime: 5 * 60 * 1000
  })
  const episodes = useMemo(() => {
    const byNum = new Map<number, PlaySource>()
    for (const item of seasonMeta.data?.episodes ?? []) {
      byNum.set(item.number, {
        key: `tmdb:${seasonForList}:${item.number}`,
        name: item.name,
        hint: {
          ...hint,
          season: seasonForList,
          episode: item.number
        }
      })
    }
    for (const item of sourceEpisodes) {
      if (item.hint.episode != null) byNum.set(item.hint.episode, item)
    }
    return [...byNum.values()].sort((a, b) => (a.hint.episode ?? 0) - (b.hint.episode ?? 0))
  }, [hint, seasonForList, seasonMeta.data?.episodes, sourceEpisodes])
  const showTv = looksLikeTv(mediaType, sources) || mediaType === 'tv'

  useEffect(() => {
    if (file && fileIndex !== file.index) setFileIndex(file.index)
  }, [file, fileIndex])

  useEffect(() => {
    setArmed(false)
  }, [file?.index, infoHash])

  useEffect(() => {
    if (!file || armed || bootError) return
    if (live?.bufferReady) {
      setArmed(true)
      return
    }
    const peers = live?.numPeers ?? 0
    const armTimer = window.setTimeout(() => {
      if (peers > 0) setArmed(true)
    }, 12_000)
    const failTimer = window.setTimeout(() => {
      if (peers === 0) {
        setBootError(
          'Нет пиров. Сеть может блокировать BitTorrent, антивирус режет DHT, или раздача мёртвая. Выберите другую раздачу.'
        )
        trackMetric('play_fail', { reason: 'no_peers', peers: 0 })
      }
    }, 25_000)
    return () => {
      window.clearTimeout(armTimer)
      window.clearTimeout(failTimer)
    }
  }, [file, live?.bufferReady, live?.numPeers, armed, bootError])

  useEffect(() => {
    if (!file) return
    setMode(file.directPlay ? 'direct' : 'remux')
    if (resumeLock.current == null) setSeekBase(0)
    setFatal(null)
  }, [file?.index, file?.directPlay])

  useEffect(() => {
    if (!infoHash || fileIndex == null) return
    if (resumeLock.current != null) {
      const locked = resumeLock.current
      resumeAt.current = locked > 1 ? locked : null
      if (mode !== 'direct' && locked > 1) setSeekBase(locked)
      return
    }
    const key = historyKey({
      tmdbId,
      type: mediaType,
      infoHash,
      fileIndex,
      season: hint.season,
      episode: hint.episode
    })
    api
      .historyEntry(key)
      .then(({ item }) => {
        if (item && item.position > 20 && item.position / Math.max(item.duration, 1) < 0.97) {
          resumeAt.current = item.position
          if (mode !== 'direct') setSeekBase(item.position)
        }
      })
      .catch(() => undefined)
  }, [infoHash, fileIndex, tmdbId, mediaType, mode, hint.season, hint.episode])

  const src = useMemo(() => {
    if (!armed || !infoHash || fileIndex == null || !file) return ''
    if (mode === 'direct') return streamUrl(infoHash, fileIndex)
    const url = transcodeUrl(infoHash, fileIndex, seekBase)
    return mode === 'h264' ? `${url}${url.includes('?') ? '&' : '?'}video=h264` : url
  }, [armed, infoHash, fileIndex, file, mode, seekBase])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return
    video.src = src
    video.load()
    setWaiting(true)
    void video.play().catch(() => undefined)
  }, [src])

  useEffect(() => {
    const video = videoRef.current
    if (video) video.playbackRate = rate
  }, [rate, src])

  const displayTime = mode === 'direct' ? localTime : seekBase + localTime
  const totalDuration = duration > 0 ? duration : 0
  posRef.current = displayTime

  useEffect(() => {
    if (!infoHash || fileIndex == null) return
    const tick = () => {
      void api
        .setCursor(infoHash, {
          fileIndex,
          position: posRef.current,
          duration: totalDuration
        })
        .catch(() => undefined)
    }
    tick()
    const timer = window.setInterval(tick, 2000)
    return () => window.clearInterval(timer)
  }, [infoHash, fileIndex, totalDuration])

    const saveProgress = useCallback(
    (finished = false) => {
      if (!infoHash || fileIndex == null || displayTime < 5) return
      void api
        .saveHistory(
          historyKey({
            tmdbId,
            type: mediaType,
            infoHash,
            fileIndex,
            season: hint.season,
            episode: hint.episode
          }),
          {
            position: displayTime,
            duration: totalDuration,
            title,
            // Постер мог потеряться в URL (импорт magnet, старая версия) — добираем из TMDB.
            poster: poster || details.data?.poster || undefined,
            infoHash,
            fileIndex,
            tmdbId: tmdbId ?? undefined,
            type: mediaType ?? undefined,
            season: hint.season,
            episode: hint.episode
          }
        )
        .catch(() => undefined)
      if (finished) return
    },
    [
      displayTime,
      fileIndex,
      hint.episode,
      hint.season,
      infoHash,
      mediaType,
      poster,
      details.data?.poster,
      title,
      tmdbId,
      totalDuration
    ]
  )

  useEffect(() => {
    const timer = window.setInterval(() => saveProgress(), SAVE_EVERY_MS)
    return () => {
      window.clearInterval(timer)
      saveProgress()
    }
  }, [saveProgress])

  const seekTo = useCallback(
    (time: number) => {
      const video = videoRef.current
      if (!video || totalDuration <= 0) return
      const next = clamp(time, 0, Math.max(totalDuration - 1, 0))
      if (mode === 'direct') {
        video.currentTime = next
        if (infoHash && fileIndex != null) {
          void api
            .setCursor(infoHash, { fileIndex, position: next, duration: totalDuration })
            .catch(() => undefined)
        }
        return
      }
      setLocalTime(0)
      setSeekBase(next)
    },
    [mode, totalDuration, infoHash, fileIndex]
  )

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => undefined)
    else video.pause()
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stageRef.current?.requestFullscreen().catch(() => undefined)
  }, [])

  const togglePip = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => undefined)
      return
    }
    void video.requestPictureInPicture().catch(() => undefined)
  }, [])

  const leave = useCallback(() => {
    saveProgress()
    navigate(-1)
  }, [navigate, saveProgress])

  const applySource = useCallback(
    async (source: PlaySource, keepPosition: boolean) => {
      const pos = keepPosition ? posRef.current : 0
      if (source.infoHash === infoHash && source.fileIndex != null) {
        if (source.fileIndex === fileIndex) return
        if (keepPosition && pos > 1) {
          resumeLock.current = pos
          resumeAt.current = pos
        } else {
          resumeLock.current = null
          resumeAt.current = null
          setSeekBase(0)
        }
        setFileIndex(source.fileIndex)
        void api.selectFile(infoHash, source.fileIndex).catch(() => undefined)
        return
      }

      setSwitching(true)
      try {
        let hash = source.infoHash
        let nextFile = source.fileIndex ?? null
        if (!hash && source.torrentId) {
          const { torrent } = await api.addTorrent(source.torrentId, {
            title,
            tmdbId: tmdbId ?? undefined,
            type: mediaType ?? undefined
          })
          hash = torrent.infoHash
          const local = collectPlaySources({
            current: torrent,
            torrents: [torrent],
            releases: [],
            tmdbId,
            type: mediaType
          })
          nextFile =
            findPlaySource(local, {
              quality: source.hint.quality,
              dubKey: source.hint.dubKey,
              season: source.hint.season,
              episode: source.hint.episode,
              preferHash: torrent.infoHash
            })?.fileIndex ??
            pickStartFileIndex(torrent.files, torrent.name) ??
            torrent.mainFileIndex
        }
        if (!hash) return
                navigate(
          watchPath({
            infoHash: hash,
            fileIndex: nextFile,
            title,
            original: searchOriginal,
            poster: poster || details.data?.poster || null,
            tmdbId,
            type: mediaType,
            year: searchYear,
            imdbId: searchImdb,
            at: keepPosition && pos > 1 ? pos : null
          }),
          { replace: true }
        )
      } catch (err) {
        setFatal(err instanceof Error ? err.message : 'Не удалось переключить раздачу')
      } finally {
        setSwitching(false)
      }
    },
    [fileIndex, infoHash, mediaType, navigate, poster, details.data?.poster, searchImdb, searchOriginal, searchYear, title, tmdbId]
  )

  const switchTo = useCallback(
    (
      want: {
        quality?: VideoQuality | null
        dubKey?: string | null
        season?: number | null
        episode?: number | null
      },
      keepPosition: boolean
    ) => {
      const dubChanged = want.dubKey != null && want.dubKey !== hint.dubKey
      const next =
        findPlaySource(sources, {
          ...want,
          preferHash: dubChanged ? null : infoHash
        }) || findPlaySource(sources, want)
      if (next) void applySource(next, keepPosition)
    },
    [applySource, hint.dubKey, infoHash, sources]
  )

  const onVideoError = useCallback(() => {
    if (mode === 'direct') {
      setMode('remux')
      return
    }
    if (mode === 'remux') {
      setMode('h264')
      return
    }
    setFatal(
      'Не удалось декодировать файл даже через ffmpeg. Откройте другую раздачу — лучше MP4 / H.264 1080p.'
    )
    trackMetric('play_fail', { reason: 'codec', peers: live?.numPeers })
  }, [mode, live?.numPeers])

  const markActive = useCallback(() => {
    setIdle(false)
    if (idleTimer.current) window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS)
  }, [])

  useEffect(() => {
    markActive()
    return () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current)
    }
  }, [markActive])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
    video.muted = muted
  }, [volume, muted])

  const controlsHidden = idle && playing && !controlsFocused

  /** Показывает панель и переводит на неё фокус — вход в «режим пульта». */
  const revealControls = useCallback(() => {
    markActive()
    setControlsFocused(true)
    window.setTimeout(() => {
      if (controlsRef.current && !controlsRef.current.contains(document.activeElement)) {
        focusFirstIn(controlsRef.current)
      }
    }, 0)
  }, [markActive])

  /** Возвращает фокус на видео и отпускает панель. */
  const dismissControls = useCallback(() => {
    setControlsFocused(false)
    if (controlsRef.current?.contains(document.activeElement)) {
      ;(document.activeElement as HTMLElement).blur()
    }
    setIdle(true)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return

      // Медиа-кнопки пульта работают в любом состоянии оверлея.
      if (MEDIA_PLAY_PAUSE.has(event.key)) {
        event.preventDefault()
        markActive()
        togglePlay()
        return
      }
      if (event.key === 'MediaFastForward' || event.key === 'MediaTrackNext') {
        event.preventDefault()
        markActive()
        seekTo(displayTime + seekStep)
        return
      }
      if (event.key === 'MediaRewind' || event.key === 'MediaTrackPrevious') {
        event.preventDefault()
        markActive()
        seekTo(displayTime - seekStep)
        return
      }
      if (event.key === 'MediaStop') {
        event.preventDefault()
        leave()
        return
      }

      const inControls = Boolean(controlsRef.current?.contains(event.target as Node))

      if (isTV) {
        // Пока фокус в панели — стрелки двигают фокус между кнопками,
        // иначе перематывают и регулируют громкость.
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          if (inControls) {
            if (event.key === 'ArrowUp' && !moveFocus('up', controlsRef.current ?? document)) dismissControls()
            else if (event.key === 'ArrowDown') moveFocus('down', controlsRef.current ?? document)
          } else {
            revealControls()
          }
          return
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          const direction = event.key === 'ArrowRight' ? 1 : -1
          if (inControls) moveFocus(direction > 0 ? 'right' : 'left', controlsRef.current ?? document)
          else {
            markActive()
            seekTo(displayTime + direction * seekStep)
          }
          return
        }
        if (event.key === 'Enter') {
          // Внутри панели Enter должен нажимать кнопку, а не ставить на паузу.
          if (inControls) return
          event.preventDefault()
          markActive()
          togglePlay()
          return
        }
      }

      if (
        event.target instanceof HTMLButtonElement &&
        (event.key === ' ' || event.key === 'Enter')
      ) {
        return
      }

      switch (event.key) {
        case ' ':
        case 'k':
          event.preventDefault()
          togglePlay()
          break
        case 'ArrowRight':
          seekTo(displayTime + seekStep)
          break
        case 'ArrowLeft':
          seekTo(displayTime - seekStep)
          break
        case 'ArrowUp':
          setVolume((value) => clamp(value + 0.05, 0, 1))
          break
        case 'ArrowDown':
          setVolume((value) => clamp(value - 0.05, 0, 1))
          break
        case 'm':
          setMuted((value) => !value)
          break
        case 'f':
          toggleFullscreen()
          break
        case 'p':
          togglePip()
          break
        case 'Escape':
        case 'Backspace':
          if (document.fullscreenElement) break
          // Первый «Назад» прячет оверлей, второй возвращает в каталог.
          if (controlsFocused) dismissControls()
          else leave()
          break
        default:
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    controlsFocused,
    dismissControls,
    displayTime,
    isTV,
    leave,
    markActive,
    revealControls,
    seekStep,
    seekTo,
    toggleFullscreen,
    togglePip,
    togglePlay
  ])

  // Аппаратная кнопка «Назад» на пульте и на телефоне.
  useEffect(
    () =>
      registerBackHandler(() => {
        if (document.fullscreenElement) {
          void document.exitFullscreen()
          return true
        }
        if (controlsFocused) {
          dismissControls()
          return true
        }
        leave()
        return true
      }),
    [controlsFocused, dismissControls, leave]
  )

  // Экран не должен гаснуть во время просмотра.
  useEffect(() => {
    if (!playing) {
      void allowScreenSleep()
      return
    }
    void keepScreenOn()
    return () => {
      void allowScreenSleep()
    }
  }, [playing])

  const videos = live?.files.filter((item) => item.isVideo) ?? []
  const torrentSubs = useMemo(
    () => live?.files.filter((item) => item.isSubtitle) ?? [],
    [live?.files]
  )
  const subtitleOptions = useMemo(() => {
    const fromTorrent = torrentSubs.map((item) => ({
      id: `t:${item.index}`,
      label: `Из раздачи · ${item.name}`,
      src: infoHash ? subtitleUrl(infoHash, item.index) : '',
      lang: /rus|ru|рус/i.test(item.name) ? 'ru' : /eng|en|англ/i.test(item.name) ? 'en' : 'und'
    }))
    const fromOnline = (onlineSubs.data?.items ?? []).map((item) => ({
      id: `o:${item.id}`,
      label: item.label,
      src: onlineSubtitleUrl(item.url),
      lang: item.lang
    }))
    return [...fromTorrent, ...fromOnline]
  }, [torrentSubs, onlineSubs.data?.items, infoHash])

  const activeSubtitle = subtitleOptions.find((item) => item.id === subtitleId) ?? null

  useEffect(() => {
    setSubtitleId('off')
  }, [infoHash, fileIndex, subSeason, subEpisode])

  /*
    <track> с чужого origin браузер грузит только в CORS-режиме, а это заставило бы
    и само видео идти через CORS. В APK сервер всегда чужой, поэтому субтитры
    выкачиваем обычным fetch и подсовываем плееру blob: с того же origin.
  */
  useEffect(() => {
    const source = activeSubtitle?.src
    if (!source) {
      setSubtitleTrackSrc(null)
      return
    }
    if (!API_IS_REMOTE) {
      setSubtitleTrackSrc(source)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null

    void fetch(source)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
      .then((text) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }))
        setSubtitleTrackSrc(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setSubtitleTrackSrc(null)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [activeSubtitle?.src])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const apply = () => {
      for (const track of Array.from(video.textTracks)) {
        track.mode = activeSubtitle ? 'showing' : 'hidden'
      }
    }
    apply()
    const onLoad = () => apply()
    video.addEventListener('loadeddata', onLoad)
    const timer = window.setTimeout(apply, 400)
    return () => {
      video.removeEventListener('loadeddata', onLoad)
      window.clearTimeout(timer)
    }
  }, [activeSubtitle, src])

  const progress = file ? file.progress : live?.progress ?? 0
  const overlayNeeded = Boolean(fatal || bootError || !file || waiting || !armed || switching)
  const ahead = live?.bufferAhead ?? 0

  // Жесты — только там, где есть палец: на ТВ и на десктопе они мешают.
  const gesturesEnabled = isMobile && isTouch
  const gestureFeedback = usePlayerGestures({
    enabled: gesturesEnabled,
    targetRef: stageRef,
    seekBy: (seconds) => seekTo(displayTime + seconds),
    doubleTapSeconds: SEEK_STEP,
    volume,
    setVolume: (value) => {
      setVolume(value)
      setMuted(false)
    },
    brightness,
    setBrightness,
    onTap: () => (controlsHidden ? markActive() : setIdle(true)),
    ignoreSelector: '.player__controls, .player__top'
  })

  const onTimeline = (event: React.MouseEvent<HTMLDivElement>) => {
    if (totalDuration <= 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    seekTo(clamp((event.clientX - rect.left) / rect.width, 0, 1) * totalDuration)
  }

  const ratio = totalDuration > 0 ? clamp(displayTime / totalDuration, 0, 1) : 0
  const bufferEnd =
    file && file.length ? clamp(ratio + (ahead || file.downloaded) / file.length, 0, 1) : progress
  const nowLine = [
    hint.season != null && hint.episode != null ? formatEpisodeLabel(hint.season, hint.episode) : null,
    hint.dubLabel !== 'По умолчанию' ? hint.dubLabel : null,
    hint.quality
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div
      className={`player${controlsHidden ? ' player--idle' : ''}`}
      /* Стрелки на ТВ обрабатывает сам плеер, а не глобальная D-Pad-навигация. */
      data-spatial-nav="off"
      onMouseMove={markActive}
      onClick={markActive}
    >
      <div className="player__stage" ref={stageRef}>
        <video
          ref={videoRef}
          className="player__video"
          style={brightness < 1 ? { filter: `brightness(${brightness.toFixed(2)})` } : undefined}
          /* На телефоне тапами и двойными тапами управляет usePlayerGestures. */
          onClick={gesturesEnabled ? undefined : togglePlay}
          onDoubleClick={gesturesEnabled ? undefined : toggleFullscreen}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => {
            setWaiting(false)
            if (!trackedPlay.current) {
              trackedPlay.current = true
              trackMetric('play_success', {
                ttff_ms: Date.now() - startedAt.current,
                peers: live?.numPeers
              })
            }
          }}
          onCanPlay={() => {
            setWaiting(false)
            const video = videoRef.current
            if (video && mode === 'direct' && resumeAt.current != null) {
              video.currentTime = resumeAt.current
              resumeAt.current = null
            }
          }}
          onTimeUpdate={() => {
            const video = videoRef.current
            if (video) setLocalTime(video.currentTime)
          }}
          onDurationChange={() => {
            const video = videoRef.current
            if (video && Number.isFinite(video.duration) && video.duration > 0) {
              setDuration(video.duration + (mode === 'direct' ? 0 : seekBase))
            }
          }}
          onEnded={() => saveProgress(true)}
          onError={onVideoError}
        >
          {activeSubtitle && subtitleTrackSrc ? (
            <track
              key={activeSubtitle.id}
              kind="subtitles"
              src={subtitleTrackSrc}
              srcLang={activeSubtitle.lang || 'ru'}
              label={activeSubtitle.label}
              default
            />
          ) : null}
        </video>

        {gestureFeedback ? (
          <div className="player__gesture" role="status" aria-live="polite">
            <span className="player__gesture-label">{gestureFeedback.label}</span>
            {gestureFeedback.kind === 'seek' ? null : (
              <span className="player__gesture-bar">
                <span style={{ width: `${Math.round(gestureFeedback.value * 100)}%` }} />
              </span>
            )}
          </div>
        ) : null}

        <div className="player__top">
          <button type="button" className="player__icon" onClick={leave} title="Назад">
            <IconBack />
          </button>
          <div className="player__head">
            <div className="player__title">{title}</div>
            {nowLine ? <div className="player__now">{nowLine}</div> : null}
            <div className="player__sub">
              {file
                ? `${mode === 'direct' ? 'Поток P2P' : mode === 'h264' ? 'Перекодирование H.264' : 'Ремукс ffmpeg'} · ${file.name}`
                : 'Ищем пиров и качаем начало файла…'}
            </div>
          </div>
        </div>

        {overlayNeeded ? (
          <div className="player__overlay">
            <div className="player__overlay-box">
              {fatal || bootError ? (
                <>
                  <h2>Не удалось начать просмотр</h2>
                  <p>{fatal || bootError}</p>
                  <button type="button" className="login-btn" onClick={leave}>
                    Назад
                  </button>
                </>
              ) : (
                <>
                  <div className="player__spinner" />
                  <p>
                    {switching
                      ? 'Подключаем другую раздачу…'
                      : !file
                        ? 'Получаем метаданные раздачи…'
                        : !armed && (live?.numPeers ?? 0) === 0
                          ? 'Ищем пиров. Если сеть режет BitTorrent, раздача может не стартовать.'
                          : !armed
                            ? 'Качаем начало файла (последовательный P2P)…'
                            : 'Буферизация…'}
                  </p>
                  {live ? (
                    <p className="player__stats-line">
                      {live.numPeers} пиров · {formatSpeed(live.downloadSpeed)}
                      {ahead ? ` · буфер ${formatBytes(ahead)}` : ''}
                      {file ? ` · файл ${(progress * 100).toFixed(0)}%` : ''}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : null}

        <div
          className="player__controls"
          ref={controlsRef}
          onPointerDown={markActive}
          onFocus={() => setControlsFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) setControlsFocused(false)
          }}
        >
          <PlayerPicks
            dubs={dubs}
            qualities={qualities}
            seasons={seasons}
            episodes={episodes}
            dubKey={hint.dubKey}
            dubLabel={hint.dubLabel}
            quality={hint.quality}
            season={hint.season ?? seasonForList}
            episode={hint.episode}
            showTv={showTv}
            disabled={switching}
            onDub={(key) => {
              const pick = dubs.find((item) => item.hint.dubKey === key)
              if (pick) void applySource(pick, true)
              else
                switchTo(
                  { dubKey: key, quality: hint.quality, season: hint.season, episode: hint.episode },
                  true
                )
            }}
            onQuality={(quality: VideoQuality) => {
              const pick = qualities.find((item) => item.hint.quality === quality)
              if (pick) void applySource(pick, true)
              else
                switchTo({ quality, dubKey: hint.dubKey, season: hint.season, episode: hint.episode }, true)
            }}
            onSeason={(season) => {
              const list = listEpisodes(sources, season, hint, infoHash)
              const next =
                list.find((item) => item.hint.episode === (hint.episode || 1)) ||
                list.find((item) => item.hint.episode === 1) ||
                list[0] ||
                findPlaySource(sources, {
                  season,
                  dubKey: hint.dubKey,
                  quality: hint.quality,
                  preferHash: infoHash
                })
              if (next) void applySource(next, false)
            }}
            onEpisode={(episode) =>
              switchTo(
                {
                  season: hint.season ?? seasonForList,
                  episode,
                  dubKey: hint.dubKey,
                  quality: hint.quality
                },
                false
              )
            }
          />

          <div className="player__timeline" onClick={onTimeline}>
            <div className="player__track">
              <div className="player__buffer" style={{ width: `${bufferEnd * 100}%` }} />
              <div className="player__played" style={{ width: `${ratio * 100}%` }} />
            </div>
            <div className="player__knob" style={{ left: `${ratio * 100}%` }} />
          </div>

          <div className="player__row">
            <button type="button" className="player__icon" onClick={togglePlay} title={playing ? 'Пауза' : 'Играть'}>
              {playing ? <IconPause /> : <IconPlay />}
            </button>
            <button
              type="button"
              className="player__icon"
              onClick={() => seekTo(displayTime - seekStep)}
              title={`-${seekStep} сек`}
            >
              <IconSeekBack />
            </button>
            <button
              type="button"
              className="player__icon"
              onClick={() => seekTo(displayTime + seekStep)}
              title={`+${seekStep} сек`}
            >
              <IconSeekForward />
            </button>
            <span className="player__time">
              {formatDuration(displayTime)} / {totalDuration ? formatDuration(totalDuration) : '—'}
            </span>
            <button
              type="button"
              className="player__icon"
              onClick={() => setMuted((value) => !value)}
              title={muted ? 'Включить звук' : 'Без звука'}
            >
              {muted || volume === 0 ? <IconVolumeMute /> : <IconVolume />}
            </button>
            <input
              className="player__volume"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              title="Громкость"
              onChange={(event) => {
                setVolume(Number(event.target.value))
                setMuted(false)
              }}
            />
            <select
              className="player__select"
              value={rate}
              title="Скорость"
              onChange={(event) => setRate(Number(event.target.value))}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (
                <option key={value} value={value}>
                  {value === 1 ? '1×' : `${value}×`}
                </option>
              ))}
            </select>
            <select
              className="player__select"
              value={mode}
              title="Режим потока"
              onChange={(event) => {
                const next = event.target.value as PlayMode
                if (next !== 'direct' && displayTime > 1) setSeekBase(displayTime)
                if (next === 'direct' && displayTime > 1) {
                  resumeLock.current = displayTime
                  resumeAt.current = displayTime
                }
                setMode(next)
              }}
            >
              <option value="direct">Прямой поток</option>
              <option value="remux">Ремукс</option>
              <option value="h264">H.264</option>
            </select>
            <select
              className="player__select"
              value={file?.index ?? ''}
              title="Файл"
              onChange={(event) => {
                const index = Number(event.target.value)
                if (!Number.isFinite(index)) return
                resumeLock.current = null
                resumeAt.current = null
                setSeekBase(0)
                setFileIndex(index)
                void api.selectFile(infoHash, index).catch(() => undefined)
              }}
            >
              {(videos.length ? videos : file ? [file] : []).length ? (
                (videos.length ? videos : file ? [file] : []).map((item) => (
                  <option key={item.index} value={item.index}>
                    {item.name}
                  </option>
                ))
              ) : (
                <option value="">Файл загружается…</option>
              )}
            </select>
            <select
              className="player__select"
              value={subtitleId}
              title="Субтитры"
              onChange={(event) => setSubtitleId(event.target.value)}
            >
              <option value="off">
                {subtitleOptions.length
                  ? 'Субтитры выкл.'
                  : onlineSubs.isFetching
                    ? 'Ищем субтитры…'
                    : 'Нет субтитров'}
              </option>
              {subtitleOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <span className="player__grow" />
            {live ? (
              <span className="player__stats-line player__stats-line--peers">
                <IconPeers /> {live.numPeers} · ↓ {formatSpeed(live.downloadSpeed)}
              </span>
            ) : null}
            <button type="button" className="player__icon" onClick={togglePip} title="Картинка в картинке">
              <IconPip />
            </button>
            <button type="button" className="player__icon" onClick={toggleFullscreen} title="На весь экран">
              <IconFullscreen />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
