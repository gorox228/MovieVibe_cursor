import { NavLink } from 'react-router-dom'
import { cx } from '../lib/format'
import { useTorrents } from '../lib/torrents-context'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'

const MAIN_NAV = [
  { to: '/', label: 'Фильмы', end: true },
  { to: '/series', label: 'Сериалы' },
  { to: '/cartoons', label: 'Мультфильмы' },
  { to: '/tv', label: 'ТВ' },
  { to: '/kids', label: 'Детям' }
] as const

const UTILITY_NAV = [
  { to: '/downloads', label: 'Загрузки' },
  { to: '/notifications', label: 'Уведомления' },
  { to: '/settings', label: 'Настройки' }
] as const

interface LeftSidebarProps {
  open: boolean
  onClose: () => void
  density: 'dense' | 'cozy'
  onDensityChange: (value: 'dense' | 'cozy') => void
}

export function LeftSidebar({ open, onClose, density, onDensityChange }: LeftSidebarProps) {
  const { torrents, notices } = useTorrents()
  const configQuery = useQuery({ queryKey: ['config'], queryFn: api.config })
  const hasTmdb = Boolean(configQuery.data?.config.hasTmdbKey)
  const downloadCount = torrents.length
  const noticeCount = notices.filter((item) => item.kind === 'error' && !item.read).length
  return (
    <>
      <div
        className={cx('sidebar-scrim', open && 'is-open')}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside className={cx('left-sidebar', open && 'is-open')}>
        <nav className="left-sidebar__nav" aria-label="Разделы">
          {MAIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) => cx('nav-item', isActive && 'is-active')}
              onClick={onClose}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <nav className="left-sidebar__utility" aria-label="Сервис">
          {UTILITY_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => cx('nav-item nav-item--muted', isActive && 'is-active')}
              onClick={onClose}
            >
              {item.label}
              {item.to === '/downloads' && downloadCount > 0 ? (
                <span className="nav-item__badge">{downloadCount}</span>
              ) : null}
              {item.to === '/notifications' && noticeCount > 0 ? (
                <span className="nav-item__badge">{noticeCount}</span>
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="left-sidebar__premium">
          <div className="premium-avatar" aria-hidden>
            MV
          </div>
          <div className="premium-copy">
            <strong>MovieVibe</strong>
            <span>{hasTmdb ? 'Каталог TMDB' : 'Каталог · нет ключа TMDB'}</span>
          </div>
        </div>

        <div className="left-sidebar__toggles" role="group" aria-label="Плотность сетки">
          <button
            type="button"
            className={cx('layout-toggle', density === 'dense' && 'is-active')}
            onClick={() => onDensityChange('dense')}
            title="Плотная сетка"
          >
            ▦
          </button>
          <button
            type="button"
            className={cx('layout-toggle', density === 'cozy' && 'is-active')}
            onClick={() => onDensityChange('cozy')}
            title="Крупная сетка"
          >
            ▢
          </button>
        </div>
      </aside>
    </>
  )
}
