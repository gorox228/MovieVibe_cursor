import { getConfig } from './config.js'
import { subscriptions } from './store.js'
import { pushNotice } from './notices.js'
import { log } from './log.js'
import { tmdbFetch } from './tmdb-net.js'

const TMDB = 'https://api.themoviedb.org/3'

function episodeKey(season, episode) {
  if (season == null || episode == null) return null
  return `s${season}e${episode}`
}

export async function checkNewEpisodes() {
  const key = String(getConfig().tmdbApiKey || '').trim()
  if (!key) return
  const items = subscriptions.list().filter((item) => item.type === 'tv')
  for (const item of items) {
    try {
      const url = new URL(`${TMDB}/tv/${item.id}`)
      url.searchParams.set('api_key', key)
      url.searchParams.set('language', getConfig().language || 'ru-RU')
      const response = await tmdbFetch(url, { headers: { accept: 'application/json' } })
      if (!response.ok) continue
      const data = await response.json()
      const last = data.last_episode_to_air
      const marker = episodeKey(last?.season_number, last?.episode_number)
      if (!marker || marker === item.lastNotified) continue
      pushNotice({
        kind: 'info',
        message: `Новая серия: ${item.title} — ${marker.toUpperCase()}`,
        href: `/title/tv/${item.id}`
      })
      subscriptions.add({ ...item, lastNotified: marker })
    } catch (err) {
      log.warn('проверка сериала не удалась', { id: item.id, error: err.message })
    }
  }
}

let timer = null
export function startSeriesWatch() {
  if (timer) return
  checkNewEpisodes().catch(() => undefined)
  timer = setInterval(() => {
    checkNewEpisodes().catch(() => undefined)
  }, 6 * 60 * 60 * 1000)
  timer.unref?.()
}
