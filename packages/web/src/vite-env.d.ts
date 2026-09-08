/// <reference types="vite/client" />

interface MovieVibeDesktop {
  notify: (title: string, body: string) => void
  selectDownloadDir?: (currentPath?: string) => Promise<string | null>
}

interface Window {
  movievibeDesktop?: MovieVibeDesktop
  MOVIEVIBE_API?: string
}
