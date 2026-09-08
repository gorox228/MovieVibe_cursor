import { Router } from 'express'
import { events, listTorrents } from '../torrent/engine.js'

export const router = Router()

// SSE вместо WebSocket: поток односторонний, а переподключение браузер делает сам.
router.get('/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  })
  res.write('retry: 2000\n\n')

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  send('stats', { torrents: listTorrents() })

  const onStats = (payload) => send('stats', payload)
  const onDone = (payload) => send('done', payload)
  const onError = (payload) => send('engine-error', payload)
  const onAlert = (payload) => send('alert', payload)

  events.on('stats', onStats)
  events.on('done', onDone)
  events.on('error', onError)
  events.on('alert', onAlert)

  // Прокси и антивирусы рвут «молчащие» соединения — шлём keep-alive комментарий.
  const ping = setInterval(() => res.write(': ping\n\n'), 15_000)

  req.on('close', () => {
    clearInterval(ping)
    events.off('stats', onStats)
    events.off('done', onDone)
    events.off('error', onError)
    events.off('alert', onAlert)
  })
})
