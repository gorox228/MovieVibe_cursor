import type { CSSProperties } from 'react'
import type { CatalogItem } from '../lib/types'
import { genreNames } from '../data/mock-catalog'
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
  onSelect?: (item: CatalogItem) => void
}

export function PosterCard({ item, genreMap, onSelect }: PosterCardProps) {
  const genres = genreMap
    ? item.genreIds
        .map((id) => genreMap[id])
        .filter(Boolean)
        .slice(0, 3)
        .join(', ')
    : genreNames(item.genreIds)

  return (
    <button
      type="button"
      className="poster-card"
      onClick={() => onSelect?.(item)}
    >
      <div className="poster-card__frame">
        {item.poster ? (
          <img
            src={item.poster}
            alt=""
            className="poster-card__img"
            loading="lazy"
          />
        ) : (
          <div className="poster-card__placeholder" style={posterStyle(item.id)}>
            <span className="poster-card__glyph">{item.title.slice(0, 1)}</span>
          </div>
        )}
        <div className="poster-card__dots" aria-hidden>
          <span className="dot dot--cyan" />
          <span className="dot dot--amber" />
          <span className="dot dot--rose" />
        </div>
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
    </button>
  )
}
