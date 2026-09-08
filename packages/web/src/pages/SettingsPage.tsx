import { FormEvent, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Shell } from '../components/Shell'
import { ServerPicker } from '../components/ServerPicker'
import { api, API_IS_REMOTE, apiErrorMessage } from '../lib/api'
import { MINIMAL_CHROME } from '../lib/catalog'
import { formatBytes } from '../lib/format'
import { isNativeApp } from '../lib/native'
import { DeviceModeControl } from '../components/DeviceModeControl'

function canSelectDownloadDir() {
  return typeof window.movievibeDesktop?.selectDownloadDir === 'function'
}

// Выбор сервера нужен там, где фронтенд живёт отдельно от бэкенда: APK, а также
// dev-сборка, открытая по абсолютному адресу.
const showServerPicker = isNativeApp() || API_IS_REMOTE

export function SettingsPage() {
  const queryClient = useQueryClient()
  const configQuery = useQuery({ queryKey: ['config'], queryFn: api.config })
  const sourcesQuery = useQuery({ queryKey: ['sources'], queryFn: api.sources })
  const statusQuery = useQuery({ queryKey: ['status'], queryFn: api.status, refetchInterval: 15_000 })
  const metricsQuery = useQuery({ queryKey: ['metrics'], queryFn: api.metrics })

  const [torrentioEnabled, setTorrentioEnabled] = useState(true)
  const [ytsEnabled, setYtsEnabled] = useState(true)
  const [apibayEnabled, setApibayEnabled] = useState(true)
  const [eztvEnabled, setEztvEnabled] = useState(true)
  const [rutorEnabled, setRutorEnabled] = useState(true)
  const [rutorUrl, setRutorUrl] = useState('')
  const [jackettEnabled, setJackettEnabled] = useState(false)
  const [jackettUrl, setJackettUrl] = useState('http://127.0.0.1:9117')
  const [jackettKey, setJackettKey] = useState('')
  const [indexers, setIndexers] = useState('all')
  const [keyTouched, setKeyTouched] = useState(false)

  const [tmdbKey, setTmdbKey] = useState('')
  const [tmdbTouched, setTmdbTouched] = useState(false)
  const [downloadDir, setDownloadDir] = useState('')
  const [downloadLimitKb, setDownloadLimitKb] = useState('0')
  const [uploadLimitKb, setUploadLimitKb] = useState('0')
  const [maxConnections, setMaxConnections] = useState('100')
  const [maxTorrents, setMaxTorrents] = useState('10')
  const [minFreeDiskGb, setMinFreeDiskGb] = useState('2')
  const [deleteFiles, setDeleteFiles] = useState(false)
  const [metricsEnabled, setMetricsEnabled] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    const cfg = configQuery.data?.config
    if (!cfg) return
    setTorrentioEnabled(cfg.sources.torrentio?.enabled ?? true)
    setYtsEnabled(cfg.sources.yts?.enabled ?? true)
    setApibayEnabled(cfg.sources.apibay?.enabled ?? true)
    setEztvEnabled(cfg.sources.eztv?.enabled ?? true)
    setRutorEnabled(cfg.sources.rutor?.enabled ?? true)
    setRutorUrl(cfg.sources.rutor?.url || '')
    setJackettEnabled(cfg.sources.jackett.enabled)
    setJackettUrl(cfg.sources.jackett.url || 'http://127.0.0.1:9117')
    setJackettKey(cfg.sources.jackett.apiKey || '')
    setIndexers(cfg.sources.jackett.indexers || 'all')
    setKeyTouched(false)
    setTmdbKey('')
    setTmdbTouched(false)
    setDownloadDir(cfg.downloadDir || '')
    setDownloadLimitKb(String(Math.round((cfg.downloadLimit || 0) / 1024)))
    setUploadLimitKb(String(Math.round((cfg.uploadLimit || 0) / 1024)))
    setMaxConnections(String(cfg.maxConnections || 100))
    setMaxTorrents(String(cfg.maxActiveTorrents ?? 10))
    setMinFreeDiskGb(String(cfg.minFreeDiskGb ?? 2))
    setDeleteFiles(Boolean(cfg.deleteFilesOnRemove))
    setMetricsEnabled(Boolean(cfg.metricsEnabled))
  }, [configQuery.data])

  const save = useMutation({
    mutationFn: () =>
      api.saveConfig({
        ...(tmdbTouched ? { tmdbApiKey: tmdbKey.trim() } : {}),
        downloadDir: downloadDir.trim() || undefined,
        downloadLimit: Math.max(0, Number(downloadLimitKb) || 0) * 1024,
        uploadLimit: Math.max(0, Number(uploadLimitKb) || 0) * 1024,
        maxConnections: Math.min(400, Math.max(10, Number(maxConnections) || 100)),
        maxActiveTorrents: Math.max(0, Number(maxTorrents) || 0),
        minFreeDiskGb: Math.max(0, Number(minFreeDiskGb) || 0),
        deleteFilesOnRemove: deleteFiles,
        metricsEnabled,
        sources: {
          torrentio: { enabled: torrentioEnabled },
          yts: { enabled: ytsEnabled },
          apibay: { enabled: apibayEnabled },
          eztv: { enabled: eztvEnabled },
          rutor: { enabled: rutorEnabled, url: rutorUrl.trim() },
          jackett: {
            enabled: jackettEnabled,
            url: jackettUrl.trim(),
            indexers: indexers.trim() || 'all',
            ...(keyTouched ? { apiKey: jackettKey.trim() } : {})
          }
        }
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['config'] })
      queryClient.invalidateQueries({ queryKey: ['sources'] })
      queryClient.invalidateQueries({ queryKey: ['status'] })
      queryClient.invalidateQueries({ queryKey: ['metrics'] })
      setStatus('Сохранено.')
    },
    onError: () => setStatus(null)
  })

  const detect = useMutation({
    mutationFn: api.detectJackett,
    onSuccess: (data) => {
      if (!data.ok) {
        setStatus(data.error || 'Jackett не найден')
        return
      }
      queryClient.invalidateQueries({ queryKey: ['config'] })
      queryClient.invalidateQueries({ queryKey: ['sources'] })
      setJackettEnabled(true)
      if (data.url) setJackettUrl(data.url)
      setJackettKey('')
      setKeyTouched(false)
      setStatus(`Jackett найден (${data.source}): ${data.url}`)
    },
    onError: (err: Error) => setStatus(err.message)
  })

  const test = useMutation({
    mutationFn: () =>
      api.testJackett({
        url: jackettUrl.trim(),
        apiKey: keyTouched ? jackettKey.trim() : undefined
      }),
    onSuccess: (data) => {
      setStatus(data.ok ? data.message || 'Подключение успешно' : data.error || 'Ошибка')
    },
    onError: (err: Error) => setStatus(err.message)
  })

  const testRutor = useMutation({
    mutationFn: () => api.testRutor({ url: rutorUrl.trim() }),
    onSuccess: (data) => {
      if (data.ok && data.url && !rutorUrl.trim()) setRutorUrl(data.url)
      setStatus(data.ok ? data.message || 'RuTor отвечает' : data.error || 'Ошибка')
    },
    onError: (err: Error) => setStatus(err.message)
  })

  const testTmdb = useMutation({
    mutationFn: () => api.testTmdb(tmdbTouched ? tmdbKey.trim() : undefined),
    onSuccess: (data) => {
      setStatus(data.ok ? 'TMDB отвечает, ключ верный.' : data.error || 'TMDB отклонил ключ')
    },
    onError: (err: Error) => setStatus(err.message)
  })

  const backup = useMutation({
    mutationFn: api.backup,
    onSuccess: (data) => {
      setStatus(`Бэкап записан: ${data.backup.id}`)
    },
    onError: (err: Error) => setStatus(err.message)
  })

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => window.location.reload(),
    onError: (err: Error) => setStatus(err.message)
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  const pickDownloadDir = async () => {
    const picker = window.movievibeDesktop?.selectDownloadDir
    if (!picker) return
    try {
      const selected = await picker(downloadDir)
      if (selected) {
        setDownloadDir(selected)
        setStatus('Папка выбрана. Нажмите «Сохранить», чтобы применить.')
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Не удалось открыть выбор папки')
    }
  }

  const jackett = sourcesQuery.data?.sources.find((source) => source.id === 'jackett')
  const runtime = statusQuery.data

  return (
    <Shell chrome={MINIMAL_CHROME}>
      <div className="catalog catalog--placeholder">
        <h1 className="catalog__heading">Настройки</h1>
        <p className="catalog__sub">Источники раздач, ключи сервисов, дисклеймер и локальные метрики.</p>

        <form className="settings-form" onSubmit={onSubmit}>
          <fieldset className="settings-block">
            <legend>Каталог TMDB</legend>
            <p className="settings-note">
              {configQuery.data?.config.hasTmdbKey
                ? 'Ключ TMDB задан — каталог берёт постеры и описания из The Movie Database.'
                : 'Ключа TMDB нет. Вставьте API Key v3 с themoviedb.org → Settings → API.'}
            </p>
            <label className="settings-field">
              API-ключ
              <input
                type="password"
                value={tmdbKey}
                onChange={(event) => {
                  setTmdbKey(event.target.value)
                  setTmdbTouched(true)
                }}
                placeholder={
                  configQuery.data?.config.hasTmdbKey ? 'ключ сохранён' : 'вставьте ключ v3'
                }
                autoComplete="off"
              />
            </label>
            <div className="settings-actions">
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={testTmdb.isPending}
                onClick={() => testTmdb.mutate()}
              >
                {testTmdb.isPending ? 'Проверяю…' : 'Проверить TMDB'}
              </button>
            </div>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Загрузки</legend>
            <label className="settings-field">
              Папка файлов
              <span className="settings-path-row">
                <input
                  value={downloadDir}
                  onChange={(event) => setDownloadDir(event.target.value)}
                  spellCheck={false}
                />
                {canSelectDownloadDir() ? (
                  <button type="button" className="login-btn login-btn--ghost" onClick={pickDownloadDir}>
                    Выбрать…
                  </button>
                ) : null}
              </span>
            </label>
            <p className="settings-note">
              {canSelectDownloadDir()
                ? 'Новые фильмы сохраняются сюда. Уже идущие загрузки остаются в прежней папке.'
                : 'Укажите полный путь к папке на этом компьютере. Новые фильмы сохраняются сюда.'}
            </p>
            <div className="indexer__grid">
              <label className="settings-field">
                Лимит загрузки, КБ/с
                <input
                  type="number"
                  min={0}
                  value={downloadLimitKb}
                  onChange={(event) => setDownloadLimitKb(event.target.value)}
                />
              </label>
              <label className="settings-field">
                Лимит раздачи, КБ/с
                <input
                  type="number"
                  min={0}
                  value={uploadLimitKb}
                  onChange={(event) => setUploadLimitKb(event.target.value)}
                />
              </label>
              <label className="settings-field">
                Максимум соединений
                <input
                  type="number"
                  min={10}
                  max={400}
                  value={maxConnections}
                  onChange={(event) => setMaxConnections(event.target.value)}
                />
              </label>
              <label className="settings-field">
                Активных раздач
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={maxTorrents}
                  onChange={(event) => setMaxTorrents(event.target.value)}
                />
              </label>
              <label className="settings-field">
                Мин. свободного места, ГБ
                <input
                  type="number"
                  min={0}
                  value={minFreeDiskGb}
                  onChange={(event) => setMinFreeDiskGb(event.target.value)}
                />
              </label>
            </div>
            <p className="settings-note">
              0 в лимитах скорости, числе раздач и месте на диске — без ограничения. Лимиты скорости
              применяются сразу.
            </p>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={deleteFiles}
                onChange={(event) => setDeleteFiles(event.target.checked)}
              />
              Удалять файлы вместе с раздачей
            </label>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Публичные источники</legend>
            <p className="settings-note">
              JSON-API без Jackett: Torrentio ищет по IMDb сразу несколько индексеров, YTS — фильмы, Pirate Bay —
              поиск по названию, EZTV — сериалы. Если один не отвечает, остальные всё равно работают.
            </p>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={torrentioEnabled}
                onChange={(event) => setTorrentioEnabled(event.target.checked)}
              />
              Torrentio (агрегатор по IMDb)
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={ytsEnabled}
                onChange={(event) => setYtsEnabled(event.target.checked)}
              />
              YTS (фильмы)
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={apibayEnabled}
                onChange={(event) => setApibayEnabled(event.target.checked)}
              />
              The Pirate Bay (apibay)
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={eztvEnabled}
                onChange={(event) => setEztvEnabled(event.target.checked)}
              />
              EZTV (сериалы)
            </label>
          </fieldset>

          <fieldset className="settings-block">
            <legend>RuTor</legend>
            <p className="settings-note">
              Поиск раздач на публичном RuTor. Если rutor.info не открывается, укажите актуальное зеркало.
            </p>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={rutorEnabled}
                onChange={(event) => setRutorEnabled(event.target.checked)}
              />
              Искать раздачи на RuTor
            </label>
            <label className="settings-field">
              Зеркало
              <input
                value={rutorUrl}
                onChange={(event) => setRutorUrl(event.target.value)}
                placeholder="https://rutor.info"
                autoComplete="off"
              />
            </label>
            <div className="settings-actions">
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={testRutor.isPending}
                onClick={() => testRutor.mutate()}
              >
                {testRutor.isPending ? 'Проверяю…' : 'Проверить зеркало'}
              </button>
            </div>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Jackett / Torznab</legend>
            <p className="settings-note">
              Дополнительные трекеры через{' '}
              <a href="https://github.com/Jackett/Jackett" target="_blank" rel="noreferrer">
                Jackett
              </a>
              : поднимите его локально, добавьте индексеры и вставьте URL с API key. Без Jackett поиск идёт через
              Torrentio, YTS и Pirate Bay.
            </p>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={jackettEnabled}
                onChange={(event) => setJackettEnabled(event.target.checked)}
              />
              Включить Jackett
            </label>
            <label className="settings-field">
              URL
              <input
                value={jackettUrl}
                onChange={(event) => setJackettUrl(event.target.value)}
                placeholder="http://127.0.0.1:9117"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              API key
              <input
                type="password"
                value={jackettKey}
                onChange={(event) => {
                  setJackettKey(event.target.value)
                  setKeyTouched(true)
                }}
                placeholder={jackett?.configured ? 'ключ сохранён' : 'из веб-интерфейса Jackett'}
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              Индексеры
              <input
                value={indexers}
                onChange={(event) => setIndexers(event.target.value)}
                placeholder="all"
                autoComplete="off"
              />
            </label>
            <p className="settings-note">
              {jackett?.configured
                ? 'Jackett настроен и будет участвовать в поиске раздач.'
                : 'Jackett пока не настроен. Без него поиск идёт через Torrentio / YTS / Pirate Bay и ручной magnet на странице «Загрузки».'}
            </p>
            <div className="settings-actions">
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={detect.isPending}
                onClick={() => detect.mutate()}
              >
                {detect.isPending ? 'Ищу…' : 'Найти Jackett'}
              </button>
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={test.isPending}
                onClick={() => test.mutate()}
              >
                {test.isPending ? 'Проверяю…' : 'Проверить связь'}
              </button>
            </div>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Приватность</legend>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={metricsEnabled}
                onChange={(event) => setMetricsEnabled(event.target.checked)}
              />
              Собирать локально время до первого кадра и причины сбоев (без PII, никуда не отправляется)
            </label>
          </fieldset>

          <button type="submit" className="login-btn" disabled={save.isPending || configQuery.isLoading}>
            {save.isPending ? 'Сохраняю…' : 'Сохранить'}
          </button>
          {status ? <p className="release-section__ok">{status}</p> : null}
          {save.isError ? (
            <p className="release-row__error">
              {apiErrorMessage(save.error, 'Не удалось сохранить настройки.')}
            </p>
          ) : null}
        </form>

        <div className="settings-form">
          {showServerPicker ? (
            <fieldset className="settings-block">
              <legend>Подключение к серверу</legend>
              <ServerPicker />
            </fieldset>
          ) : null}

          <fieldset className="settings-block">
            <legend>Интерфейс</legend>
            <DeviceModeControl />
          </fieldset>

          <fieldset className="settings-block">
            <legend>Сервер</legend>
            {runtime ? (
              <>
                <p className="settings-note">
                  ffmpeg:{' '}
                  {runtime.ffmpeg.ok
                    ? runtime.ffmpeg.version || 'найден (в десктоп-сборке идёт в комплекте)'
                    : 'не найден — в установщике Windows он должен быть внутри приложения'}
                  {' · '}
                  раздачи: {runtime.torrents.active}
                  {runtime.torrents.max ? ` / ${runtime.torrents.max}` : ''}
                </p>
                <p className="settings-note">
                  Загрузки ({runtime.disk.downloads.path}): {formatBytes(runtime.disk.downloads.free)} свободно
                  из {formatBytes(runtime.disk.downloads.total)}
                  {runtime.disk.low ? ' — мало места' : ''}
                </p>
              </>
            ) : (
              <p className="settings-note">Состояние сервера загружается…</p>
            )}
            <div className="settings-actions">
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={backup.isPending}
                onClick={() => backup.mutate()}
              >
                {backup.isPending ? 'Пишу…' : 'Сделать бэкап'}
              </button>
              <button
                type="button"
                className="login-btn login-btn--ghost"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
              >
                Выйти
              </button>
            </div>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Приватность и метрики</legend>
            <p className="settings-note">
              {metricsQuery.data
                ? `События: успех ${metricsQuery.data.totals.play_success || 0} · сбой ${metricsQuery.data.totals.play_fail || 0} · установок ${metricsQuery.data.totals.install || 0}`
                : 'Локальный счётчик появится после включения и сохранения.'}
            </p>
          </fieldset>

          <fieldset className="settings-block">
            <legend>Лицензия и ответственность</legend>
            <p className="settings-note">
              MovieVibe для личного и учебного использования. Каталог TMDB — метаданные, не фильмы. Вы сами соблюдаете
              законы своей страны и условия правообладателей.
            </p>
            <p className="settings-note">
              Windows может показать SmartScreen на неподписанном установщике: «Подробнее» → «Выполнить в любом случае».
              Антивирус иногда режет UDP/DHT — тогда пиров не будет.
            </p>
          </fieldset>
        </div>
      </div>
    </Shell>
  )
}
