import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { PosterCard } from '../components/PosterCard'
import { ContinueRow } from '../components/ContinueRow'
import { Shell } from '../components/Shell'
import type { QuickFilter } from '../components/RightSidebar'
import { api, apiErrorMessage } from '../lib/api'
import { DEFAULT_FILTERS, flattenCatalogPages, loadCatalogPage, QUALITY_FILTER, useHistoryPosters } from '../lib/catalog'
import { findGenreByLabel, findGenresBySlugs, genreButtonLabel, parseGenreSlugs } from '../lib/genres'
import type { MediaType } from '../lib/types'

interface CatalogPageProps {
  mediaType?: MediaType | 'all'
  title?: string
  genre?: string
  kind?: 'popular' | 'top' | 'now'
}

export function CatalogPage({
  mediaType = 'movie',
  title = 'Фильмы',
  genre,
  kind
}: CatalogPageProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlQuery = searchParams.get('q') || ''
  const genreSlug = searchParams.get('g') || ''
  const genreExcludeSlug = searchParams.get('gx') || ''
  const genreMatchAny = searchParams.get('gor') === '1'
  const selectedGenres = findGenresBySlugs(genreSlug)
  const excludedGenres = findGenresBySlugs(genreExcludeSlug)
  const [query, setQuery] = useState(urlQuery)
  const [submitted, setSubmitted] = useState(urlQuery)
  const [quick, setQuick] = useState<QuickFilter>('all')
  const [filters, setFilters] = useState<Record<string, string>>({
    ...DEFAULT_FILTERS,
    genre: genreButtonLabel(selectedGenres, excludedGenres)
  })
  const [sort, setSort] = useState('popular')
  const sentinelRef = useRef<HTMLDivElement>(null)

  const writeGenreParams = (includeSlugs: string[], excludeSlugs: string[], matchAny: boolean) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('q')
      if (includeSlugs.length) next.set('g', includeSlugs.join(','))
      else next.delete('g')
      if (excludeSlugs.length) next.set('gx', excludeSlugs.join(','))
      else next.delete('gx')
      if (matchAny) next.set('gor', '1')
      else next.delete('gor')
      return next
    })
  }

  const setFilter = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
    if (key === 'genre') {
      const found = findGenreByLabel(value)
      writeGenreParams(found ? [found.slug] : [], parseGenreSlugs(genreExcludeSlug), false)
    }
    if (key === 'quality') {
      const preferred = QUALITY_FILTER[value] ?? ''
      void api.saveConfig({ preferredQuality: preferred }).catch(() => undefined)
    }
  }

  const onGenreToggle = (slug: string) => {
    const includes = parseGenreSlugs(genreSlug)
    const excludes = parseGenreSlugs(genreExcludeSlug)
    if (includes.includes(slug)) {
      writeGenreParams(
        includes.filter((item) => item !== slug),
        excludes,
        genreMatchAny
      )
      return
    }
    writeGenreParams(
      [...includes, slug],
      excludes.filter((item) => item !== slug),
      genreMatchAny
    )
  }

  const onGenreExclude = (slug: string) => {
    const includes = parseGenreSlugs(genreSlug)
    const excludes = parseGenreSlugs(genreExcludeSlug)
    if (excludes.includes(slug)) {
      writeGenreParams(
        includes,
        excludes.filter((item) => item !== slug),
        genreMatchAny
      )
      return
    }
    writeGenreParams(
      includes.filter((item) => item !== slug),
      [...excludes, slug],
      genreMatchAny
    )
  }

  const onGenreReset = () => writeGenreParams([], [], genreMatchAny)

  const onGenreMatchAnyChange = (value: boolean) => {
    writeGenreParams(parseGenreSlugs(genreSlug), parseGenreSlugs(genreExcludeSlug), value)
  }

  useEffect(() => {
    setQuery(urlQuery)
    setSubmitted(urlQuery)
  }, [urlQuery])

  useEffect(() => {
    const label = genreButtonLabel(selectedGenres, excludedGenres)
    setFilters((prev) => (prev.genre === label ? prev : { ...prev, genre: label }))
  }, [selectedGenres, excludedGenres])

  const catalogKey = {
    mediaType,
    search: submitted,
    sort,
    quick,
    filters,
    genre,
    genreSlug,
    genreExcludeSlug,
    genreMatchAny,
    kind
  }

  const catalogQuery = useInfiniteQuery({
    queryKey: ['catalog', catalogKey],
    queryFn: ({ pageParam }) => loadCatalogPage(catalogKey, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    retry: false
  })

  const genreType: MediaType = mediaType === 'tv' ? 'tv' : 'movie'
  const genresQuery = useQuery({
    queryKey: ['genres', genreType],
    queryFn: () => api.genres(genreType)
  })

  const genreMap = useMemo(() => {
    const map: Record<number, string> = {}
    for (const g of genresQuery.data?.genres ?? []) map[g.id] = g.name
    return map
  }, [genresQuery.data])

  const items = useMemo(
    () => flattenCatalogPages(catalogQuery.data?.pages),
    [catalogQuery.data]
  )
  const healedItems = useHistoryPosters(quick === 'watched' ? items : [])
  const gridItems = quick === 'watched' ? healedItems : items
  const foundCount = catalogQuery.data?.pages?.[0]?.totalResults

  useEffect(() => {
    const node = sentinelRef.current
    if (!node || !catalogQuery.hasNextPage) return
    const root = node.closest('.app-shell__main')
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        if (catalogQuery.isFetchingNextPage) return
        void catalogQuery.fetchNextPage()
      },
      { root: root instanceof Element ? root : null, rootMargin: '640px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [catalogQuery.hasNextPage, catalogQuery.isFetchingNextPage, catalogQuery.fetchNextPage, items.length])

  const submitSearch = () => {
    const next = query.trim()
    setSubmitted(next)
    if (next) setSearchParams({ q: next })
    else setSearchParams({})
  }

  const errorMessage = apiErrorMessage(catalogQuery.error, 'Не удалось загрузить каталог')

  const showInitial = catalogQuery.isFetching && !catalogQuery.isFetchingNextPage && !catalogQuery.data
  const showHome = quick === 'all' && !submitted
  const hasGenreFilter = selectedGenres.length > 0 || excludedGenres.length > 0
  const heading = hasGenreFilter ? genreButtonLabel(selectedGenres, excludedGenres) : title

  return (
    <Shell
      chrome={{
        query,
        setQuery,
        submitSearch,
        density: 'dense',
        quick,
        setQuick,
        filters,
        setFilter,
        sort,
        setSort,
        selectedGenres,
        excludedGenres,
        genreMatchAny,
        foundCount,
        onGenreToggle,
        onGenreExclude,
        onGenreReset,
        onGenreMatchAnyChange
      }}
    >
      <div className="catalog">
        <div className="catalog__toolbar">
          <div>
            <h1 className="catalog__heading">{heading}</h1>
            <p className="catalog__sub">
              {hasGenreFilter ? 'Жанр' : QUICK_LABEL[quick]}
              {submitted ? ` · «${submitted}»` : ''}
              {gridItems.length ? ` · ${gridItems.length}` : ''}
            </p>
          </div>
        </div>

        {showInitial ? (
          <div className="poster-grid">
            {Array.from({ length: 18 }).map((_, i) => (
              <div key={i} className="poster-skeleton skeleton" />
            ))}
          </div>
        ) : catalogQuery.isError ? (
          <div className="catalog__empty">
            <p>{errorMessage}</p>
            <Link to="/settings" className="login-btn">
              Открыть настройки
            </Link>
          </div>
        ) : gridItems.length === 0 ? (
          <div className="catalog__empty">
            <p>
              {quick === 'subs'
                ? 'Подписок нет. Откройте сериал и нажмите «Подписаться».'
                : quick === 'favorites'
                  ? 'В избранном пусто. Откройте фильм и нажмите «В избранное».'
                  : quick === 'watched'
                    ? 'История просмотра пуста.'
                    : 'Ничего не найдено'}
            </p>
            {submitted ? (
              <button
                type="button"
                className="login-btn"
                onClick={() => {
                  setQuery('')
                  setSubmitted('')
                  setSearchParams({})
                }}
              >
                Сбросить поиск
              </button>
            ) : hasGenreFilter ? (
              <Link to="." className="login-btn">
                Все жанры
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            {showHome && !hasGenreFilter ? <ContinueRow /> : null}
            <div className="poster-grid">
              {gridItems.map((item) => (
                <PosterCard
                  key={`${item.type}-${item.id}`}
                  item={item}
                  genreMap={Object.keys(genreMap).length ? genreMap : undefined}
                />
              ))}
            </div>
            <div ref={sentinelRef} className="catalog__more">
              {catalogQuery.isFetchingNextPage
                ? 'Загружаем ещё…'
                : catalogQuery.hasNextPage
                  ? null
                  : 'Это всё'}
            </div>
          </>
        )}
      </div>
    </Shell>
  )
}

const QUICK_LABEL: Record<QuickFilter, string> = {
  all: 'Вся коллекция',
  favorites: 'Избранное',
  subs: 'Подписки',
  watched: 'Смотрел',
  recommended: 'Рекомендации'
}
