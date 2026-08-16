import { parseRelease } from './parse.js'
import { getConfig } from '../config.js'

// Jackett — прокси к трекерам, который пользователь поднимает и настраивает сам.
// Приложение не содержит встроенных индексеров: какие подключать, решает пользователь.
export const jackettSource = {
  id: 'jackett',
  name: 'Jackett',
  description: 'Ваш локальный Jackett: любые настроенные вами индексеры',
  requiresConfig: true,

  isConfigured() {
    const { jackett } = getConfig().sources
    return Boolean(jackett?.enabled && jackett.url && jackett.apiKey)
  },

  async search({ query, type, signal }) {
    const { jackett } = getConfig().sources
    if (!this.isConfigured()) return []

    const base = jackett.url.replace(/\/+$/, '')
    const indexers = jackett.indexers?.trim() || 'all'
    const url = new URL(`${base}/api/v2.0/indexers/${indexers}/results`)
    url.searchParams.set('apikey', jackett.apiKey)
    url.searchParams.set('Query', query)
    // 2000 — фильмы, 5000 — сериалы по классификации Torznab
    url.searchParams.append('Category[]', type === 'tv' ? '5000' : '2000')

    const response = await fetch(url, { signal, headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`Jackett ответил ${response.status}`)
    const data = await response.json()

    return (data.Results || [])
      .map((item) => {
        const torrentId = item.MagnetUri || item.Link
        if (!torrentId) return null
        return {
          id: `jackett:${item.Guid || torrentId}`,
          source: 'jackett',
          sourceName: item.Tracker || 'Jackett',
          title: item.Title || '',
          torrentId,
          size: item.Size || null,
          seeders: item.Seeders ?? null,
          leechers: item.Peers != null && item.Seeders != null ? item.Peers - item.Seeders : null,
          downloads: item.Grabs || 0,
          year: null,
          publishedAt: item.PublishDate || null,
          ...parseRelease(item.Title || '')
        }
      })
      .filter(Boolean)
  }
}
