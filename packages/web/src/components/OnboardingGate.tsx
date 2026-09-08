import { FormEvent, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../lib/api'
import { trackMetric } from '../lib/metrics'

type Step = 'load' | 'disclaimer' | 'tmdb' | 'jackett' | 'ready'

export function OnboardingGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<Step>('load')
  const [tmdbKey, setTmdbKey] = useState('')
  const [jackettUrl, setJackettUrl] = useState('http://127.0.0.1:9117')
  const [jackettKey, setJackettKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    api
      .config()
      .then(({ config }) => {
        if (!config.disclaimerAccepted) setStep('disclaimer')
        else if (!config.hasTmdbKey) setStep('tmdb')
        else setStep('ready')
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setStep('ready')
          return
        }
        setError(err instanceof Error ? err.message : String(err))
        setStep('disclaimer')
      })
  }, [])

  const acceptDisclaimer = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.saveConfig({ disclaimerAccepted: true, disclaimerAcceptedAt: Date.now() })
      trackMetric('install')
      const { config } = await api.config()
      setStep(config.hasTmdbKey ? 'ready' : 'tmdb')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const saveTmdb = async (event: FormEvent) => {
    event.preventDefault()
    const key = tmdbKey.trim()
    if (!key) return
    setBusy(true)
    setError(null)
    try {
      const test = await api.testTmdb(key)
      if (!test.ok) {
        setError(test.error || 'TMDB отклонил ключ')
        return
      }
      await api.saveConfig({ tmdbApiKey: key })
      await queryClient.invalidateQueries({ queryKey: ['config'] })
      setStep('jackett')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const detectJackett = async () => {
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      const data = await api.detectJackett()
      if (!data.ok) {
        setStatus(data.error || 'Jackett не найден — можно пропустить и подключить позже.')
        return
      }
      setStatus(`Jackett найден (${data.source}): ${data.url}`)
      await queryClient.invalidateQueries({ queryKey: ['config'] })
      await queryClient.invalidateQueries({ queryKey: ['sources'] })
      setStep('ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const saveJackett = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const test = await api.testJackett({ url: jackettUrl.trim(), apiKey: jackettKey.trim() })
      if (!test.ok) {
        setError(test.error || 'Jackett не ответил')
        return
      }
      await api.saveConfig({
        sources: {
          jackett: {
            enabled: true,
            url: jackettUrl.trim(),
            apiKey: jackettKey.trim(),
            indexers: 'all'
          }
        }
      })
      await queryClient.invalidateQueries({ queryKey: ['config'] })
      await queryClient.invalidateQueries({ queryKey: ['sources'] })
      setStep('ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (step === 'ready') return children
  if (step === 'load') {
    return (
      <div className="auth-gate">
        <div className="auth-gate__card">
          <h1>MovieVibe</h1>
          <p>Запускаемся…</p>
        </div>
      </div>
    )
  }

  if (step === 'disclaimer') {
    return (
      <div className="auth-gate">
        <div className="auth-gate__card auth-gate__card--wide">
          <h1>Перед началом</h1>
          <p>
            MovieVibe — приложение для личного и учебного использования. Каталог TMDB показывает
            постеры и описания, а воспроизведение идёт с источников, которые настраиваете вы.
          </p>
          <p>
            Вы сами соблюдаете законы своей страны и условия правообладателей. Воспроизведение идёт с
            источников, которые вы включаете в настройках.
          </p>
          {error ? <p className="release-row__error">{error}</p> : null}
          <button type="button" className="login-btn" disabled={busy} onClick={() => void acceptDisclaimer()}>
            {busy ? 'Сохраняю…' : 'Понятно, продолжить'}
          </button>
        </div>
      </div>
    )
  }

  if (step === 'tmdb') {
    return (
      <div className="auth-gate">
        <form className="auth-gate__card auth-gate__card--wide" onSubmit={saveTmdb}>
          <h1>Ключ TMDB</h1>
          <p>
            Каталог фильмов берётся из The Movie Database. Создайте бесплатный аккаунт, откройте{' '}
            <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">
              Settings → API
            </a>{' '}
            и скопируйте <strong>API Key (v3)</strong> — не Read Access Token.
          </p>
          <input
            className="search-bar__input"
            type="password"
            value={tmdbKey}
            onChange={(event) => setTmdbKey(event.target.value)}
            placeholder="API Key v3"
            autoFocus
            autoComplete="off"
          />
          {error ? <p className="release-row__error">{error}</p> : null}
          <button type="submit" className="login-btn" disabled={busy || !tmdbKey.trim()}>
            {busy ? 'Проверяю…' : 'Проверить и сохранить'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="auth-gate">
      <form className="auth-gate__card auth-gate__card--wide" onSubmit={saveJackett}>
        <h1>Источники раздач</h1>
        <p>
          Без Jackett фильмы ищутся через Torrentio, YTS и Pirate Bay. Jackett можно подключить позже в Настройках —
          или пропустить. Можно также вставить magnet на странице «Загрузки».
        </p>
        <div className="settings-actions">
          <button type="button" className="login-btn" disabled={busy} onClick={() => void detectJackett()}>
            {busy ? 'Ищу…' : 'Найти Jackett'}
          </button>
        </div>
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
            onChange={(event) => setJackettKey(event.target.value)}
            placeholder="из веб-интерфейса Jackett"
            autoComplete="off"
          />
        </label>
        {status ? <p className="release-section__ok">{status}</p> : null}
        {error ? <p className="release-row__error">{error}</p> : null}
        <div className="settings-actions">
          <button type="submit" className="login-btn" disabled={busy || !jackettKey.trim()}>
            {busy ? 'Сохраняю…' : 'Подключить Jackett'}
          </button>
          <button type="button" className="login-btn login-btn--ghost" disabled={busy} onClick={() => setStep('ready')}>
            Пропустить
          </button>
        </div>
      </form>
    </div>
  )
}
