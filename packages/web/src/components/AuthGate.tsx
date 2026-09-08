import { FormEvent, useEffect, useState, type ReactNode } from 'react'
import { ApiError, api } from '../lib/api'

export function AuthGate({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState<'token' | 'local' | null>(null)
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .config()
      .then(() => setBlocked(null))
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) setBlocked('token')
        else if (err instanceof ApiError && err.status === 403) setBlocked('local')
      })
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.login(token.trim())
      setBlocked(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (!blocked) return children

  return (
    <div className="auth-gate">
      <form className="auth-gate__card" onSubmit={submit}>
        <h1>MovieVibe</h1>
        {blocked === 'local' ? (
          <p>
            Этот сервер принимает запросы только с той машины, где запущен. Для доступа по сети
            задайте <code>MOVIEVIBE_API_TOKEN</code> в <code>.env</code> и перезапустите.
          </p>
        ) : (
          <>
            <p>Для доступа с другой машины нужен ключ из <code>MOVIEVIBE_API_TOKEN</code>.</p>
            <input
              className="search-bar__input"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Ключ доступа"
              autoFocus
            />
            {error ? <p className="release-row__error">{error}</p> : null}
            <button type="submit" className="login-btn" disabled={busy || !token.trim()}>
              {busy ? 'Проверяю…' : 'Войти'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
