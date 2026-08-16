import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { API_BASE, api } from './api'
import type { TorrentInfo } from './types'

interface TorrentsState {
  torrents: TorrentInfo[]
  byHash: Record<string, TorrentInfo>
  connected: boolean
  refresh: () => Promise<void>
}

const Ctx = createContext<TorrentsState | null>(null)

export function TorrentsProvider({ children }: { children: ReactNode }) {
  const [torrents, setTorrents] = useState<TorrentInfo[]>([])
  const [connected, setConnected] = useState(false)
  const sourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    const source = new EventSource(`${API_BASE}/events`)
    sourceRef.current = source

    source.addEventListener('open', () => setConnected(true))
    source.addEventListener('stats', (event) => {
      setConnected(true)
      try {
        const payload = JSON.parse((event as MessageEvent).data) as { torrents: TorrentInfo[] }
        setTorrents(payload.torrents)
      } catch {
        // битый кадр пропускаем, следующий тик всё равно придёт через секунду
      }
    })
    // EventSource переподключается сам, нам достаточно отметить обрыв в интерфейсе.
    source.addEventListener('error', () => setConnected(false))

    return () => source.close()
  }, [])

  const value = useMemo<TorrentsState>(() => {
    const byHash: Record<string, TorrentInfo> = {}
    for (const torrent of torrents) byHash[torrent.infoHash] = torrent
    return {
      torrents,
      byHash,
      connected,
      refresh: async () => {
        const { torrents: fresh } = await api.torrents()
        setTorrents(fresh)
      }
    }
  }, [torrents, connected])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTorrents() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useTorrents должен использоваться внутри TorrentsProvider')
  return ctx
}

export function useTorrent(infoHash: string | undefined) {
  const { byHash } = useTorrents()
  return infoHash ? (byHash[infoHash] ?? null) : null
}
