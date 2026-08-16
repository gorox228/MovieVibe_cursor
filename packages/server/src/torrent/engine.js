import { EventEmitter } from 'node:events'
import path from 'node:path'
import WebTorrent from 'webtorrent'
import { getConfig } from '../config.js'
import * as store from '../store.js'

export const VIDEO_EXT = new Set([
  '.mp4', '.m4v', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mpg', '.mpeg', '.ts', '.m2ts', '.ogv'
])
export const SUBTITLE_EXT = new Set(['.srt', '.vtt', '.ass', '.ssa', '.sub'])

// Браузерный <video> напрямую играет только это. Остальное уходит в ремукс через ffmpeg.
export const DIRECT_PLAY_EXT = new Set(['.mp4', '.m4v', '.webm', '.ogv'])

export const events = new EventEmitter()

let client = null

export function getClient() {
  if (client) return client
  const cfg = getConfig()
  client = new WebTorrent({
    downloadLimit: cfg.downloadLimit || -1,
    uploadLimit: cfg.uploadLimit || -1,
    maxConns: cfg.maxConnections || 100
  })
  client.on('error', (err) => {
    events.emit('error', { message: err?.message || String(err) })
  })
  return client
}

export function applyLimits() {
  const cfg = getConfig()
  const c = getClient()
  c.throttleDownload(cfg.downloadLimit || -1)
  c.throttleUpload(cfg.uploadLimit || -1)
}

function ext(name) {
  return path.extname(name).toLowerCase()
}

export function isVideo(file) {
  return VIDEO_EXT.has(ext(file.name))
}

export function isSubtitle(file) {
  return SUBTITLE_EXT.has(ext(file.name))
}

// Основной фильм — обычно самый большой видеофайл; сэмплы и трейлеры отбрасываем.
export function pickMainFile(torrent) {
  const videos = torrent.files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => isVideo(file))
  if (!videos.length) return null

  // Отбрасываем сэмплы и трейлеры, но только если после этого что-то остаётся:
  // бывают раздачи, целиком состоящие из трейлеров.
  const feature = videos.filter(({ file }) => !/sample|trailer|отрывок/i.test(file.path))
  const candidates = feature.length ? feature : videos

  return candidates.sort((a, b) => b.file.length - a.file.length)[0]
}

export function serializeFile(file, index) {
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

export function serializeTorrent(torrent) {
  const main = pickMainFile(torrent)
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
    files: torrent.files.map(serializeFile)
  }
}

// client.get() в WebTorrent 3 асинхронный, а стриминг-роутам нужен синхронный поиск.
export function findTorrent(infoHash) {
  if (!infoHash) return null
  const needle = String(infoHash).toLowerCase()
  return getClient().torrents.find((t) => t.infoHash?.toLowerCase() === needle) || null
}

export async function addTorrent(torrentId, { meta } = {}) {
  const cfg = getConfig()
  const c = getClient()

  const existing = await c.get(torrentId).catch(() => null)
  if (existing) return existing

  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Не удалось получить метаданные раздачи: нет ответа от пиров'))
    }, 60_000)

    let torrent
    try {
      torrent = c.add(torrentId, { path: cfg.downloadDir, deselect: true })
    } catch (err) {
      clearTimeout(timer)
      return reject(err)
    }

    torrent.on('error', (err) => {
      clearTimeout(timer)
      if (!settled) {
        settled = true
        reject(err)
      }
    })

    torrent.on('metadata', () => {
      // Без явного deselect WebTorrent качает весь релиз, включая лишние дорожки.
      deselectAll(torrent)
    })

    torrent.on('ready', () => {
      clearTimeout(timer)
      deselectAll(torrent)
      store.torrents.save({
        infoHash: torrent.infoHash,
        magnetURI: torrent.magnetURI,
        name: torrent.name,
        addedAt: Date.now(),
        meta: meta || null
      })
      if (!settled) {
        settled = true
        resolve(torrent)
      }
    })

    torrent.on('done', () => events.emit('done', { infoHash: torrent.infoHash }))
  })
}

export function deselectAll(torrent) {
  if (!torrent.pieces?.length) return
  torrent.deselect(0, torrent.pieces.length - 1, 0)
  for (const file of torrent.files) file.deselect()
}

export function selectOnly(torrent, index) {
  deselectAll(torrent)
  const file = torrent.files[index]
  if (file) file.select()
  return file
}

export async function removeTorrent(infoHash, { deleteFiles = false } = {}) {
  const torrent = findTorrent(infoHash)
  store.torrents.remove(infoHash)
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

export async function shutdown() {
  clearInterval(ticker)
  ticker = null
  store.flush()
  if (client) await client.destroy().catch(() => {})
  client = null
}
