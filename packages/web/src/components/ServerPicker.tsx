import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { nativeDeviceInfo } from '../lib/native'
import {
  DEFAULT_SERVER_PORT,
  applyServerUrl,
  forgetServerProfile,
  getServerProfiles,
  getServerToken,
  getServerUrl,
  normalizeServerUrl,
  probeServer,
  scanSubnet,
  subnetPrefix,
  type ServerProbeResult
} from '../lib/server-connection'

interface ServerPickerProps {
  /** true — экран первого запуска на весь экран, false — блок внутри настроек. */
  standalone?: boolean
}

export function ServerPicker({ standalone = false }: ServerPickerProps) {
  const current = getServerUrl()
  const [host, setHost] = useState(current ? current.replace(/^https?:\/\//, '') : '')
  const [token, setToken] = useState(getServerToken())
  const [status, setStatus] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [found, setFound] = useState<ServerProbeResult[]>([])
  const [profiles, setProfiles] = useState<string[]>(getServerProfiles)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const connect = useCallback(
    async (rawUrl: string) => {
      const url = normalizeServerUrl(rawUrl)
      if (!url) {
        setStatus('Не похоже на адрес. Пример: 192.168.1.50:7777')
        return
      }

      setChecking(true)
      setStatus(`Проверяю ${url}…`)
      const result = await probeServer(url, { token: token.trim(), timeoutMs: 6000 })
      setChecking(false)

      if (result.needsToken) {
        setStatus('Сервер найден, но требует ключ доступа (MOVIEVIBE_API_TOKEN).')
        return
      }
      if (!result.ok) {
        setStatus(`${result.error || 'Не удалось подключиться'} — ${url}`)
        return
      }

      // Перезагрузка сбрасывает API_BASE, кэш запросов и поток событий.
      applyServerUrl(url, token.trim() || null)
    },
    [token]
  )

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void connect(host)
  }

  const stopScan = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setScanning(false)
  }

  const startScan = async () => {
    setFound([])
    setProgress(0)
    setStatus(null)

    const info = await nativeDeviceInfo()
    const prefix =
      (info?.lanIp ? subnetPrefix(info.lanIp) : null) ||
      (current ? subnetPrefix(new URL(current).hostname) : null) ||
      (normalizeServerUrl(host) ? subnetPrefix(new URL(normalizeServerUrl(host)!).hostname) : null)

    if (!prefix) {
      setStatus('Не удалось определить подсеть. Введите адрес сервера вручную.')
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setScanning(true)
    setStatus(`Сканирую ${prefix}1–254 на порту ${DEFAULT_SERVER_PORT}…`)

    const results = await scanSubnet(prefix, {
      token: token.trim() || undefined,
      signal: controller.signal,
      onProgress: (checked, total) => setProgress(Math.round((checked / total) * 100)),
      onFound: (result) => setFound((prev) => [...prev, result])
    })

    abortRef.current = null
    setScanning(false)
    if (controller.signal.aborted) setStatus('Сканирование остановлено.')
    else setStatus(results.length ? `Найдено серверов: ${results.length}` : 'В этой подсети сервер не найден.')
  }

  const dropProfile = (url: string) => {
    forgetServerProfile(url)
    setProfiles(getServerProfiles())
  }

  const body = (
    <>
      <p className="settings-note">
        MovieVibe качает торренты на сервере, а приложение только показывает картинку. Укажите адрес
        компьютера или NAS, где запущен <code>npm start</code> либо контейнер MovieVibe. Сервер должен
        слушать всю сеть: <code>HOST=0.0.0.0</code>.
      </p>

      <form className="settings-form" onSubmit={onSubmit}>
        <label className="settings-field">
          Адрес сервера
          <input
            value={host}
            onChange={(event) => setHost(event.target.value)}
            placeholder={`192.168.1.50:${DEFAULT_SERVER_PORT}`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
          />
        </label>

        <label className="settings-field">
          Ключ доступа (если задан MOVIEVIBE_API_TOKEN)
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="необязательно"
            autoComplete="off"
          />
        </label>

        <div className="settings-actions">
          <button type="submit" className="login-btn" disabled={checking || scanning}>
            {checking ? 'Проверяю…' : 'Подключиться'}
          </button>
          <button
            type="button"
            className="login-btn login-btn--ghost"
            onClick={scanning ? stopScan : () => void startScan()}
            disabled={checking}
          >
            {scanning ? `Остановить (${progress}%)` : 'Найти сервер в сети'}
          </button>
        </div>
      </form>

      {status ? <p className="settings-note">{status}</p> : null}

      {found.length ? (
        <ul className="server-picker__list">
          {found.map((result) => (
            <li key={result.url}>
              <button type="button" className="server-picker__item" onClick={() => void connect(result.url)}>
                <span className="server-picker__host">{result.url.replace(/^https?:\/\//, '')}</span>
                <span className="server-picker__meta">
                  {result.needsToken
                    ? 'нужен ключ'
                    : `раздач: ${result.health?.torrents ?? 0}${result.health?.ffmpeg ? ' · ffmpeg' : ''}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {profiles.length ? (
        <>
          <p className="settings-note">Сохранённые серверы</p>
          <ul className="server-picker__list">
            {profiles.map((url) => (
              <li key={url}>
                <button type="button" className="server-picker__item" onClick={() => void connect(url)}>
                  <span className="server-picker__host">{url.replace(/^https?:\/\//, '')}</span>
                  <span className="server-picker__meta">{url === current ? 'текущий' : 'подключиться'}</span>
                </button>
                <button
                  type="button"
                  className="server-picker__drop"
                  onClick={() => dropProfile(url)}
                  aria-label={`Забыть ${url}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {current && !standalone ? (
        <div className="settings-actions">
          <button
            type="button"
            className="login-btn login-btn--ghost"
            onClick={() => applyServerUrl(null, null)}
          >
            Отключиться от сервера
          </button>
        </div>
      ) : null}
    </>
  )

  if (!standalone) return body

  return (
    <div className="server-gate">
      <div className="server-gate__card">
        <h1 className="server-gate__title">MovieVibe</h1>
        <p className="server-gate__sub">Подключение к серверу</p>
        {body}
      </div>
    </div>
  )
}
