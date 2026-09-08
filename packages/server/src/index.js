import './loadEnv.js'

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'

import { ensureDirs } from './paths.js'
import { getConfig } from './config.js'
import { startStatsLoop, shutdown, restoreSavedTorrents } from './torrent/engine.js'
import { rateLimit } from './rate-limit.js'
import { refreshFfmpeg, publicHealth, fullStatus, startStatusMonitor } from './status.js'
import { startBackupLoop, backupNow } from './backup.js'
import { printBindInfo } from './net.js'
import { log } from './log.js'
import { attachNoticeBridge } from './notices.js'
import { startSeriesWatch } from './series-watch.js'
import { router as catalogRouter } from './routes/catalog.js'
import { router as sourcesRouter } from './routes/sources.js'
import { router as torrentsRouter } from './routes/torrents.js'
import { router as streamRouter } from './routes/stream.js'
import { router as eventsRouter } from './routes/events.js'
import { router as userRouter } from './routes/user.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const webDist = process.env.MOVIEVIBE_WEB_DIST || path.resolve(here, '../../web/dist')

ensureDirs()
getConfig()
attachNoticeBridge()

const app = express()
app.disable('x-powered-by')
if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1)
}

app.use(cors())
app.use(express.json({ limit: '8mb' }))
app.use('/api', rateLimit({ windowMs: 60_000, max: Number(process.env.API_RATE_LIMIT) || 180 }))

app.get('/api/health', (_req, res) => {
  res.json(publicHealth())
})

app.get('/api/status', (_req, res) => res.json(fullStatus()))
app.post('/api/backup', (_req, res) => {
  try {
    res.json({ ok: true, backup: backupNow() })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

app.use('/api', catalogRouter)
app.use('/api', sourcesRouter)
app.use('/api', torrentsRouter)
app.use('/api', streamRouter)
app.use('/api', eventsRouter)
app.use('/api', userRouter)

// В проде тем же сервером отдаём собранный фронтенд.
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist))
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')))
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500
  if (status >= 500) log.error('api error', { error: err.message, status })
  res.status(status).json({ error: err.message || 'Внутренняя ошибка сервера' })
})

const port =
  process.env.PORT === undefined || process.env.PORT === '' ? 7777 : Number(process.env.PORT)
const host = process.env.HOST || '127.0.0.1'

const server = app.listen(port, host, async () => {
  const bound = server.address()?.port || port
  startStatsLoop()
  startStatusMonitor()
  startBackupLoop()
  startSeriesWatch()
  restoreSavedTorrents()
  printBindInfo(host, bound)
  const ffmpeg = await refreshFfmpeg()
  if (!ffmpeg.ok) {
    log.warn('ffmpeg не найден: remux/транскод недоступны. В десктоп-сборке он должен быть в комплекте; иначе установите ffmpeg или задайте FFMPEG_PATH.')
  } else {
    log.info('ffmpeg ok', { version: ffmpeg.version })
  }
  // Electron ждёт эту строку, чтобы понять, что бэкенд готов.
  console.log(`MOVIEVIBE_READY ${bound}`)
})

// Стриминг — долгоживущие соединения, дефолтные таймауты их обрывают.
server.requestTimeout = 0
server.headersTimeout = 0
server.timeout = 0

let closing = false
async function stop() {
  if (closing) return
  closing = true
  log.info('завершение работы')
  server.close()
  await shutdown()
  process.exit(0)
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('message', (msg) => {
  if (msg === 'shutdown') stop()
})
