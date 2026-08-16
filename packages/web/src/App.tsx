import { Navigate, Route, Routes } from 'react-router-dom'
import { CatalogPage, PlaceholderPage } from './pages/CatalogPage'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<CatalogPage mediaType="movie" title="Фильмы" />} />
      <Route path="/series" element={<CatalogPage mediaType="tv" title="Сериалы" />} />
      <Route
        path="/cartoons"
        element={<CatalogPage mediaType="movie" title="Мультфильмы" />}
      />
      <Route path="/tv" element={<CatalogPage mediaType="tv" title="ТВ" />} />
      <Route path="/kids" element={<CatalogPage mediaType="all" title="Детям" />} />
      <Route
        path="/downloads"
        element={
          <PlaceholderPage
            title="Загрузки"
            note="Раздел загрузок — заглушка интерфейса. Торрент-клиент сюда не подключён."
          />
        }
      />
      <Route
        path="/notifications"
        element={
          <PlaceholderPage title="Уведомления" note="Пока пусто — здесь будут системные сообщения." />
        }
      />
      <Route
        path="/settings"
        element={
          <PlaceholderPage
            title="Настройки"
            note="Настройки приложения откроются здесь. Каталог работает на демо-данных без ключа TMDB."
          />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
