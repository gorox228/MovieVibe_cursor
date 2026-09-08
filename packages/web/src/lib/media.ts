import { isJunkName, parseEpisode } from '@movievibe/shared'
import type { SourceResult, TorrentFile, TorrentInfo } from './types'

export type VideoQuality = '480p' | '720p' | '1080p' | '2160p'

interface MediaHint {
  quality: VideoQuality | null
  season: number | null
  episode: number | null
  dubKey: string
  dubLabel: string
}

export interface PlaySource {
  key: string
  infoHash?: string
  torrentId?: string
  fileIndex?: number
  name: string
  hint: MediaHint
}

const QUALITY_ORDER: VideoQuality[] = ['2160p', '1080p', '720p', '480p']

const DEFAULT_DUB_KEY = 'default'
const DEFAULT_DUB_LABEL = 'По умолчанию'

const QUALITY_PATTERNS: Array<[RegExp, VideoQuality]> = [
  [/\b(2160p|4k|uhd)\b/i, '2160p'],
  [/\b(1080p|1080i|full\s*hd|fhd)\b/i, '1080p'],
  [/\b720p\b/i, '720p'],
  [/\b(480p|sd)\b/i, '480p']
]

const DUB_STUDIOS: Array<[RegExp, string]> = [
  [/\blost[\s._-]?films?\b/i, 'LostFilm'],
  [/\bnew[\s._-]?studio\b/i, 'NewStudio'],
  [/\bbaibako\b/i, 'BaibaKo'],
  [/\bkuraj[\s._-]?bambey|\bkuraj\b/i, 'Kuraj-Bambey'],
  [/\btv[\s._-]?shows?\b/i, 'TVShows'],
  [/\bcold[\s._-]?films?\b/i, 'ColdFilm'],
  [/\balex[\s._-]?films?\b/i, 'AlexFilm'],
  [/\bjaskier\b/i, 'Jaskier'],
  [/\bhd[\s._-]?rezka\b/i, 'HDrezka'],
  [/\bmegogo\b/i, 'MEGOGO'],
  [/\bitunes\b/i, 'iTunes'],
  [/\bnetflix\b/i, 'Netflix'],
  [/\bidea[\s._-]?films?\b/i, 'IdeaFilm'],
  [/\bsound[\s._-]?films?\b/i, 'SoundFilm'],
  [/\bnova[\s._-]?media|\bnm[\s._-]?studio\b/i, 'Novamedia'],
  [/\boctopus\b/i, 'Octopus'],
  [/\bkubik[\s._-]?v[\s._-]?kubike|\bkubik\b/i, 'Kubik'],
  [/\bsoft[\s._-]?box\b/i, 'SoftBox'],
  [/\bviruse?[\s._-]?project\b/i, 'ViruseProject'],
  [/\bhot[\s._-]?corn\b/i, 'HotCorn'],
  [/\bkerob\b/i, 'Kerob'],
  [/\bleo[\s._-]?transfer\b/i, 'Leo Transfer'],
  [/\bglory[\s._-]?film\b/i, 'GloryFilm'],
  [/\bневафильм|nevafilm/i, 'Невафильм'],
  [/\bпифагор|pythagor/i, 'Пифагор'],
  [/\bкупикод|kupikod/i, 'КупиКод'],
  [/\bсыендук|syenduk/i, 'Сыендук'],
  [/\bams\b/i, 'AMS'],
  [/\bfiliza\b/i, 'Filiza']
]

const DUB_TYPES: Array<[RegExp, string]> = [
  [/\b(official\s*)?dub(?:le|bing)?\b|\bдубляж\b|\bдублирован/i, 'Дубляж'],
  [/\bмво\b|\bmvo\b|многоголос/i, 'Многоголосый'],
  [/\bдвo\b|\bdvo\b|двухголос|двуголос/i, 'Двухголосый'],
  [/\bavo\b|авторск/i, 'Авторский'],
  [/\bline\b|одноголос|закадр/i, 'Закадр'],
  [/\b(original|оригинал)\b/i, 'Оригинал'],
  [/\bukr|украин/i, 'Украинский'],
  [/\b(rus|russian|рус(?:ский)?|лицензи)/i, 'Русский'],
  [/\b(eng|english|англ)/i, 'Английский'],
  [/\bmulti(?:audio)?\b|dual.?audio|мультиязыч|несколько дорожек/i, 'Мультизвук']
]

function isJunkFile(file: { name: string; path?: string }): boolean {
  return isJunkName(`${file.path || ''} ${file.name}`)
}

function normalizeQuality(value: string | null | undefined): VideoQuality | null {
  if (!value) return null
  const found = QUALITY_PATTERNS.find(([pattern]) => pattern.test(value))
  return found ? found[1] : null
}

function firstLabel(patterns: Array<[RegExp, string]>, text: string): string | null {
  for (const [pattern, label] of patterns) {
    if (pattern.test(text)) return label
  }
  return null
}

function parseMediaHint(text: string): MediaHint {
  const studio = firstLabel(DUB_STUDIOS, text)
  const kind = firstLabel(DUB_TYPES, text)
  const dubLabel = studio || kind || DEFAULT_DUB_LABEL
  const { season, episode } = parseEpisode(text)
  return {
    quality: normalizeQuality(text),
    season,
    episode,
    dubKey: dubLabel === DEFAULT_DUB_LABEL ? DEFAULT_DUB_KEY : dubLabel.toLowerCase(),
    dubLabel
  }
}

function mergeHints(primary: MediaHint, fallback: MediaHint): MediaHint {
  return {
    quality: primary.quality || fallback.quality,
    season: primary.season ?? fallback.season,
    episode: primary.episode ?? fallback.episode,
    dubKey: primary.dubKey !== DEFAULT_DUB_KEY ? primary.dubKey : fallback.dubKey,
    dubLabel: primary.dubLabel !== DEFAULT_DUB_LABEL ? primary.dubLabel : fallback.dubLabel
  }
}

export function formatEpisodeLabel(season: number, episode: number): string {
  return `Сезон ${season} · серия ${String(episode).padStart(2, '0')}`
}

function videoFiles(files: TorrentFile[]): TorrentFile[] {
  const videos = files.filter((file) => file.isVideo)
  const featured = videos.filter((file) => !isJunkFile(file))
  return featured.length ? featured : videos
}

export function pickStartFileIndex(
  files: TorrentFile[],
  torrentName = '',
  prefer?: { season?: number | null; episode?: number | null }
): number | null {
  const list = videoFiles(files)
  if (!list.length) return null
  const torrentHint = parseMediaHint(torrentName)
  const annotated = list.map((file) => ({
    file,
    hint: mergeHints(parseMediaHint(file.path || file.name), torrentHint)
  }))
  const episodes = annotated.filter((item) => item.hint.season != null && item.hint.episode != null)
  if (episodes.length) {
    if (prefer?.season != null && prefer.episode != null) {
      const exact = episodes.find(
        (item) => item.hint.season === prefer.season && item.hint.episode === prefer.episode
      )
      if (exact) return exact.file.index
    }
    if (prefer?.season != null) {
      const inSeason = episodes.filter((item) => item.hint.season === prefer.season)
      if (inSeason.length) {
        inSeason.sort((a, b) => (a.hint.episode ?? 0) - (b.hint.episode ?? 0))
        return inSeason[0].file.index
      }
    }
    episodes.sort(
      (a, b) =>
        (a.hint.season ?? 0) - (b.hint.season ?? 0) ||
        (a.hint.episode ?? 0) - (b.hint.episode ?? 0)
    )
    return episodes[0].file.index
  }
  return [...list].sort((a, b) => b.length - a.length)[0]?.index ?? null
}

function hashFromTorrentId(id: string | undefined): string | null {
  if (!id) return null
  const magnet = id.match(/btih:([a-z0-9]{32,40})/i)
  if (magnet) return magnet[1].toLowerCase()
  if (/^[a-f0-9]{40}$/i.test(id) || /^[a-z2-7]{32}$/i.test(id)) return id.toLowerCase()
  return null
}

function sourcesFromTorrent(torrent: TorrentInfo): PlaySource[] {
  const torrentHint = parseMediaHint(torrent.name)
  return videoFiles(torrent.files).map((file) => ({
    key: `t:${torrent.infoHash}:${file.index}`,
    infoHash: torrent.infoHash,
    fileIndex: file.index,
    name: file.name,
    hint: mergeHints(parseMediaHint(file.path || file.name), torrentHint)
  }))
}

export function collectPlaySources(opts: {
  current: TorrentInfo | null
  torrents: TorrentInfo[]
  releases: SourceResult[]
  tmdbId: number | null
  type?: string | null
}): PlaySource[] {
  const out: PlaySource[] = []
  const seenHashes = new Set<string>()

  const relevant = opts.torrents.filter((torrent) => {
    if (opts.current && torrent.infoHash === opts.current.infoHash) return true
    if (opts.tmdbId && Number(torrent.meta?.tmdbId) === opts.tmdbId) return true
    return false
  })

  if (opts.current && !relevant.some((torrent) => torrent.infoHash === opts.current?.infoHash)) {
    relevant.unshift(opts.current)
  }

  for (const torrent of relevant) {
    seenHashes.add(torrent.infoHash.toLowerCase())
    out.push(...sourcesFromTorrent(torrent))
  }

  for (const release of opts.releases) {
    const hash = hashFromTorrentId(release.torrentId)
    if (hash && seenHashes.has(hash)) continue
    const hint = parseMediaHint(release.title)
    if (!hint.quality) hint.quality = normalizeQuality(release.quality)
    if (release.dubKey && release.dubLabel) {
      hint.dubKey = release.dubKey
      hint.dubLabel = release.dubLabel
    } else if (hint.dubKey === DEFAULT_DUB_KEY && release.hasRussian) {
      hint.dubKey = 'русский'
      hint.dubLabel = 'Русский'
    }
    out.push({
      key: `r:${release.id}`,
      torrentId: release.torrentId,
      name: release.title,
      hint
    })
  }

  return out
}

function scoreSource(
  source: PlaySource,
  want: {
    quality?: VideoQuality | null
    dubKey?: string | null
    season?: number | null
    episode?: number | null
    preferHash?: string | null
  }
): number {
  const hint = source.hint
  if (want.quality && hint.quality && hint.quality !== want.quality) return -1
  // Конкретная озвучка — только точное совпадение (иначе текущая раздача всегда побеждает).
  if (want.dubKey && want.dubKey !== DEFAULT_DUB_KEY && hint.dubKey !== want.dubKey) return -1
  if (want.season != null && hint.season != null && hint.season !== want.season) return -1
  if (want.episode != null && hint.episode != null && hint.episode !== want.episode) return -1

  let score = 0
  if (source.infoHash && want.preferHash && source.infoHash === want.preferHash) score += 50
  if (source.infoHash) score += 24
  if (source.fileIndex != null) score += 6
  if (want.quality && hint.quality === want.quality) score += 12
  if (want.dubKey && hint.dubKey === want.dubKey) score += 10
  if (want.season != null && hint.season === want.season) score += 8
  if (want.episode != null && hint.episode === want.episode) score += 14
  else if (want.episode != null && hint.episode == null) score += 3
  return score
}

export function findPlaySource(
  sources: PlaySource[],
  want: {
    quality?: VideoQuality | null
    dubKey?: string | null
    season?: number | null
    episode?: number | null
    preferHash?: string | null
  }
): PlaySource | null {
  let best: PlaySource | null = null
  let bestScore = -1
  for (const source of sources) {
    const score = scoreSource(source, want)
    if (score > bestScore) {
      best = source
      bestScore = score
    }
  }
  return bestScore >= 0 ? best : null
}

export function currentHint(file: TorrentFile | null, torrentName: string): MediaHint {
  if (!file) return parseMediaHint(torrentName)
  return mergeHints(parseMediaHint(file.path || file.name), parseMediaHint(torrentName))
}

export function listQualities(sources: PlaySource[], current: MediaHint, preferHash?: string | null): PlaySource[] {
  return QUALITY_ORDER.map((quality) => {
    const found =
      findPlaySource(sources, {
        quality,
        dubKey: current.dubKey,
        season: current.season,
        episode: current.episode,
        preferHash
      }) ||
      findPlaySource(sources, {
        quality,
        season: current.season,
        episode: current.episode,
        preferHash
      })
    return found?.hint.quality === quality ? found : null
  }).filter((item): item is PlaySource => Boolean(item))
}

export function listDubs(sources: PlaySource[], current: MediaHint, preferHash?: string | null): PlaySource[] {
  const keys = new Map<string, PlaySource>()
  for (const source of sources) {
    const key = source.hint.dubKey
    if (keys.has(key)) continue
    const sameDub = key === current.dubKey
    const match =
      findPlaySource(sources, {
        dubKey: key,
        quality: current.quality,
        season: current.season,
        episode: current.episode,
        preferHash: sameDub ? preferHash : null
      }) ||
      findPlaySource(sources, {
        dubKey: key,
        season: current.season,
        episode: current.episode,
        preferHash: sameDub ? preferHash : null
      }) ||
      source
    keys.set(key, match.hint.dubKey === key ? match : source)
  }
  return [...keys.values()].sort((a, b) => {
    const aDefault = a.hint.dubKey === DEFAULT_DUB_KEY ? 1 : 0
    const bDefault = b.hint.dubKey === DEFAULT_DUB_KEY ? 1 : 0
    return aDefault - bDefault || a.hint.dubLabel.localeCompare(b.hint.dubLabel, 'ru')
  })
}

export function listSeasons(sources: PlaySource[]): number[] {
  const set = new Set<number>()
  for (const source of sources) {
    if (source.hint.season != null) set.add(source.hint.season)
  }
  return [...set].sort((a, b) => a - b)
}

export function listEpisodes(
  sources: PlaySource[],
  season: number,
  current: MediaHint,
  preferHash?: string | null
): PlaySource[] {
  const byEpisode = new Map<number, PlaySource>()
  for (const source of sources) {
    if (source.hint.season !== season || source.hint.episode == null) continue
    const match =
      findPlaySource(sources, {
        season,
        episode: source.hint.episode,
        dubKey: current.dubKey,
        quality: current.quality,
        preferHash
      }) || source
    const prev = byEpisode.get(source.hint.episode)
    if (!prev || scoreSource(match, { season, episode: source.hint.episode, preferHash }) > scoreSource(prev, { season, episode: source.hint.episode, preferHash })) {
      byEpisode.set(source.hint.episode, match)
    }
  }
  return [...byEpisode.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, source]) => source)
}

export function looksLikeTv(type: string | null | undefined, sources: PlaySource[]): boolean {
  if (type === 'tv') return true
  return sources.some((source) => source.hint.season != null && source.hint.episode != null)
}
