import { FormEvent, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { api } from '../lib/api'
import { MINIMAL_CHROME } from '../lib/catalog'
import { formatBytes, formatEta, formatSpeed } from '../lib/format'
import { useTorrents } from '../lib/torrents-context'
import { watchPath } from '../lib/watch'
import type { TorrentInfo } from '../lib/types'

export function DownloadsPage() {
  const { torrents, connected } = useTorrents()
  const navigate = useNavigate()
  const statusQuery = useQuery({ queryKey: ['status'], queryFn: api.status, refetchInterval: 15_000 })
  const downloadPath = statusQuery.data?.disk.downloads.path
  const [magnet, setMagnet] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const importMagnet = async (event: FormEvent) => {
    event.preventDefault()
    const value = magnet.trim()
    if (!value) return
    setBusy(true)
    setError(null)
    try {
      const { torrent, warning } = await api.addTorrent(value)
      if (warning) setError(warning)
      setMagnet('')
      navigate(watchPath({ infoHash: torrent.infoHash, fileIndex: torrent.mainFileIndex, title: torrent.name }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const importFile = async (file: File | null) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const buffer = await file.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      let binary = ''
      bytes.forEach((byte) => {
        binary += String.fromCharCode(byte)
      })
      const { torrent, warning } = await api.addTorrentFile(btoa(binary))
      if (warning) setError(warning)
      navigate(watchPath({ infoHash: torrent.infoHash, fileIndex: torrent.mainFileIndex, title: torrent.name }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell chrome={MINIMAL_CHROME}>
      <div className="catalog">
        <div className="catalog__toolbar">
          <div>
            <h1 className="catalog__heading">Загрузки</h1>
            <p className="catalog__sub">
              {connected ? 'Клиент подключён' : 'Нет связи с торрент-движком'}
              {torrents.length ? ` · ${torrents.length}` : ''}
              {downloadPath ? ` · ${downloadPath}` : ''}
            </p>
          </div>
        </div>

        <form className="import-box" onSubmit={importMagnet}>
          <p className="catalog__sub">
            Вставьте magnet или infoHash, либо откройте файл .torrent. Большие раздачи (десятки ГБ) займут место на
            диске.
          </p>
          <input
            className="search-bar__input"
            value={magnet}
            onChange={(event) => setMagnet(event.target.value)}
            placeholder="magnet:?xt=urn:btih:…"
            spellCheck={false}
            autoComplete="off"
          />
          <div className="settings-actions">
            <button type="submit" className="login-btn" disabled={busy || !magnet.trim()}>
              {busy ? 'Добавляю…' : 'Добавить magnet'}
            </button>
            <label className="login-btn login-btn--ghost import-file">
              Файл .torrent
              <input
                type="file"
                accept=".torrent,application/x-bittorrent"
                hidden
                onChange={(event) => {
                  const next = event.target.files?.[0] || null
                  void importFile(next)
                  event.target.value = ''
                }}
              />
            </label>
          </div>
          {error ? <p className="release-row__error">{error}</p> : null}
        </form>

        {torrents.length === 0 ? (
          <p className="catalog__sub">Пока пусто. Откройте фильм в каталоге и нажмите «Смотреть», либо импортируйте раздачу выше.</p>
        ) : (
          <ul className="download-list">
            {torrents.map((torrent) => (
              <DownloadRow
                key={torrent.infoHash}
                torrent={torrent}
                onPlay={() =>
                  navigate(
                    watchPath({
                      infoHash: torrent.infoHash,
                      fileIndex: torrent.mainFileIndex,
                      title: torrent.name
                    })
                  )
                }
              />
            ))}
          </ul>
        )}
      </div>
    </Shell>
  )
}

function DownloadRow({ torrent, onPlay }: { torrent: TorrentInfo; onPlay: () => void }) {
  const pct = Math.round(torrent.progress * 100)

  return (
    <li className="download-row">
      <div className="download-row__body">
        <p className="download-row__title">{torrent.name}</p>
        <p className="download-row__meta">
          {pct}% · {formatBytes(torrent.downloaded)} из {formatBytes(torrent.length)} · ↓{' '}
          {formatSpeed(torrent.downloadSpeed)} · {torrent.numPeers} пиров · осталось{' '}
          {formatEta(torrent.timeRemaining)}
        </p>
        <div className="download-row__bar">
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="download-row__actions">
        <button type="button" className="login-btn" onClick={onPlay} disabled={!torrent.ready}>
          Смотреть
        </button>
        {torrent.paused ? (
          <button
            type="button"
            className="login-btn login-btn--ghost"
            onClick={() => void api.resumeTorrent(torrent.infoHash)}
          >
            Продолжить
          </button>
        ) : (
          <button
            type="button"
            className="login-btn login-btn--ghost"
            onClick={() => void api.pauseTorrent(torrent.infoHash)}
          >
            Пауза
          </button>
        )}
        <button
          type="button"
          className="login-btn login-btn--ghost"
          onClick={() => void api.removeTorrent(torrent.infoHash, false)}
        >
          Убрать
        </button>
      </div>
    </li>
  )
}
