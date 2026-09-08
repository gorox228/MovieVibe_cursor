import type { MediaType } from './types'

export interface CatalogGenre {
  slug: string
  label: string
  mediaType: MediaType | 'all'
  genre?: string
  keywords?: string
  language?: string
  runtimeLte?: number
}

function genre(
  slug: string,
  label: string,
  mediaType: MediaType | 'all',
  extra: Omit<CatalogGenre, 'slug' | 'label' | 'mediaType'> = {}
): CatalogGenre {
  return { slug, label, mediaType, ...extra }
}

/** Четыре колонки как на скриншоте: группы по три с промежутком. 3D пропущен — у TMDB нет чистого фильтра. */
export const GENRE_COLUMNS: CatalogGenre[][][] = [
  [
    [
      genre('comedy', 'Комедия', 'all', { genre: '35' }),
      genre('family', 'Семейный', 'all', { genre: '10751' }),
      genre('romance', 'Мелодрама', 'movie', { genre: '10749' })
    ],
    [
      genre('drama', 'Драма', 'all', { genre: '18' }),
      genre('thriller', 'Триллер', 'movie', { genre: '53' }),
      genre('horror', 'Ужасы', 'movie', { genre: '27' })
    ]
  ],
  [
    [
      genre('action', 'Боевик', 'movie', { genre: '28' }),
      genre('western', 'Вестерн', 'all', { genre: '37' }),
      genre('war', 'Военный', 'movie', { genre: '10752' })
    ],
    [
      genre('crime', 'Криминал', 'all', { genre: '80' }),
      genre('mystery', 'Детектив', 'all', { genre: '9648' }),
      genre('noir', 'Фильм-нуар', 'movie', { keywords: '9807' })
    ],
    [
      genre('history', 'История', 'movie', { genre: '36' }),
      genre('biography', 'Биография', 'movie', { keywords: '5565' }),
      genre('sport', 'Спорт', 'movie', { keywords: '6075' })
    ]
  ],
  [
    [
      genre('adventure', 'Приключения', 'movie', { genre: '12' }),
      genre('scifi', 'Фантастика', 'movie', { genre: '878' }),
      genre('fantasy', 'Фэнтези', 'movie', { genre: '14' })
    ],
    [
      genre('animation', 'Мультфильм', 'all', { genre: '16' }),
      genre('anime', 'Аниме', 'all', { genre: '16', language: 'ja' }),
      genre('kids', 'Детский', 'tv', { genre: '10762' })
    ],
    [
      genre('music', 'Музыка', 'movie', { genre: '10402' }),
      genre('musical', 'Мюзикл', 'movie', { keywords: '4344' })
    ]
  ],
  [
    [
      genre('documentary', 'Документальный', 'all', { genre: '99' }),
      genre('short', 'Короткометражка', 'movie', { runtimeLte: 40 }),
      genre('reality', 'Реальное ТВ', 'tv', { genre: '10764' })
    ],
    [
      genre('talk', 'Ток-шоу', 'tv', { genre: '10767' }),
      genre('concert', 'Концерт', 'movie', { genre: '10402,99' }),
      genre('news', 'Новости', 'tv', { genre: '10763' })
    ],
    [
      genre('gameshow', 'Игра', 'tv', { keywords: '4325' }),
      genre('tv-movie', 'ТВ и видео', 'movie', { genre: '10770' })
    ]
  ]
]

export const CATALOG_GENRES: CatalogGenre[] = GENRE_COLUMNS.flatMap((column) => column.flat())

export const GENRE_FILTER_OPTIONS = ['Все жанры', ...CATALOG_GENRES.map((item) => item.label)]

export function parseGenreSlugs(raw: string | null | undefined): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const slugs: string[] = []
  for (const part of raw.split(',')) {
    const slug = part.trim()
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    slugs.push(slug)
  }
  return slugs
}

export function findGenreBySlug(slug: string | null | undefined): CatalogGenre | undefined {
  if (!slug) return undefined
  return CATALOG_GENRES.find((item) => item.slug === slug)
}

export function findGenresBySlugs(raw: string | null | undefined): CatalogGenre[] {
  return parseGenreSlugs(raw)
    .map((slug) => findGenreBySlug(slug))
    .filter((item): item is CatalogGenre => Boolean(item))
}

export function findGenreByLabel(label: string | null | undefined): CatalogGenre | undefined {
  if (!label || label === 'Все жанры') return undefined
  return CATALOG_GENRES.find((item) => item.label === label)
}

export function genreButtonLabel(genres: CatalogGenre[], excluded: CatalogGenre[] = []): string {
  if (genres.length === 1) return genres[0].label
  if (genres.length > 1) return `${genres[0].label} +${genres.length - 1}`
  if (excluded.length === 1) return `−${excluded[0].label}`
  if (excluded.length > 1) return `−${excluded[0].label} +${excluded.length - 1}`
  return 'Все жанры'
}
