import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PosterCard } from './PosterCard'
import { api } from '../lib/api'
import { asContinueItem, useHistoryPosters } from '../lib/catalog'
import { useTorrents } from '../lib/torrents-context'
import { continuePath, isContinueWatching, latestHistoryByTitle } from '../lib/watch'

export function ContinueRow() {
  const history = useQuery({ queryKey: ['history'], queryFn: api.history })
  const { byHash } = useTorrents()
  const activeHashes = useMemo(
    () => new Set(Object.keys(byHash).map((hash) => hash.toLowerCase())),
    [byHash]
  )
  const entries = useMemo(
    () =>
      latestHistoryByTitle((history.data?.items ?? []).filter(isContinueWatching), {
        activeHashes
      }).slice(0, 16),
    [history.data?.items, activeHashes]
  )
  const catalogItems = useMemo(
    () => entries.map((entry) => asContinueItem(entry)).filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [entries]
  )
  const healed = useHistoryPosters(catalogItems)
  const posterByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of healed) {
      if (item.poster) map.set(`${item.type}-${item.id}`, item.poster)
    }
    return map
  }, [healed])

  if (!entries.length) return null

  return (
    <section className="continue-row">
      <div className="continue-row__head">
        <h2 className="release-section__title">Продолжить просмотр</h2>
      </div>
      <div className="continue-row__scroller">
        {entries.map((entry) => {
          const item = asContinueItem(entry)
          if (!item) return null
          const poster = item.poster || posterByKey.get(`${item.type}-${item.id}`) || null
          const href = continuePath(entry)
          const progress = entry.duration > 0 ? entry.position / entry.duration : 0
          return (
            <PosterCard
              key={entry.key}
              item={{ ...item, poster }}
              to={href || undefined}
              progress={progress}
            />
          )
        })}
      </div>
    </section>
  )
}
