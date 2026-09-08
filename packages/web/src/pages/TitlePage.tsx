import { useEffect, useState, type CSSProperties } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Shell } from '../components/Shell'
import { PosterCard } from '../components/PosterCard'
import { ReleaseSection } from '../components/ReleaseSection'
import { api, apiErrorMessage } from '../lib/api'
import { DEFAULT_FILTERS } from '../lib/catalog'
import { formatRuntime } from '../lib/format'
import type { CatalogItem, MediaType } from '../lib/types'
import { useWatchTitle } from '../lib/watch'

function FranchiseRow({ title, items }: { title: string; items?: CatalogItem[] }) {
  if (!items?.length) return null
  return (
    <section className="title-section">
      <h2 className="release-section__title">{title}</h2>
      <div className="continue-row__scroller">
        {items.map((entry) => (
          <PosterCard key={`${entry.type}-${entry.id}`} item={entry} />
        ))}
      </div>
    </section>
  )
}

export function TitlePage() {
  const { type, id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')

  const mediaType: MediaType | null = type === 'movie' || type === 'tv' ? type : null
  const tmdbId = Number(id)

  const details = useQuery({
    queryKey: ['details', mediaType, tmdbId],
    queryFn: () => api.details(mediaType!, tmdbId),
    enabled: Boolean(mediaType && tmdbId)
  })

  const library = useQuery({ queryKey: ['library'], queryFn: api.library })
  const subs = useQuery({ queryKey: ['subscriptions'], queryFn: api.subscriptions })
  const item = details.data
  const watch = useWatchTitle(item ?? null)
  const saved = Boolean(
    item && library.data?.items.some((entry) => entry.id === item.id && entry.type === item.type)
  )
  const subscribed = Boolean(
    item && subs.data?.items.some((entry) => entry.id === item.id && entry.type === item.type)
  )
  const tvSeasons = (item?.seasons ?? []).filter((season) => season.number > 0)
  const [season, setSeason] = useState<number>(1)
  const [episode, setEpisode] = useState<number>(1)

  useEffect(() => {
    if (!item || item.type !== 'tv') return
    const fallback = tvSeasons[0]?.number || 1
    setSeason(item.lastEpisode?.season || fallback)
    setEpisode(item.lastEpisode?.episode || 1)
  }, [item?.id, item?.type])

  const seasonQuery = useQuery({
    queryKey: ['season', tmdbId, season],
    queryFn: () => api.seasonEpisodes(tmdbId, season),
    enabled: Boolean(mediaType === 'tv' && tmdbId && season)
  })

  const toggleLibrary = useMutation({
    mutationFn: async () => {
      if (!item) throw new Error('Нет данных')
      if (saved) await api.removeFromLibrary(item.id)
      else {
        await api.addToLibrary({
          id: item.id,
          type: item.type,
          title: item.title,
          poster: item.poster,
          year: item.year,
          rating: item.rating
        })
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['library'] })
  })

  const toggleSub = useMutation({
    mutationFn: async () => {
      if (!item) throw new Error('Нет данных')
      if (subscribed) await api.removeSubscription(item.id)
      else {
        await api.addSubscription({
          id: item.id,
          type: item.type,
          title: item.title,
          poster: item.poster,
          year: item.year,
          rating: item.rating
        })
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['subscriptions'] })
  })

  useEffect(() => {
    document.querySelector('.app-shell__main')?.scrollTo({ top: 0 })
  }, [mediaType, tmdbId])

  if (!mediaType || !Number.isFinite(tmdbId) || tmdbId <= 0) {
    return <Navigate to="/" replace />
  }

  const errorMessage = apiErrorMessage(details.error, 'Не удалось загрузить карточку')

  return (
    <Shell
      chrome={{
        query,
        setQuery,
        submitSearch: () => {
          const q = query.trim()
          navigate(q ? `/?q=${encodeURIComponent(q)}` : '/')
        },
        density: 'dense',
        quick: 'all',
        setQuick: () => undefined,
        filters: DEFAULT_FILTERS,
        setFilter: () => undefined,
        sort: 'popular',
        setSort: () => undefined,
        showFilters: false
      }}
    >
      {details.isLoading ? (
        <div className="title-page">
          <div className="title-hero skeleton" style={{ minHeight: 280 }} />
        </div>
      ) : details.isError || !item ? (
        <div className="catalog__empty">
          <p>{errorMessage}</p>
          <div className="title-hero__actions">
            <button type="button" className="login-btn login-btn--ghost" onClick={() => navigate(-1)}>
              Назад
            </button>
            <Link to="/settings" className="login-btn">
              Настройки
            </Link>
          </div>
        </div>
      ) : (
        <article className="title-page">
          <header
            className="title-hero"
            style={
              item.backdrop
                ? ({ '--title-backdrop': `url(${item.backdrop})` } as CSSProperties)
                : undefined
            }
          >
            <div className="title-hero__backdrop" aria-hidden />
            <div className="title-hero__inner">
              {item.poster ? (
                <img className="title-hero__poster" src={item.poster} alt="" />
              ) : (
                <div className="title-hero__poster title-hero__poster--empty">{item.title.slice(0, 1)}</div>
              )}
              <div className="title-hero__copy">
                <button type="button" className="title-back" onClick={() => navigate(-1)}>
                  ← К каталогу
                </button>
                <h1 className="title-hero__name">{item.title}</h1>
                {item.originalTitle && item.originalTitle !== item.title ? (
                  <p className="title-hero__original">{item.originalTitle}</p>
                ) : null}
                {item.tagline ? <p className="title-hero__tagline">{item.tagline}</p> : null}
                <p className="title-hero__meta">
                  {[
                    item.year,
                    formatRuntime(item.runtime) || null,
                    item.rating != null ? `★ ${item.rating.toFixed(1)}` : null,
                    item.votes ? `${item.votes} оценок` : null,
                    item.status || null,
                    item.type === 'tv' ? 'Сериал' : 'Фильм'
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {item.genres.length ? (
                  <p className="title-hero__genres">{item.genres.map((genre) => genre.name).join(', ')}</p>
                ) : null}
                {item.countries.length ? <p className="title-hero__genres">{item.countries.join(', ')}</p> : null}
                {item.overview ? <p className="title-hero__overview">{item.overview}</p> : null}
                <div className="title-hero__actions">
                  <button
                    type="button"
                    className="login-btn login-btn--play"
                    disabled={watch.pending || watch.fetching || (!watch.best && !watch.existing)}
                    title={!watch.best && !watch.existing && !watch.fetching ? 'Нет раздач' : undefined}
                    onClick={() => watch.watchBest(item.type === 'tv' ? { season, episode } : undefined)}
                  >
                    {watch.pending ? 'Подключаем…' : watch.fetching ? 'Ищем раздачи…' : '▶ Смотреть'}
                  </button>
                  <button
                    type="button"
                    className="login-btn"
                    disabled={toggleLibrary.isPending}
                    onClick={() => toggleLibrary.mutate()}
                  >
                    {saved ? 'Убрать из избранного' : 'В избранное'}
                  </button>
                  {item.type === 'tv' ? (
                    <button
                      type="button"
                      className="login-btn"
                      disabled={toggleSub.isPending}
                      onClick={() => toggleSub.mutate()}
                    >
                      {subscribed ? 'Отписаться' : 'Подписаться'}
                    </button>
                  ) : null}
                  {item.imdbId ? (
                    <a
                      className="login-btn login-btn--ghost"
                      href={`https://www.imdb.com/title/${item.imdbId}/`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      IMDb
                    </a>
                  ) : null}
                  {item.trailers[0] ? (
                    <a
                      className="login-btn login-btn--ghost"
                      href={`https://www.youtube.com/watch?v=${item.trailers[0].key}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Трейлер
                    </a>
                  ) : null}
                </div>
                {watch.error ? <p className="release-row__error">{watch.error}</p> : null}
              </div>
            </div>
          </header>

          {item.trailers.length > 1 ? (
            <section className="title-section">
              <h2 className="release-section__title">Трейлеры</h2>
              <ul className="title-trailers">
                {item.trailers.map((trailer) => (
                  <li key={trailer.key}>
                    <a
                      href={`https://www.youtube.com/watch?v=${trailer.key}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {trailer.name}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {item.cast.length ? (
            <section className="title-section">
              <h2 className="release-section__title">Актёры</h2>
              <div className="cast-row">
                {item.cast.map((person) => (
                  <div key={person.id} className="cast-card">
                    {person.photo ? (
                      <img src={person.photo} alt="" />
                    ) : (
                      <div className="cast-card__ph">{person.name.slice(0, 1)}</div>
                    )}
                    <p className="cast-card__name">{person.name}</p>
                    {person.character ? <p className="cast-card__role">{person.character}</p> : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {item.crew.length ? (
            <section className="title-section">
              <h2 className="release-section__title">Съёмочная группа</h2>
              <p className="catalog__sub">
                {item.crew.map((person) => `${person.job}: ${person.name}`).join(' · ')}
              </p>
            </section>
          ) : null}

          {item.type === 'tv' && tvSeasons.length ? (
            <section className="title-section">
              <h2 className="release-section__title">Сезон и серия</h2>
              <p className="catalog__sub">Выберите выпуск до старта — «Смотреть» откроет его, если файл есть в раздаче.</p>
              <div className="episode-pick">
                <label className="settings-field">
                  Сезон
                  <select
                    value={season}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      setSeason(next)
                      setEpisode(1)
                    }}
                  >
                    {tvSeasons.map((entry) => (
                      <option key={entry.id} value={entry.number}>
                        {entry.name} ({entry.episodes} эп.)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="settings-field">
                  Серия
                  <select value={episode} onChange={(event) => setEpisode(Number(event.target.value))}>
                    {(seasonQuery.data?.episodes ?? []).map((entry) => (
                      <option key={entry.number} value={entry.number}>
                        {entry.number}. {entry.name}
                      </option>
                    ))}
                    {!seasonQuery.data?.episodes.length && tvSeasons.find((entry) => entry.number === season)
                      ? Array.from(
                          { length: tvSeasons.find((entry) => entry.number === season)?.episodes || 1 },
                          (_, index) => (
                            <option key={index + 1} value={index + 1}>
                              Серия {index + 1}
                            </option>
                          )
                        )
                      : null}
                  </select>
                </label>
              </div>
            </section>
          ) : null}

          {item.seasons.filter((seasonItem) => seasonItem.number > 0).length ? (
            <section className="title-section">
              <h2 className="release-section__title">Сезоны</h2>
              <ul className="title-seasons">
                {item.seasons
                  .filter((season) => season.number > 0)
                  .map((row) => (
                    <li
                      key={row.id}
                      className="title-season"
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSeason(row.number)
                        setEpisode(1)
                      }}
                    >
                      {row.poster ? <img src={row.poster} alt="" /> : <div className="title-season__ph" />}
                      <div>
                        <p className="title-season__name">{row.name}</p>
                        <p className="catalog__sub">{row.episodes} эп.</p>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}

          <FranchiseRow title="Приквелы" items={item.prequels} />
          <FranchiseRow title="Сиквелы" items={item.sequels} />
          <FranchiseRow title="Во вселенной" items={item.universe} />

          <ReleaseSection item={item} />

          {item.recommendations.length ? (
            <section className="title-section">
              <h2 className="release-section__title">Похожие</h2>
              <div className="poster-grid">
                {item.recommendations.map((rec) => (
                  <PosterCard key={`${rec.type}-${rec.id}`} item={rec} />
                ))}
              </div>
            </section>
          ) : null}
        </article>
      )}
    </Shell>
  )
}
