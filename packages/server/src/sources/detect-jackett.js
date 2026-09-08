import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function configCandidates() {
  const home = os.homedir()
  return [
    process.env.APPDATA && path.join(process.env.APPDATA, 'Jackett', 'ServerConfig.json'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Jackett', 'ServerConfig.json'),
    process.env.ProgramData && path.join(process.env.ProgramData, 'Jackett', 'ServerConfig.json'),
    'C:\\ProgramData\\Jackett\\ServerConfig.json',
    path.join(home, '.config', 'Jackett', 'ServerConfig.json')
  ].filter(Boolean)
}

function readServerConfig() {
  for (const file of configCandidates()) {
    try {
      if (!fs.existsSync(file)) continue
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      const port = Number(raw.Port) || 9117
      const apiKey = String(raw.APIKey || raw.ApiKey || '').trim()
      if (!apiKey) continue
      return {
        url: `http://127.0.0.1:${port}`,
        apiKey,
        file
      }
    } catch {
      // следующий кандидат
    }
  }
  return null
}

/**
 * Ищет уже установленный Jackett: переменные окружения, затем ServerConfig.json.
 * Ключ в лог не пишем.
 */
export function detectJackett() {
  const envUrl = (process.env.JACKETT_URL || '').trim()
  const envKey = (process.env.JACKETT_API_KEY || '').trim()
  if (envUrl && envKey) {
    return { url: envUrl.replace(/\/+$/, ''), apiKey: envKey, source: 'env' }
  }

  const disk = readServerConfig()
  if (disk) {
    return { url: disk.url, apiKey: disk.apiKey, source: 'server-config' }
  }

  return null
}

export async function probeJackett({ url, apiKey, signal }) {
  const base = String(url || '').replace(/\/+$/, '')
  const key = String(apiKey || '').trim()
  if (!base || !key) {
    return { ok: false, error: 'Нужны URL и API key Jackett' }
  }

  const indexersUrl = new URL(`${base}/api/v2.0/indexers`)
  indexersUrl.searchParams.set('apikey', key)

  try {
    const response = await fetch(indexersUrl, {
      signal: signal ?? AbortSignal.timeout(8000),
      headers: { accept: 'application/json' }
    })
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: 'Jackett отклонил API key' }
    }
    if (!response.ok) {
      return { ok: false, error: `Jackett ответил ${response.status}` }
    }
    const indexers = await response.json()
    const list = Array.isArray(indexers) ? indexers : []
    const configured = list.filter((item) => item.configured || item.Configured).length
    return {
      ok: true,
      indexerCount: list.length,
      configuredCount: configured,
      message:
        configured > 0
          ? `Подключение успешно: индексеров ${configured}`
          : 'Jackett отвечает, но ни один индексер ещё не добавлен в его веб-интерфейсе'
    }
  } catch (err) {
    return {
      ok: false,
      error: err.name === 'TimeoutError' || err.name === 'AbortError'
        ? 'Jackett не отвечает. Запустите службу Jackett (порт 9117).'
        : err.message
    }
  }
}
