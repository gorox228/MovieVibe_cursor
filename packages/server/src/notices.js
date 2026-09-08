import { events } from './torrent/engine.js'
import { notices } from './store.js'

export function pushNotice({ kind = 'info', message, href = null } = {}) {
  if (!message) return null
  return notices.add({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: kind === 'error' ? 'error' : 'info',
    message: String(message),
    href: href || null,
    at: Date.now(),
    read: false
  })
}

let attached = false
export function attachNoticeBridge() {
  if (attached) return
  attached = true
  // Слушатель 'error' нужен всегда: иначе EventEmitter падает, если SSE ещё не открыт.
  events.on('error', (payload) => {
    pushNotice({ kind: 'error', message: payload?.message || 'Ошибка торрент-движка' })
  })
  events.on('done', (payload) => {
    pushNotice({
      kind: 'info',
      message: payload?.name ? `Раздача скачана: ${payload.name}` : 'Раздача скачана полностью'
    })
  })
  events.on('alert', (payload) => {
    pushNotice({
      kind: payload?.level === 'error' ? 'error' : 'info',
      message: payload?.message || 'Предупреждение сервера'
    })
  })
}
