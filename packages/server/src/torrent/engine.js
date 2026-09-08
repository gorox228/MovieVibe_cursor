import { EventEmitter } from 'node:events'
import path from 'node:path'
import WebTorrent from 'webtorrent'
import { getConfig } from '../config.js'
import * as store from '../store.js'
import { diskUsage } from '../disk.js'
import { log } from '../log.js'
import { EXTRA_TRACKERS } from './trackers.js'
import { selectForPlayback, bufferSnapshot } from './stream-strategy.js'
import { isJunkName, parseEpisode } from '@movievibe/shared'

const VIDEO_EXT = new Set([
  '.mp4', '.m4v', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mpg', '.mpeg', '.ts', '.m2ts', '.ogv'
])
const SUBTITLE_EXT = new Set(['.srt', '.vtt', '.ass', '.ssa', '.sub'])

// Браузерный <video> напрямую играет только это. Остальное уходит в ремукс через ffmpeg.
const DIRECT_PLAY_EXT = new Set(['.mp4', '.m4v', '.webm', '.ogv'])

export const events = new EventEmitter()
events.setMaxListeners(40)

const playbackCursor = new Map()

let client = null

export function getClient() {
  if (client) return client
  const cfg = getConfig()
  client = new WebTorrent({
    downloadLimit: cfg.downloadLimit || -1,
    uploadLimit: cfg.uploadLimit || -1,
    maxConns: cfg.maxConnections || 200,
    utp: true,
    dht: true,
    lsd: true,
    utPex: true
  })
  client.on('error', (err) => {
    log.error('webtorrent', { error: err?.message || String(err) })
    events.emit('error', { message: err?.message || String(err) })
  })
  return client
}

export function applyLimits() {
  const cfg = getConfig()
  const c = getClient()
  c.throttleDownload(cfg.downloadLimit || -1)
  c.throttleUpload(cfg.uploadLimit || -1)
  // downloadDir читается в addTorrent(); уже идущие раздачи остаются в своей папке
}

function ext(name) {
  return path.extname(name).toLowerCase()
}

function isVideo(file) {
  return VIDEO_EXT.has(ext(file.name))
}

function isSubtitle(file) {
  return SUBTITLE_EXT.has(ext(file.name))
}

// Основной фильм — обычно самый большой видеофайл; сэмплы и трейлеры отбрасываем.
// Для сериала берём выбранную серию, иначе S01E01, а не самый тяжёлый файл.
export function pickMainFile(torrent, prefer = {}) {
  const videos = torrent.files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => isVideo(file))
  if (!videos.length) return null

  const feature = videos.filter(({ file }) => !isJunkName(file.path || file.name))
  const candidates = feature.length ? feature : videos
  const torrentHint = parseEpisode(torrent.name || '')
  const wantSeason = prefer.season != null ? Number(prefer.season) : null
  const wantEpisode = prefer.episode != null ? Number(prefer.episode) : null

  const episodes = candidates
    .map((item) => {
      const parsed = parseEpisode(`${item.file.path || ''} ${item.file.name || ''}`)
      return {
        ...item,
        season: parsed.season ?? torrentHint.season,
        episode: parsed.episode ?? torrentHint.episode
      }
    })
    .filter((item) => item.season != null && item.episode != null)

  if (episodes.length) {
    if (Number.isFinite(wantSeason) && Number.isFinite(wantEpisode)) {
      const exact = episodes.find((item) => item.season === wantSeason && item.episode === wantEpisode)
      if (exact) return exact
    }
    if (Number.isFinite(wantSeason)) {
      const inSeason = episodes.filter((item) => item.season === wantSeason)
      if (inSeason.length) {
        inSeason.sort((a, b) => a.episode - b.episode || b.file.length - a.file.length)
        return inSeason[0]
      }
    }
    episodes.sort(
      (a, b) => a.season - b.season || a.episode - b.episode || b.file.length - a.file.length
    )
    return episodes[0]
  }

  return candidates.sort((a, b) => b.file.length - a.file.length)[0]
}

function serializeFile(file, index) {
  return {
    index,
    name: file.name,
    path: file.path,
    length: file.length,
    downloaded: file.downloaded,
    progress: file.length ? file.downloaded / file.length : 0,
    isVideo: isVideo(file),
    isSubtitle: isSubtitle(file),
    directPlay: DIRECT_PLAY_EXT.has(ext(file.name))
  }
}

function torrentMeta(infoHash) {
  const needle = String(infoHash || '').toLowerCase()
  if (!needle) return null
  return store.torrents.list().find((entry) => String(entry.infoHash).toLowerCase() === needle)?.meta || null
}

export function serializeTorrent(torrent) {
  const meta = torrentMeta(torrent.infoHash)
  const main = pickMainFile(torrent, meta || {})
  const cursor = playbackCursor.get(String(torrent.infoHash).toLowerCase())
  const fileIndex = cursor?.fileIndex ?? main?.index ?? null
  const file = fileIndex != null ? torrent.files[fileIndex] : main?.file
  const stream = file ? bufferSnapshot(torrent, file, cursor?.byteOffset || 0) : null
  return {
    infoHash: torrent.infoHash,
    name: torrent.name,
    magnetURI: torrent.magnetURI,
    length: torrent.length,
    downloaded: torrent.downloaded,
    uploaded: torrent.uploaded,
    progress: torrent.progress,
    downloadSpeed: torrent.downloadSpeed,
    uploadSpeed: torrent.uploadSpeed,
    numPeers: torrent.numPeers,
    timeRemaining: Number.isFinite(torrent.timeRemaining) ? torrent.timeRemaining : null,
    ready: torrent.ready,
    paused: torrent.paused,
    done: torrent.done,
    path: torrent.path,
    mainFileIndex: main ? main.index : null,
    files: torrent.files.map(serializeFile),
    bufferAhead: stream?.bufferAhead ?? 0,
    bufferReady: Boolean(stream?.bufferReady),
    streamFileIndex: stream?.fileIndex ?? null,
    meta
  }
}

// client.get() в WebTorrent 3 асинхронный, а стриминг-роутам нужен синхронный поиск.
export function findTorrent(infoHash) {
  if (!infoHash) return null
  const needle = String(infoHash).toLowerCase()
  return getClient().torrents.find((t) => t.infoHash?.toLowerCase() === needle) || null
}

function assertCapacity() {
  const cfg = getConfig()
  const max = Number(cfg.maxActiveTorrents) || 0
  if (max > 0 && getClient().torrents.length >= max) {
    const error = new Error(
      `Достигнут лимит активных раздач (${max}). Удалите или поставьте на паузу лишние в разделе «Загрузки».`
    )
    error.status = 429
    error.code = 'torrent_limit'
    throw error
  }

  const minFree = (Number(cfg.minFreeDiskGb) || 0) * 1024 * 1024 * 1024
  if (minFree <= 0) return
  const download = diskUsage(cfg.downloadDir)
  if (download.free != null && download.free < minFree) {
    const error = new Error(
      `Мало места на диске: свободно ${(download.free / 1024 / 1024 / 1024).toFixed(1)} ГБ, нужно минимум ${cfg.minFreeDiskGb} ГБ`
    )
    error.status = 507
    error.code = 'disk'
    throw error
  }
}

function isTorrentBuffer(value) {
  return Buffer.isBuffer(value) || value instanceof Uint8Array
}

export async function addTorrent(torrentId, { meta, skipLimits = false } = {}) {
  const cfg = getConfig()
  const c = getClient()
  const payload = isTorrentBuffer(torrentId) ? Buffer.from(torrentId) : String(torrentId).trim()

  if (!isTorrentBuffer(payload)) {
    const existing = await c.get(payload).catch(() => null)
    if (existing) return existing
  }

  if (!skipLimits) assertCapacity()

  return new Promise((resolve, reject) => {
    let settled = false
    const fail = (err) => {
      if (settled) return
      settled = true
      reject(err)
    }
    const timer = setTimeout(() => {
      const error = new Error(
        'Не удалось получить метаданные раздачи за минуту: нет ответа от пиров. Проверьте файрвол/антивирус или выберите другую раздачу.'
      )
      error.status = 504
      error.code = 'no_metadata'
      fail(error)
    }, 60_000)

    let torrent
    try {
      torrent = c.add(payload, {
        path: cfg.downloadDir,
        deselect: true,
        strategy: 'sequential',
        announce: EXTRA_TRACKERS,
        storeCacheSlots: 40
      })
    } catch (err) {
      clearTimeout(timer)
      return fail(err)
    }

    torrent.on('error', (err) => {
      clearTimeout(timer)
      fail(err)
    })

    torrent.on('metadata', () => {
      // Без явного deselect WebTorrent качает весь релиз, включая лишние дорожки.
      deselectAll(torrent)
    })

    torrent.on('ready', () => {
      clearTimeout(timer)
      deselectAll(torrent)
      const main = pickMainFile(torrent, meta || {})
      if (main) selectOnly(torrent, main.index)
      store.torrents.save({
        infoHash: torrent.infoHash,
        magnetURI: torrent.magnetURI,
        name: torrent.name,
        addedAt: Date.now(),
        meta: meta || null
      })
      if (torrent.length > 30 * 1e9) {
        events.emit('alert', {
          level: 'info',
          message: `Раздача «${torrent.name}» весит ${(torrent.length / 1e9).toFixed(0)} ГБ — проверьте свободное место`
        })
      }
      log.info('torrent ready', { name: torrent.name, infoHash: torrent.infoHash })
      if (!settled) {
        settled = true
        resolve(torrent)
      }
    })

    torrent.on('done', () => {
      log.info('torrent done', { name: torrent.name, infoHash: torrent.infoHash })
      events.emit('done', { infoHash: torrent.infoHash, name: torrent.name })
    })
  })
}

function deselectAll(torrent) {
  if (!torrent.pieces?.length) return
  torrent.deselect(0, torrent.pieces.length - 1, 0)
  for (const file of torrent.files) file.deselect()
}

export function selectOnly(torrent, index, { byteOffset = 0 } = {}) {
  const file = torrent.files[index]
  if (!file) return null
  const key = String(torrent.infoHash).toLowerCase()
  playbackCursor.set(key, { fileIndex: index, byteOffset })
  selectForPlayback(torrent, file, { byteOffset })
  return file
}

export function setPlaybackCursor(infoHash, { fileIndex, position = 0, duration = 0 }) {
  const torrent = findTorrent(infoHash)
  if (!torrent) return null
  const file = torrent.files[fileIndex]
  if (!file) return null
  const byteOffset =
    duration > 0 && file.length ? Math.floor((position / duration) * file.length) : 0
  selectOnly(torrent, fileIndex, { byteOffset })
  return serializeTorrent(torrent)
}

export async function removeTorrent(infoHash, { deleteFiles = false } = {}) {
  const torrent = findTorrent(infoHash)
  store.torrents.remove(infoHash)
  playbackCursor.delete(String(infoHash).toLowerCase())
  if (!torrent) return false
  await torrent.destroy({ destroyStore: deleteFiles })
  return true
}

export function listTorrents() {
  return getClient().torrents.map(serializeTorrent)
}

// Один общий тик вместо подписки на 'download' у каждой раздачи — так дешевле по CPU.
let ticker = null
export function startStatsLoop(intervalMs = 1000) {
  if (ticker) return
  ticker = setInterval(() => {
    const torrents = listTorrents()
    if (torrents.length) events.emit('stats', { torrents })
  }, intervalMs)
  ticker.unref?.()
}

export async function restoreSavedTorrents() {
  const saved = store.torrents.list()
  for (const entry of saved) {
    const id = entry.magnetURI
    if (!id) continue
    addTorrent(id, { meta: entry.meta, skipLimits: true }).catch((err) => {
      console.warn('[movievibe] не восстановили раздачу', entry.name, err?.message || err)
    })
  }
}

export async function shutdown() {
  clearInterval(ticker)
  ticker = null
  store.flush()
  if (client) await client.destroy().catch(() => {})
  client = null
}
