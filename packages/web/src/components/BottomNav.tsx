import { NavLink } from 'react-router-dom'
import { cx } from '../lib/format'
import { useTorrents } from '../lib/torrents-context'

const ITEMS = [
  { to: '/', label: 'Фильмы', end: true, icon: '▶' },
  { to: '/series', label: 'Сериалы', icon: '▤' },
  { to: '/kids', label: 'Детям', icon: '☺' },
  { to: '/downloads', label: 'Загрузки', icon: '↓' },
  { to: '/settings', label: 'Ещё', icon: '⋯' }
] as const

/** Нижняя панель навигации: только для телефонов, на ТВ и десктопе не рендерится. */
export function BottomNav() {
  const { torrents } = useTorrents()
  const downloadCount = torrents.length

  return (
    <nav className="bottom-nav" aria-label="Основная навигация">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={'end' in item ? item.end : false}
          className={({ isActive }) => cx('bottom-nav__item', isActive && 'is-active')}
        >
          <span className="bottom-nav__icon" aria-hidden>
            {item.icon}
            {item.to === '/downloads' && downloadCount > 0 ? (
              <span className="bottom-nav__badge">{downloadCount}</span>
            ) : null}
          </span>
          <span className="bottom-nav__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
