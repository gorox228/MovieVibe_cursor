import './loadEnv.js'

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'

import { ensureDirs } from './paths.js'
import { getConfig } from './config.js'
import { startStatsLoop, shutdown, getClient } from './torrent/engine.js'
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

const app = express()
app.disable('x-powered-by')
app.use(cors())
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, version: '0.1.0', torrents: getClient().torrents.length })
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
  if (status >= 500) console.error('[api]', err)
  res.status(status).json({ error: err.message || 'Внутренняя ошибка сервера' })
})

const port =
  process.env.PORT === undefined || process.env.PORT === '' ? 7777 : Number(process.env.PORT)
const host = process.env.HOST || '127.0.0.1'

const server = app.listen(port, host, () => {
  const bound = server.address()?.port || port
  startStatsLoop()
  console.log(`[movievibe] сервер запущен на http://${host}:${bound}`)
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
  console.log('[movievibe] завершение работы...')
  server.close()
  await shutdown()
  process.exit(0)
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('message', (msg) => {
  if (msg === 'shutdown') stop()
})
