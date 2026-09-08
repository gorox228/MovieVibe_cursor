import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatBytes } from '../lib/format'
import { useWatchTitle } from '../lib/watch'
import type { CatalogItem, SourceResult } from '../lib/types'

function formatReleaseMeta(
  release: SourceResult,
  extras: Array<string | null | undefined> = [],
  dropDash = false
) {
  const bits = [
    release.quality,
    release.releaseType,
    release.codec,
    formatBytes(release.size),
    release.seeders != null ? `${release.seeders} сид.` : null,
    ...extras
  ]
  const visible = dropDash ? bits.filter((value) => value && value !== '—') : bits.filter(Boolean)
  return visible.join(' · ')
}

export function ReleaseSection({ item }: { item: CatalogItem & { imdbId?: string | null } }) {
  const sourcesMeta = useQuery({
    queryKey: ['sources'],
    queryFn: api.sources
  })
  const watch = useWatchTitle(item)

  const enabled = (sourcesMeta.data?.sources || []).filter((source) => source.enabled && source.configured)
  const names = enabled.map((source) => source.name)
  const searchingLabel = names.length ? `Ищем раздачи: ${names.join(', ')}…` : 'Ищем раздачи…'
  const results = watch.releases.data?.results ?? []
  const best = watch.best

  return (
    <section className="release-section">
      <h3 className="release-section__title">Раздачи</h3>
      {watch.releases.isFetching ? (
        <p className="release-section__status">{searchingLabel}</p>
      ) : watch.releases.isError ? (
        <p className="release-section__status">Не удалось запросить источники.</p>
      ) : results.length === 0 ? (
        <p className="release-section__status">
          Раздач нет.
          {!enabled.length
            ? ' Включите источники в Настройках.'
            : ' Попробуйте другое название или другие источники в Настройках.'}
        </p>
      ) : (
        <>
          {best ? (
            <div className="release-best">
              <div>
                <p className="release-best__label">Лучшая для быстрого старта</p>
                <p className="release-row__title">{best.title}</p>
                <p className="release-row__meta">{formatReleaseMeta(best)}</p>
              </div>
              <button
                type="button"
                className="login-btn login-btn--play"
                disabled={watch.pending}
                onClick={() => watch.playRelease(best.torrentId)}
              >
                {watch.pending && watch.pendingId === best.torrentId ? 'Подключаем…' : 'Смотреть'}
              </button>
            </div>
          ) : null}
          <ul className="release-list">
            {results.map((release, index) => (
              <ReleaseRow
                key={release.id}
                release={release}
                recommended={index === 0}
                busy={watch.pending && watch.pendingId === release.torrentId}
                error={Boolean(watch.error) && watch.pendingId === release.torrentId}
                disabled={watch.pending}
                onPlay={() => watch.playRelease(release.torrentId)}
              />
            ))}
          </ul>
        </>
      )}
      {watch.releases.data?.errors?.length
        ? watch.releases.data.errors.map((err) => (
            <p key={err.source} className="release-row__error">
              {err.source}: {err.message}
            </p>
          ))
        : null}
      {!enabled.length ? (
        <p className="jackett-hint">
          Включите Torrentio, YTS или Pirate Bay в <Link to="/settings">Настройках</Link>. Можно также вставить
          magnet на странице <Link to="/downloads">Загрузки</Link>.
        </p>
      ) : null}
    </section>
  )
}

function ReleaseRow({
  release,
  recommended,
  busy,
  error,
  disabled,
  onPlay
}: {
  release: SourceResult
  recommended: boolean
  busy: boolean
  error: boolean
  disabled: boolean
  onPlay: () => void
}) {
  const bits = formatReleaseMeta(
    release,
    [release.hasRussian ? 'RU' : null, release.sourceName],
    true
  )

  return (
    <li className={`release-row${recommended ? ' release-row--best' : ''}`}>
      <div className="release-row__body">
        <p className="release-row__title">
          {recommended ? <span className="release-badge">быстрый P2P</span> : null}
          {release.title}
        </p>
        <p className="release-row__meta">{bits}</p>
        {error ? <p className="release-row__error">Не удалось начать просмотр</p> : null}
      </div>
      <button type="button" className="login-btn" disabled={disabled} onClick={onPlay}>
        {busy ? 'Подключаем…' : 'Смотреть'}
      </button>
    </li>
  )
}
