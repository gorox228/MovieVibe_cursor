export type MediaType = 'movie' | 'tv'

export interface CatalogItem {
  id: number
  type: MediaType
  title: string
  originalTitle: string
  overview: string
  poster: string | null
  backdrop: string | null
  rating: number | null
  votes: number
  year: number | null
  genreIds: number[]
}

export interface CatalogPage {
  page: number
  totalPages: number
  totalResults: number
  items: CatalogItem[]
}

export interface TitleDetails extends CatalogItem {
  imdbId: string | null
  tagline: string
  runtime: number | null
  status: string
  genres: { id: number; name: string }[]
  countries: string[]
  seasons: { id: number; number: number; name: string; episodes: number; poster: string | null }[]
  cast: { id: number; name: string; character: string; photo: string | null }[]
  crew: { id: number; name: string; job: string }[]
  trailers: { key: string; name: string; type: string }[]
  recommendations: CatalogItem[]
}

export interface SourceResult {
  id: string
  source: string
  sourceName: string
  title: string
  torrentId: string
  size: number | null
  seeders: number | null
  leechers: number | null
  downloads: number
  year: number | null
  publishedAt: string | null
  quality: string | null
  qualityRank: number
  releaseType: string | null
  codec: string | null
  hdr: boolean
  is3d: boolean
  hasRussian: boolean
}

export interface TorrentFile {
  index: number
  name: string
  path: string
  length: number
  downloaded: number
  progress: number
  isVideo: boolean
  isSubtitle: boolean
  directPlay: boolean
}

export interface TorrentInfo {
  infoHash: string
  name: string
  magnetURI: string
  length: number
  downloaded: number
  uploaded: number
  progress: number
  downloadSpeed: number
  uploadSpeed: number
  numPeers: number
  timeRemaining: number | null
  ready: boolean
  paused: boolean
  done: boolean
  path: string
  mainFileIndex: number | null
  files: TorrentFile[]
}

export interface LibraryItem {
  id: number
  type: MediaType
  title: string
  poster: string | null
  year: number | null
  rating: number | null
  addedAt?: number
}

export interface HistoryEntry {
  key: string
  position: number
  duration: number
  updatedAt: number
  title?: string
  poster?: string | null
  infoHash?: string
  fileIndex?: number
  tmdbId?: number
  type?: MediaType
}

export interface AppConfig {
  language: string
  region: string
  downloadDir: string
  downloadLimit: number
  uploadLimit: number
  maxConnections: number
  deleteFilesOnRemove: boolean
  hasTmdbKey: boolean
  sources: {
    archive: { enabled: boolean }
    jackett: { enabled: boolean; url: string; apiKey: string; indexers: string }
  }
}

export interface SourceDescriptor {
  id: string
  name: string
  description: string
  requiresConfig: boolean
  enabled: boolean
  configured: boolean
}
