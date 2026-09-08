import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { CatalogItem } from '../lib/types'
import { titlePath } from '../lib/watch'
import { cx } from '../lib/format'

const PLACEHOLDER_BG = [
  '#1c242c',
  '#24201c',
  '#1c241c',
  '#241c20',
  '#1c1c24',
  '#22201c'
]

function posterStyle(id: number): CSSProperties {
  return {
    background: PLACEHOLDER_BG[id % PLACEHOLDER_BG.length]
  }
}

interface PosterCardProps {
  item: CatalogItem
  genreMap?: Record<number, string>
  to?: string
  progress?: number | null
}

export function PosterCard({ item, genreMap, to, progress }: PosterCardProps) {
  const genres = genreMap
    ? item.genreIds
        .map((id) => genreMap[id])
        .filter(Boolean)
        .slice(0, 3)
        .join(', ')
    : ''

  const ratio = progress != null && progress > 0 && progress < 1 ? progress : null

  return (
    <Link to={to || titlePath(item.type, item.id)} className="poster-card">
      <div className="poster-card__frame">
        {item.poster ? (
          <img src={item.poster} alt="" className="poster-card__img" loading="lazy" />
        ) : (
          <div className="poster-card__placeholder" style={posterStyle(item.id)}>
            <span className="poster-card__glyph">{item.title.slice(0, 1)}</span>
          </div>
        )}
        {ratio != null ? (
          <span className="poster-card__progress" aria-hidden>
            <span style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
        ) : null}
      </div>
      <div className="poster-card__meta">
        <h3 className="poster-card__title">{item.title}</h3>
        {genres ? <p className="poster-card__genres">{genres}</p> : null}
        <div className="poster-card__stats">
          {item.rating != null ? (
            <span className="poster-card__rating">
              <span className="star" aria-hidden>
                ★
              </span>
              {item.rating.toFixed(1)}
            </span>
          ) : null}
          {item.year != null ? (
            <span className={cx('poster-card__year', item.rating == null && 'is-solo')}>
              {item.year}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  )
}
