import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { API_BASE, api } from './api'
import { notifyDesktop } from './metrics'
import type { AppNotice, TorrentInfo } from './types'

interface TorrentsState {
  torrents: TorrentInfo[]
  byHash: Record<string, TorrentInfo>
  connected: boolean
  notices: AppNotice[]
  refresh: () => Promise<void>
  markRead: (id?: string) => Promise<void>
  removeNotice: (id: string) => Promise<void>
  clearNotices: () => Promise<void>
}

const Ctx = createContext<TorrentsState | null>(null)

export function TorrentsProvider({ children }: { children: ReactNode }) {
  const [torrents, setTorrents] = useState<TorrentInfo[]>([])
  const [connected, setConnected] = useState(false)
  const [notices, setNotices] = useState<AppNotice[]>([])
  const sourceRef = useRef<EventSource | null>(null)
  const knownIds = useRef(new Set<string>())

  const loadNotices = async (toast = false) => {
    try {
      const { items } = await api.notices()
      if (toast) {
        const fresh = items.find((item) => !knownIds.current.has(item.id))
        if (fresh) notifyDesktop('MovieVibe', fresh.message)
      }
      knownIds.current = new Set(items.map((item) => item.id))
      setNotices(items)
    } catch {
      // store может быть ещё не готов
    }
  }

  useEffect(() => {
    void loadNotices(false)
  }, [])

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
    source.addEventListener('engine-error', () => {
      void loadNotices(true)
    })
    source.addEventListener('done', () => {
      void loadNotices(true)
    })
    source.addEventListener('alert', () => {
      void loadNotices(true)
    })
    source.addEventListener('error', () => setConnected(false))

    return () => source.close()
  }, [])

  const value = useMemo<TorrentsState>(
    () => {
      const byHash: Record<string, TorrentInfo> = {}
      for (const torrent of torrents) byHash[torrent.infoHash] = torrent
      return {
        torrents,
        byHash,
        connected,
        notices,
        refresh: async () => {
          const { torrents: fresh } = await api.torrents()
          setTorrents(fresh)
        },
        markRead: async (id?: string) => {
          const { items } = await api.markNoticesRead(id)
          setNotices(items)
        },
        removeNotice: async (id: string) => {
          await api.removeNotice(id)
          setNotices((current) => current.filter((item) => item.id !== id))
        },
        clearNotices: async () => {
          await api.clearNotices()
          setNotices([])
        }
      }
    },
    [torrents, connected, notices]
  )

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
