import { Router } from 'express'
import { getConfig } from '../config.js'
import { tmdbFetch } from '../tmdb-net.js'

const TMDB = 'https://api.themoviedb.org/3'
const IMAGE = 'https://image.tmdb.org/t/p'

// TMDB отдаёт довольно статичные данные, а лимиты у него жёсткие — держим короткий кеш.
const cache = new Map()
const TTL = 10 * 60 * 1000

export function clearTmdbCache() {
  cache.clear()
}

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

  let response
  try {
    response = await tmdbFetch(url, { headers: { accept: 'application/json' } })
  } catch (err) {
    if (err instanceof TmdbError) throw err
    const cause = err.cause || {}
    throw new TmdbError(
      err.message?.includes('localhost')
        ? err.message
        : `Не удалось связаться с TMDB (${cause.code || err.message}).`,
      502
    )
  }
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

function partMediaType(item) {
  if (item?.media_type === 'tv' || item?.media_type === 'movie') return item.media_type
  if (item?.first_air_date && !item?.release_date) return 'tv'
  return 'movie'
}

function partTime(item) {
  const raw = item?.release_date || item?.first_air_date || ''
  if (!raw) return null
  const time = Date.parse(raw)
  return Number.isFinite(time) ? time : null
}

function mapFranchiseItem(item) {
  return mapItem({ ...item, media_type: partMediaType(item) })
}

function splitCollectionParts(parts, current) {
  const currentId = Number(current.id)
  const currentType = current.type
  const currentTime = partTime(current)
  const others = []

  for (const part of parts || []) {
    if (!part?.id) continue
    const type = partMediaType(part)
    if (Number(part.id) === currentId && type === currentType) continue
    others.push({ part: { ...part, media_type: type }, time: partTime(part) })
  }

  others.sort((a, b) => {
    if (a.time == null && b.time == null) return 0
    if (a.time == null) return 1
    if (b.time == null) return -1
    return a.time - b.time
  })

  const prequels = []
  const sequels = []
  const unclassified = []

  for (const row of others) {
    const mapped = mapFranchiseItem(row.part)
    if (!mapped.title) continue
    if (currentTime == null || row.time == null) {
      unclassified.push(mapped)
      continue
    }
    if (row.time < currentTime) prequels.push(mapped)
    else if (row.time > currentTime) sequels.push(mapped)
  }

  return {
    prequels,
    sequels,
    universe: prequels.length || sequels.length ? [] : unclassified
  }
}

function normalizeFranchiseName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[''`´]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(the|a|an|collection|franchise|series)\b/g, ' ')
    .replace(/(^|\s)(серия|коллекция)(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function collectionMatchesTitle(collectionName, titles) {
  const collection = normalizeFranchiseName(collectionName)
  if (collection.length < 3) return false
  for (const title of titles) {
    const normalized = normalizeFranchiseName(title)
    if (normalized.length < 3) continue
    if (collection === normalized) return true
    if (collection.startsWith(`${normalized} `) || normalized.startsWith(`${collection} `)) return true
  }
  return false
}

async function franchiseForTitle(type, data) {
  const empty = { prequels: [], sequels: [], universe: [] }
  try {
    let collectionId = data.belongs_to_collection?.id || null
    if (!collectionId && type === 'tv') {
      const queries = [...new Set([data.name, data.original_name, data.title].filter(Boolean))]
      for (const query of queries) {
        if (String(query).trim().length < 3) continue
        const found = await tmdb('/search/collection', { query })
        const match = (found.results || []).find((entry) => collectionMatchesTitle(entry.name, queries))
        if (match?.id) {
          collectionId = match.id
          break
        }
      }
    }
    if (!collectionId) return empty
    const collection = await tmdb(`/collection/${collectionId}`)
    return splitCollectionParts(collection.parts || [], {
      id: data.id,
      type,
      release_date: data.release_date,
      first_air_date: data.first_air_date
    })
  } catch {
    return empty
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
  const sort = (req.query.sort || 'popularity.desc').toString()
  const yearField = type === 'movie' ? 'primary_release_year' : 'first_air_date_year'
  const dateGte = type === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte'
  const dateLte = type === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte'
  try {
    const data = await tmdb(`/discover/${type}`, {
      page: req.query.page || 1,
      with_genres: req.query.genre,
      with_keywords: req.query.keywords,
      without_genres: req.query.withoutGenre,
      without_keywords: req.query.withoutKeywords,
      with_original_language: req.query.language,
      'with_runtime.lte': req.query.runtimeLte,
      'with_runtime.gte': req.query.runtimeGte,
      sort_by: sort,
      include_adult: false,
      'vote_count.gte': sort.startsWith('vote_average') || req.query.rating ? 100 : undefined,
      'vote_average.gte': req.query.rating,
      with_origin_country: req.query.country,
      [yearField]: req.query.year,
      [dateGte]: req.query.from,
      [dateLte]: req.query.to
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

router.get('/catalog/tv/:id/season/:season', async (req, res, next) => {
  const season = Number(req.params.season)
  if (!Number.isFinite(season) || season < 0) {
    return res.status(400).json({ error: 'Неверный номер сезона' })
  }
  try {
    const data = await tmdb(`/tv/${req.params.id}/season/${season}`)
    res.json({
      season: data.season_number,
      name: data.name || `Сезон ${season}`,
      episodes: (data.episodes || []).map((episode) => ({
        number: episode.episode_number,
        name: episode.name || `Серия ${episode.episode_number}`,
        overview: episode.overview || '',
        still: img(episode.still_path, 'w300'),
        airDate: episode.air_date || null
      }))
    })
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
    const franchise = await franchiseForTitle(type, data)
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
      lastEpisode: data.last_episode_to_air
        ? {
            season: data.last_episode_to_air.season_number,
            episode: data.last_episode_to_air.episode_number,
            name: data.last_episode_to_air.name || ''
          }
        : null,
      nextEpisode: data.next_episode_to_air
        ? {
            season: data.next_episode_to_air.season_number,
            episode: data.next_episode_to_air.episode_number,
            name: data.next_episode_to_air.name || '',
            airDate: data.next_episode_to_air.air_date || null
          }
        : null,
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
      recommendations: (data.recommendations?.results || [])
        .slice(0, 12)
        .map((item) => mapItem({ ...item, media_type: item.media_type || type })),
      prequels: franchise.prequels,
      sequels: franchise.sequels,
      universe: franchise.universe
    })
  } catch (err) {
    next(err)
  }
})
