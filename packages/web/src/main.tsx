import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TorrentsProvider } from './lib/torrents-context'
import { App } from './App'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* HashRouter: в Electron страница грузится с file://, где history API не работает. */}
      <HashRouter>
        <TorrentsProvider>
          <App />
        </TorrentsProvider>
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>
)
