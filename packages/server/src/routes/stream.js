import path from 'node:path'
import { spawn } from 'node:child_process'
import { Router } from 'express'
import { findTorrent, selectOnly } from '../torrent/engine.js'
import { ffmpegBin } from '../ffmpeg.js'
import { toVtt } from '../subtitles.js'
import { fetchOnlineSubtitleVtt, searchOnlineSubtitles } from '../subtitles-online.js'

const MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.avi': 'video/x-msvideo',
  '.mov': 'video/quicktime',
  '.ts': 'video/mp2t',
  '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg'
}

export const router = Router()

function resolveFile(req, res) {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) {
    res.status(404).json({ error: 'Раздача не найдена' })
    return null
  }
  const index = Number(req.params.fileIndex)
  const file = torrent.files[index]
  if (!file) {
    res.status(404).json({ error: 'Файл не найден в раздаче' })
    return null
  }
  return { torrent, file, index }
}

// Прямая отдача файла с поддержкой Range — этим питается и <video>, и ffmpeg.
router.get('/stream/:infoHash/:fileIndex', (req, res) => {
  const resolved = resolveFile(req, res)
  if (!resolved) return
  const { torrent, file, index } = resolved

  const startHint = (() => {
    const range = req.headers.range
    if (!range) return 0
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    if (!match || match[1] === '') return 0
    return Number(match[1]) || 0
  })()
  selectOnly(torrent, index, { byteOffset: startHint })

  const total = file.length
  const range = req.headers.range
  let start = 0
  let end = total - 1
  let status = 200

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    if (!match) {
      res.status(416).set('Content-Range', `bytes */${total}`).end()
      return
    }
    const [, rawStart, rawEnd] = match
    if (rawStart === '' && rawEnd === '') {
      res.status(416).set('Content-Range', `bytes */${total}`).end()
      return
    }
    if (rawStart === '') {
      // суффиксный диапазон: последние N байт
      start = Math.max(0, total - Number(rawEnd))
    } else {
      start = Number(rawStart)
      if (rawEnd !== '') end = Math.min(Number(rawEnd), total - 1)
    }
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.status(416).set('Content-Range', `bytes */${total}`).end()
      return
    }
    status = 206
  }

  res.status(status).set({
    'Content-Type': MIME[path.extname(file.name).toLowerCase()] || 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {})
  })

  if (req.method === 'HEAD') return res.end()

  const stream = file.createReadStream({ start, end })
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
})

// Ремукс на лету для контейнеров, которые браузер не понимает (mkv, avi).
// ffmpeg читает исходник по HTTP с нашего же Range-эндпоинта, поэтому -ss работает
// и перемотка сводится к перезапуску процесса с нужной секунды.
router.get('/transcode/:infoHash/:fileIndex', (req, res) => {
  const resolved = resolveFile(req, res)
  if (!resolved) return
  const { torrent, index } = resolved

  selectOnly(torrent, index)

  const seek = Math.max(0, Number(req.query.t) || 0)
  const port = req.socket.localPort
  const source = `http://127.0.0.1:${port}/api/stream/${req.params.infoHash}/${index}`
  const transcodeVideo = req.query.video === 'h264'

  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    ...(seek ? ['-ss', String(seek)] : []),
    '-i', source,
    '-map', '0:v:0',
    '-map', '0:a:0?',
    ...(transcodeVideo
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-g', '48']
      : ['-c:v', 'copy']),
    '-c:a', 'aac',
    '-ac', '2',
    '-b:a', '192k',
    '-f', 'mp4',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    'pipe:1'
  ]

  const ffmpeg = spawn(ffmpegBin(), args, {
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let stderr = ''
  ffmpeg.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })

  ffmpeg.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Не удалось запустить ffmpeg. Убедитесь, что он установлен и доступен в PATH.',
        details: err.message
      })
    } else {
      res.destroy()
    }
  })

  // Видеокодек мог не подойти под mp4 — пробуем ещё раз с перекодированием картинки.
  ffmpeg.on('close', (code) => {
    if (code !== 0 && !res.headersSent) {
      res.status(500).json({ error: 'ffmpeg завершился с ошибкой', details: stderr.slice(-2000) })
    } else {
      res.end()
    }
  })

  res.status(200).set({
    'Content-Type': 'video/mp4',
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'none'
  })

  res.on('close', () => ffmpeg.kill('SIGKILL'))
  ffmpeg.stdout.pipe(res)
})

router.get('/subtitles/search', async (req, res) => {
  try {
    const items = await searchOnlineSubtitles({
      imdbId: req.query.imdbId,
      type: req.query.type,
      season: req.query.season != null && req.query.season !== '' ? Number(req.query.season) : null,
      episode: req.query.episode != null && req.query.episode !== '' ? Number(req.query.episode) : null
    })
    res.json({ items })
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || 'Не удалось найти субтитры' })
  }
})

router.get('/subtitles/online.vtt', async (req, res) => {
  try {
    const url = String(req.query.url || '')
    const vtt = await fetchOnlineSubtitleVtt(url)
    res.set({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }).send(vtt)
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || 'Не удалось скачать субтитры' })
  }
})

router.get('/subtitles/:infoHash/:fileIndex.vtt', async (req, res) => {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) return res.status(404).json({ error: 'Раздача не найдена' })
  const index = Number(req.params.fileIndex)
  const file = torrent.files[index]
  if (!file) return res.status(404).json({ error: 'Файл не найден' })

  try {
    file.select()
    const buffer = await file.arrayBuffer()
    const vtt = toVtt(Buffer.from(buffer), path.extname(file.name).toLowerCase())
    res.set({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' }).send(vtt)
  } catch (err) {
    res.status(500).json({ error: 'Не удалось прочитать субтитры', details: err.message })
  }
})
