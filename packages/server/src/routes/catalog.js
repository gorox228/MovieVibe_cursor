import { Router } from 'express'
import { getConfig } from '../config.js'

const TMDB = 'https://api.themoviedb.org/3'
const IMAGE = 'https://image.tmdb.org/t/p'

// TMDB отдаёт довольно статичные данные, а лимиты у него жёсткие — держим короткий кеш.
const cache = new Map()
const TTL = 10 * 60 * 1000

export const router = Router()

class TmdbError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

async function tmdb(pathname, params = {}) {
  const cfg = getConfig()
  if (!cfg.tmdbApiKey) {
    throw new TmdbError('Не задан ключ TMDB. Укажите его в настройках приложения.', 428)
  }

  const url = new URL(TMDB + pathname)
  url.searchParams.set('api_key', cfg.tmdbApiKey)
  url.searchParams.set('language', cfg.language)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value)
  }

  const key = url.toString()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.data

  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new TmdbError(
      body.status_message || `TMDB ответил ${response.status}`,
      response.status === 401 ? 401 : 502
    )
  }
  const data = await response.json()
  cache.set(key, { at: Date.now(), data })
  return data
}

const img = (file, size) => (file ? `${IMAGE}/${size}${file}` : null)

function mapItem(item) {
  const type = item.media_type === 'tv' || item.first_air_date ? 'tv' : 'movie'
  const date = item.release_date || item.first_air_date || ''
  return {
    id: item.id,
    type,
    title: item.title || item.name || '',
    originalTitle: item.original_title || item.original_name || '',
    overview: item.overview || '',
    poster: img(item.poster_path, 'w500'),
    backdrop: img(item.backdrop_path, 'w1280'),
    rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : null,
    votes: item.vote_count || 0,
    year: date ? Number(date.slice(0, 4)) : null,
    genreIds: item.genre_ids || []
  }
}

function mapList(data) {
  return {
    page: data.page,
    totalPages: Math.min(data.total_pages || 1, 500),
    totalResults: data.total_results || 0,
    items: (data.results || [])
      .filter((item) => item.media_type !== 'person')
      .map(mapItem)
  }
}

router.get('/catalog/trending', async (req, res, next) => {
  try {
    const window = req.query.window === 'day' ? 'day' : 'week'
    res.json(mapList(await tmdb(`/trending/all/${window}`, { page: req.query.page || 1 })))
  } catch (err) {
    next(err)
  }
})

router.get('/catalog/list/:kind', async (req, res, next) => {
  const allowed = {
    popular: (type) => `/${type}/popular`,
    top: (type) => `/${type}/${type === 'movie' ? 'top_rated' : 'top_rated'}`,
    now: (type) => `/${type}/${type === 'movie' ? 'now_playing' : 'on_the_air'}`,
    upcoming: () => '/movie/upcoming'
  }
  const build = allowed[req.params.kind]
  if (!build) return res.status(400).json({ error: 'Неизвестная подборка' })
  const type = req.query.type === 'tv' ? 'tv' : 'movie'
  try {
    const data = await tmdb(build(type), { page: req.query.page || 1, region: getConfig().region })
    const mapped = mapList(data)
    // В /movie/popular нет media_type, проставляем его сами.
    mapped.items = mapped.items.map((item) => ({ ...item, type }))
    res.json(mapped)
  } catch (err) {
    next(err)
  }
})

router.get('/catalog/search', async (req, res, next) => {
  const query = (req.query.q || '').toString().trim()
  if (!query) return res.json({ page: 1, totalPages: 0, totalResults: 0, items: [] })
  try {
    res.json(mapList(await tmdb('/search/multi', { query, page: req.query.page || 1, include_adult: false })))
  } catch (err) {
    next(err)
  }
})

router.get('/catalog/discover', async (req, res, next) => {
  const type = req.query.type === 'tv' ? 'tv' : 'movie'
  try {
    const data = await tmdb(`/discover/${type}`, {
      page: req.query.page || 1,
      with_genres: req.query.genre,
      sort_by: req.query.sort || 'popularity.desc',
      'vote_count.gte': req.query.sort?.startsWith('vote_average') ? 300 : undefined,
      [type === 'movie' ? 'primary_release_year' : 'first_air_date_year']: req.query.year
    })
    const mapped = mapList(data)
    mapped.items = mapped.items.map((item) => ({ ...item, type }))
    res.json(mapped)
  } catch (err) {
    next(err)
  }
})

router.get('/catalog/genres', async (req, res, next) => {
  const type = req.query.type === 'tv' ? 'tv' : 'movie'
  try {
    const data = await tmdb(`/genre/${type}/list`)
    res.json({ genres: data.genres || [] })
  } catch (err) {
    next(err)
  }
})

router.get('/catalog/:type(movie|tv)/:id', async (req, res, next) => {
  const { type, id } = req.params
  try {
    const data = await tmdb(`/${type}/${id}`, {
      append_to_response: 'credits,videos,external_ids,recommendations,release_dates'
    })
    const base = mapItem({ ...data, media_type: type })
    res.json({
      ...base,
      imdbId: data.external_ids?.imdb_id || data.imdb_id || null,
      tagline: data.tagline || '',
      runtime: data.runtime || data.episode_run_time?.[0] || null,
      status: data.status || '',
      genres: data.genres || [],
      countries: (data.production_countries || []).map((c) => c.name),
      seasons: (data.seasons || []).map((s) => ({
        id: s.id,
        number: s.season_number,
        name: s.name,
        episodes: s.episode_count,
        poster: img(s.poster_path, 'w342')
      })),
      cast: (data.credits?.cast || []).slice(0, 20).map((p) => ({
        id: p.id,
        name: p.name,
        character: p.character,
        photo: img(p.profile_path, 'w185')
      })),
      crew: (data.credits?.crew || [])
        .filter((p) => ['Director', 'Writer', 'Screenplay'].includes(p.job))
        .map((p) => ({ id: p.id, name: p.name, job: p.job })),
      trailers: (data.videos?.results || [])
        .filter((v) => v.site === 'YouTube' && ['Trailer', 'Teaser'].includes(v.type))
        .slice(0, 5)
        .map((v) => ({ key: v.key, name: v.name, type: v.type })),
      recommendations: (data.recommendations?.results || []).slice(0, 12).map(mapItem)
    })
  } catch (err) {
    next(err)
  }
})

export { TmdbError }
