import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TorrentsProvider } from './lib/torrents-context'
import { DeviceModeProvider } from './lib/device-mode'
import { ServerGate } from './components/ServerGate'
import { initBackButton } from './lib/native'
import { initSpatialNavigation } from './lib/spatial-nav'
import { App } from './App'
import './index.css'
import './adaptive.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
})

// Навигация пультом и аппаратная кнопка «Назад»: обе неактивны вне Android TV / APK.
initSpatialNavigation()
initBackButton()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* HashRouter: в Electron страница грузится с file://, где history API не работает. */}
      <HashRouter>
        <DeviceModeProvider>
          {/* В APK до выбора сервера запросы отправлять некуда. */}
          <ServerGate>
            <TorrentsProvider>
              <App />
            </TorrentsProvider>
          </ServerGate>
        </DeviceModeProvider>
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>
)
