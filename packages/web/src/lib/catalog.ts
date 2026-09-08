import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { api } from './api'
import { findGenreByLabel, findGenresBySlugs, type CatalogGenre } from './genres'
import type { CatalogItem, CatalogPage, HistoryEntry, LibraryItem, MediaType } from './types'
import type { CatalogChromeState } from '../components/Shell'
import type { QuickFilter } from '../components/RightSidebar'

export const QUALITY_FILTER: Record<string, string> = {
  Любое: '',
  HD: '720p',
  'Full HD': '1080p',
  '4K': '2160p'
}

export const DEFAULT_FILTERS: Record<string, string> = {
  genre: 'Все жанры',
  country: 'Все страны',
  year: 'Любой год',
  rating: 'Любой',
  quality: 'Любое'
}

export const MINIMAL_CHROME: CatalogChromeState = {
  query: '',
  setQuery: () => undefined,
  submitSearch: () => undefined,
  density: 'dense',
  quick: 'all',
  setQuick: () => undefined,
  filters: { ...DEFAULT_FILTERS },
  setFilter: () => undefined,
  sort: 'popular',
  setSort: () => undefined
}

const COUNTRY_LABEL: Record<string, string> = {
  США: 'US',
  Россия: 'RU',
  Великобритания: 'GB',
  Франция: 'FR'
}

interface CatalogQuery {
  mediaType: MediaType | 'all'
  search: string
  sort: string
  quick: QuickFilter
  filters: Record<string, string>
  genre?: string
  genreSlug?: string
  genreExcludeSlug?: string
  genreMatchAny?: boolean
  kind?: 'popular' | 'top' | 'now'
}

function tmdbSort(sort: string, type: MediaType): string {
  if (sort === 'rating') return 'vote_average.desc'
  if (sort === 'year') return type === 'tv' ? 'first_air_date.desc' : 'primary_release_date.desc'
  if (sort === 'title') return type === 'tv' ? 'name.asc' : 'title.asc'
  return 'popularity.desc'
}

function yearRange(label: string): { year?: string; from?: string; to?: string } {
  if (!label || label === 'Любой год') return {}
  if (label === 'до 2020') return { to: '2019-12-31' }
  if (label.includes('–') || label.includes('-')) return { from: '2020-01-01', to: '2021-12-31' }
  if (/^\d{4}$/.test(label)) return { year: label }
  return {}
}

function ratingMin(label: string): number | undefined {
  if (!label?.startsWith('от')) return undefined
  const value = Number(label.replace(/[^\d.]/g, ''))
  return value || undefined
}

function resolveGenres(query: CatalogQuery): CatalogGenre[] {
  const fromUrl = findGenresBySlugs(query.genreSlug)
  if (fromUrl.length) return fromUrl
  const fromLabel = findGenreByLabel(query.filters.genre)
  return fromLabel ? [fromLabel] : []
}

function resolveExcludedGenres(query: CatalogQuery): CatalogGenre[] {
  return findGenresBySlugs(query.genreExcludeSlug)
}

function joinFilters(values: string[], matchAny: boolean): string | undefined {
  if (!values.length) return undefined
  return [...new Set(values)].join(matchAny ? '|' : ',')
}

function flattenIds(genres: CatalogGenre[], key: 'genre' | 'keywords'): string[] {
  return genres.flatMap((item) => (item[key] ? item[key]!.split(',').map((id) => id.trim()).filter(Boolean) : []))
}

function combineGenreFilters(genres: CatalogGenre[], matchAny: boolean) {
  const languages = [...new Set(genres.map((item) => item.language).filter(Boolean))] as string[]
  const runtimes = genres
    .map((item) => item.runtimeLte)
    .filter((value): value is number => typeof value === 'number')
  return {
    genre: joinFilters(
      genres.flatMap((item) => (item.genre ? [item.genre] : [])),
      matchAny
    ),
    keywords: joinFilters(
      genres.flatMap((item) => (item.keywords ? [item.keywords] : [])),
      matchAny
    ),
    language: languages.length === 1 ? languages[0] : undefined,
    runtimeLte: runtimes.length === genres.length && runtimes.length ? Math.min(...runtimes) : undefined
  }
}

function combineExcludeFilters(genres: CatalogGenre[]) {
  const runtimes = genres
    .map((item) => item.runtimeLte)
    .filter((value): value is number => typeof value === 'number')
  return {
    withoutGenre: joinFilters(flattenIds(genres, 'genre'), false),
    withoutKeywords: joinFilters(flattenIds(genres, 'keywords'), false),
    runtimeGte: runtimes.length ? Math.min(...runtimes) + 1 : undefined
  }
}

function mediaTypesFor(genres: CatalogGenre[], fallback: MediaType | 'all'): MediaType[] {
  if (!genres.length) return fallback === 'all' ? ['movie', 'tv'] : [fallback]
  const types = new Set<MediaType>()
  for (const item of genres) {
    if (item.mediaType === 'all') {
      types.add('movie')
      types.add('tv')
    } else {
      types.add(item.mediaType)
    }
  }
  return [...types]
}

function presetGenre(preset?: string): string | undefined {
  return preset || undefined
}

function asCatalogFromLibrary(item: LibraryItem): CatalogItem {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    originalTitle: item.title,
    overview: '',
    poster: item.poster,
    backdrop: null,
    rating: item.rating,
    votes: 0,
    year: item.year,
    genreIds: []
  }
}

export function asContinueItem(item: HistoryEntry): CatalogItem | null {
  if (!item.tmdbId || !item.type) return null
  return {
    id: item.tmdbId,
    type: item.type,
    title: item.title || 'Без названия',
    originalTitle: item.title || '',
    overview: '',
    poster: item.poster ?? null,
    backdrop: null,
        rating: null,
    votes: 0,
    year: null,
    genreIds: []
  }
}

// Записи истории могут остаться без постера (старые версии, импорт по magnet).
// Добираем постер из TMDB-details — queryKey совпадает со страницей тайтла, так что это почти всегда кеш.
export function useHistoryPosters(items: CatalogItem[]): CatalogItem[] {
  const missing = useMemo(() => items.filter((item) => !item.poster), [items])
  const queries = useQueries({
    queries: missing.map((item) => ({
      queryKey: ['details', item.type, item.id],
      queryFn: () => api.details(item.type, item.id),
      staleTime: 5 * 60 * 1000
    }))
  })
  return useMemo(() => {
    if (!missing.length) return items
    const posters = new Map<string, string>()
    missing.forEach((item, index) => {
      const poster = queries[index]?.data?.poster
      if (poster) posters.set(`${item.type}-${item.id}`, poster)
    })
    if (!posters.size) return items
    return items.map((item) => {
      const poster = item.poster ?? posters.get(`${item.type}-${item.id}`)
      return poster ? { ...item, poster } : item
    })
  }, [items, missing, queries])
}

function uniqueCatalogItems(pages: CatalogPage[] | undefined): CatalogItem[] {
  const seen = new Set<string>()
  const items: CatalogItem[] = []
  for (const page of pages ?? []) {
    for (const item of page.items) {
      const key = `${item.type}-${item.id}`
      if (seen.has(key)) continue
      seen.add(key)
      items.push(item)
    }
  }
  return items
}

function mergePages(pages: CatalogPage[]): CatalogPage {
  return {
    page: Math.max(0, ...pages.map((page) => page.page)),
    totalPages: Math.max(0, ...pages.map((page) => page.totalPages)),
    totalResults: pages.reduce((sum, page) => sum + page.totalResults, 0),
    items: uniqueCatalogItems(pages)
  }
}

async function discoverForTypes(
  types: MediaType[],
  page: number,
  opts: {
    genre?: string
    keywords?: string
    withoutGenre?: string
    withoutKeywords?: string
    language?: string
    runtimeLte?: number
    runtimeGte?: number
    sort: string
    year?: string
    from?: string
    to?: string
    rating?: number
    country?: string
  }
): Promise<CatalogPage> {
  const pages = await Promise.all(
    types.map((type) =>
      api.discover({
        type,
        page,
        genre: opts.genre,
        keywords: opts.keywords,
        withoutGenre: opts.withoutGenre,
        withoutKeywords: opts.withoutKeywords,
        language: opts.language,
        runtimeLte: opts.runtimeLte,
        runtimeGte: opts.runtimeGte,
        sort: tmdbSort(opts.sort, type),
        year: opts.year,
        from: opts.from,
        to: opts.to,
        rating: opts.rating,
        country: opts.country
      })
    )
  )
  return types.length === 1 ? pages[0] : mergePages(pages)
}

export async function loadCatalogPage(query: CatalogQuery, page: number): Promise<CatalogPage> {
  if (query.quick === 'favorites') {
    const { items } = await api.library()
    const mapped = items.map(asCatalogFromLibrary)
    return { page: 1, totalPages: 1, totalResults: mapped.length, items: mapped }
  }

    if (query.quick === 'watched') {
    const { items } = await api.history()
    const seen = new Set<string>()
    const mapped: CatalogItem[] = []
    for (const entry of items) {
      const item = asContinueItem(entry)
      if (!item) continue
      const key = `${item.type}-${item.id}`
      if (seen.has(key)) continue
      seen.add(key)
      mapped.push(item)
    }
    return { page: 1, totalPages: 1, totalResults: mapped.length, items: mapped }
  }

  if (query.quick === 'subs') {
    const { items } = await api.subscriptions()
    const mapped = items.map(asCatalogFromLibrary)
    return { page: 1, totalPages: 1, totalResults: mapped.length, items: mapped }
  }

  if (query.search) return api.search(query.search, page)

  if (query.quick === 'recommended') return api.trending(page, 'week')

  const selected = resolveGenres(query)
  const excluded = resolveExcludedGenres(query)
  const combined = combineGenreFilters(selected, Boolean(query.genreMatchAny))
  const excludedFilters = combineExcludeFilters(excluded)
  const types = mediaTypesFor(selected, query.mediaType)
  const genre = combined.genre ?? presetGenre(query.genre)
  const years = yearRange(query.filters.year)
  const rating = ratingMin(query.filters.rating)
  const country = COUNTRY_LABEL[query.filters.country]
  const needsDiscover = Boolean(
    selected.length ||
      excluded.length ||
      genre ||
      years.year ||
      years.from ||
      years.to ||
      rating ||
      country ||
      query.sort === 'year' ||
      query.sort === 'title'
  )

  if (needsDiscover) {
    return discoverForTypes(types, page, {
      genre,
      keywords: combined.keywords,
      withoutGenre: excludedFilters.withoutGenre,
      withoutKeywords: excludedFilters.withoutKeywords,
      language: combined.language,
      runtimeLte: combined.runtimeLte,
      runtimeGte: excludedFilters.runtimeGte,
      sort: query.sort,
      year: years.year,
      from: years.from,
      to: years.to,
      rating,
      country
    })
  }

  if (query.mediaType === 'all') return api.trending(page, 'week')
  if (query.sort === 'rating' || query.kind === 'top') return api.list('top', types[0], page)
  if (query.kind === 'now') return api.list('now', types[0], page)
  return api.list('popular', types[0], page)
}

export function flattenCatalogPages(pages: CatalogPage[] | undefined): CatalogItem[] {
  return uniqueCatalogItems(pages)
}
