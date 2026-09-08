import { dataDir, defaultDownloadDir } from './paths.js'
import { getConfig } from './config.js'
import { events, getClient } from './torrent/engine.js'
import { probeFfmpeg } from './ffmpeg.js'
import { diskUsage } from './disk.js'
import { log } from './log.js'

let ffmpegCache = { ok: false, version: null, checkedAt: 0 }
let lastDiskAlert = 0

export async function refreshFfmpeg() {
  ffmpegCache = { ...(await probeFfmpeg()), checkedAt: Date.now() }
  return ffmpegCache
}

export function publicHealth() {
  return {
    ok: true,
    version: '0.1.0',
    torrents: getClient().torrents.length,
    ffmpeg: Boolean(ffmpegCache.ok)
  }
}

export function fullStatus() {
  const cfg = getConfig()
  const download = diskUsage(cfg.downloadDir || defaultDownloadDir)
  const data = diskUsage(dataDir)
  const minFree = (Number(cfg.minFreeDiskGb) || 0) * 1024 * 1024 * 1024
  const torrents = getClient().torrents.length
  const maxTorrents = Number(cfg.maxActiveTorrents) || 0
  return {
    ok: true,
    version: '0.1.0',
    ffmpeg: ffmpegCache,
    torrents: {
      active: torrents,
      max: maxTorrents
    },
    disk: {
      data,
      downloads: download,
      minFreeBytes: minFree,
      low: download.free != null && minFree > 0 && download.free < minFree
    }
  }
}

export function checkDiskAlert() {
  const snapshot = fullStatus()
  if (!snapshot.disk.low) return
  const now = Date.now()
  if (now - lastDiskAlert < 5 * 60 * 1000) return
  lastDiskAlert = now
  const freeGb = snapshot.disk.downloads.free / 1024 / 1024 / 1024
  const message = `Мало места в папке загрузок: ${freeGb.toFixed(1)} ГБ свободно`
  log.warn(message, { disk: snapshot.disk.downloads })
  events.emit('alert', { level: 'error', message })
}

let monitor = null
export function startStatusMonitor() {
  if (monitor) return
  checkDiskAlert()
  monitor = setInterval(checkDiskAlert, 60_000)
  monitor.unref?.()
}
