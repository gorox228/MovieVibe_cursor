import { Navigate, Route, Routes } from 'react-router-dom'
import { CatalogPage } from './pages/CatalogPage'
import { SettingsPage } from './pages/SettingsPage'
import { DownloadsPage } from './pages/DownloadsPage'
import { PlayerPage } from './pages/PlayerPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { TitlePage } from './pages/TitlePage'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<CatalogPage mediaType="movie" title="Фильмы" />} />
      <Route path="/series" element={<CatalogPage mediaType="tv" title="Сериалы" />} />
      <Route
        path="/cartoons"
        element={<CatalogPage mediaType="all" title="Мультфильмы" genre="16" />}
      />
      <Route path="/tv" element={<CatalogPage mediaType="tv" title="ТВ" kind="now" />} />
      <Route path="/kids" element={<CatalogPage mediaType="all" title="Детям" genre="16|10751" />} />
      <Route path="/title/:type/:id" element={<TitlePage />} />
      <Route path="/downloads" element={<DownloadsPage />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/watch/:infoHash" element={<PlayerPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
