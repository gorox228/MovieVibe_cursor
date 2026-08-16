import { useDeferredValue, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PosterCard } from '../components/PosterCard'
import { Shell } from '../components/Shell'
import type { QuickFilter } from '../components/RightSidebar'
import { MOCK_GENRES, MOCK_MOVIES } from '../data/mock-catalog'
import { api } from '../lib/api'
import type { CatalogItem, MediaType } from '../lib/types'
import { cx } from '../lib/format'

interface CatalogPageProps {
  mediaType?: MediaType | 'all'
  title?: string
}

function filterMock(
  items: CatalogItem[],
  opts: {
    mediaType: MediaType | 'all'
    query: string
    sort: string
    genreLabel: string
    yearLabel: string
    ratingLabel: string
  }
) {
  let list = [...items]

  if (opts.mediaType !== 'all') {
    list = list.filter((item) => item.type === opts.mediaType)
  }

  const q = opts.query.trim().toLowerCase()
  if (q) {
    list = list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) || item.originalTitle.toLowerCase().includes(q)
    )
  }

  if (opts.genreLabel && !opts.genreLabel.startsWith('Все')) {
    const needle = opts.genreLabel.toLowerCase()
    list = list.filter((item) =>
      MOCK_GENRES.some(
        (g) => item.genreIds.includes(g.id) && g.name.toLowerCase().includes(needle.slice(0, 4))
      )
    )
  }

  if (opts.yearLabel && opts.yearLabel !== 'Любой год') {
    if (opts.yearLabel === 'до 2020') list = list.filter((item) => (item.year ?? 0) < 2020)
    else if (opts.yearLabel.includes('–')) {
      list = list.filter((item) => item.year === 2020 || item.year === 2021)
    } else {
      const y = Number(opts.yearLabel)
      if (y) list = list.filter((item) => item.year === y)
    }
  }

  if (opts.ratingLabel.startsWith('от')) {
    const min = Number(opts.ratingLabel.replace(/[^\d.]/g, ''))
    list = list.filter((item) => (item.rating ?? 0) >= min)
  }

  switch (opts.sort) {
    case 'rating':
      list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      break
    case 'year':
      list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
      break
    case 'title':
      list.sort((a, b) => a.title.localeCompare(b.title, 'ru'))
      break
    default:
      list.sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))
  }

  return list
}

export function CatalogPage({ mediaType = 'movie', title = 'Фильмы' }: CatalogPageProps) {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const deferredQuery = useDeferredValue(submitted)
  const [quick, setQuick] = useState<QuickFilter>('all')
  const [filters, setFilters] = useState<Record<string, string>>({
    genre: 'Все жанры',
    country: 'Все страны',
    year: 'Любой год',
    rating: 'Любой',
    quality: 'Любое'
  })
  const [sort, setSort] = useState('popular')
  const [selected, setSelected] = useState<CatalogItem | null>(null)

  const apiQuery = useQuery({
    queryKey: ['catalog', mediaType, deferredQuery, sort],
    queryFn: async () => {
      if (deferredQuery) return api.search(deferredQuery)
      if (mediaType === 'all') return api.trending(1, 'week')
      if (sort === 'rating') return api.list('top', mediaType === 'tv' ? 'tv' : 'movie')
      return api.list('popular', mediaType === 'tv' ? 'tv' : 'movie')
    },
    retry: false
  })

  const genreMap = useMemo(() => {
    const map: Record<number, string> = {}
    for (const g of MOCK_GENRES) map[g.id] = g.name
    return map
  }, [])

  const apiReady = apiQuery.isSuccess && !!apiQuery.data

  const items = useMemo(() => {
    const base = apiReady
      ? mediaType === 'movie' || mediaType === 'tv'
        ? apiQuery.data.items.filter((item) => item.type === mediaType)
        : apiQuery.data.items
      : MOCK_MOVIES

    return filterMock(base, {
      mediaType: apiReady ? 'all' : mediaType === 'all' ? 'all' : mediaType,
      query: apiReady ? '' : deferredQuery,
      sort,
      genreLabel: filters.genre,
      yearLabel: filters.year,
      ratingLabel: filters.rating
    })
  }, [apiReady, apiQuery.data, mediaType, deferredQuery, sort, filters])

  const showMockBadge = !apiReady && (apiQuery.isError || !apiQuery.isFetching)

  return (
    <Shell
      chrome={{
        query,
        setQuery,
        submitSearch: () => setSubmitted(query.trim()),
        density: 'dense',
        quick,
        setQuick,
        filters,
        setFilter: (key, value) => setFilters((prev) => ({ ...prev, [key]: value })),
        sort,
        setSort
      }}
    >
      <div className="catalog">
        <div className="catalog__toolbar">
          <div>
            <h1 className="catalog__heading">{title}</h1>
            <p className="catalog__sub">
              {quick === 'all' ? 'Вся коллекция' : QUICK_LABEL[quick]}
              {deferredQuery ? ` · «${deferredQuery}»` : ''}
            </p>
          </div>
          {showMockBadge ? (
            <span className="catalog__badge" title="Показаны демонстрационные карточки">
              демо
            </span>
          ) : null}
        </div>

        {apiQuery.isFetching && !apiQuery.data ? (
          <div className="poster-grid">
            {Array.from({ length: 18 }).map((_, i) => (
              <div key={i} className="poster-skeleton skeleton" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="catalog__empty">
            <p>Ничего не найдено</p>
            <button type="button" className="login-btn" onClick={() => { setQuery(''); setSubmitted('') }}>
              Сбросить поиск
            </button>
          </div>
        ) : (
          <div className={cx('poster-grid')}>
            {items.map((item) => (
              <PosterCard
                key={`${item.type}-${item.id}`}
                item={item}
                genreMap={genreMap}
                onSelect={setSelected}
              />
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <div className="detail-drawer" role="dialog" aria-modal="true" aria-label={selected.title}>
          <button type="button" className="detail-drawer__scrim" onClick={() => setSelected(null)} />
          <div className="detail-drawer__panel">
            <button
              type="button"
              className="icon-btn detail-drawer__close"
              onClick={() => setSelected(null)}
              aria-label="Закрыть"
            >
              ✕
            </button>
            <h2>{selected.title}</h2>
            <p className="detail-drawer__meta">
              {[selected.year, selected.rating != null ? `★ ${selected.rating.toFixed(1)}` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="detail-drawer__note">
              Карточка каталога. Источники воспроизведения сюда не подключены — только визуальный
              каталог MovieVibe.
            </p>
          </div>
        </div>
      ) : null}
    </Shell>
  )
}

const QUICK_LABEL: Record<QuickFilter, string> = {
  all: 'Все фильмы',
  favorites: 'Избранное',
  subs: 'Подписки',
  watched: 'Смотрел',
  recommended: 'Рекомендации'
}

export function PlaceholderPage({ title, note }: { title: string; note: string }) {
  return (
    <Shell
      chrome={{
        query: '',
        setQuery: () => undefined,
        submitSearch: () => undefined,
        density: 'dense',
        quick: 'all',
        setQuick: () => undefined,
        filters: {
          genre: 'Все жанры',
          country: 'Все страны',
          year: 'Любой год',
          rating: 'Любой',
          quality: 'Любое'
        },
        setFilter: () => undefined,
        sort: 'popular',
        setSort: () => undefined
      }}
    >
      <div className="catalog catalog--placeholder">
        <h1 className="catalog__heading">{title}</h1>
        <p className="catalog__sub">{note}</p>
      </div>
    </Shell>
  )
}
