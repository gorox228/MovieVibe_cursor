import { cx } from '../lib/format'

export type QuickFilter = 'all' | 'favorites' | 'subs' | 'watched' | 'recommended'

const QUICK: { id: QuickFilter; label: string }[] = [
  { id: 'all', label: 'Все фильмы' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'subs', label: 'Подписки' },
  { id: 'watched', label: 'Смотрел' },
  { id: 'recommended', label: 'Рекомендации' }
]

const DROPDOWNS = [
  { key: 'genre', label: 'Жанры', options: ['Все жанры', 'Боевик', 'Драма', 'Комедия', 'Фантастика'] },
  { key: 'country', label: 'Страны', options: ['Все страны', 'США', 'Россия', 'Великобритания', 'Франция'] },
  { key: 'year', label: 'Год', options: ['Любой год', '2024', '2023', '2022', '2020–2021', 'до 2020'] },
  { key: 'rating', label: 'Рейтинг', options: ['Любой', 'от 7.0', 'от 8.0', 'от 9.0'] },
  { key: 'quality', label: 'Качество', options: ['Любое', 'HD', 'Full HD', '4K'] }
] as const

interface RightSidebarProps {
  open: boolean
  onClose: () => void
  quick: QuickFilter
  onQuickChange: (value: QuickFilter) => void
  filters: Record<string, string>
  onFilterChange: (key: string, value: string) => void
  sort: string
  onSortChange: (value: string) => void
}

export function RightSidebar({
  open,
  onClose,
  quick,
  onQuickChange,
  filters,
  onFilterChange,
  sort,
  onSortChange
}: RightSidebarProps) {
  return (
    <>
      <div
        className={cx('sidebar-scrim sidebar-scrim--right', open && 'is-open')}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside className={cx('right-sidebar', open && 'is-open')}>
        <div className="right-sidebar__head">
          <h2 className="right-sidebar__title">Каталог</h2>
          <button type="button" className="icon-btn xl:hidden" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <nav className="quick-filters" aria-label="Быстрые фильтры">
          {QUICK.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx('quick-filter', quick === item.id && 'is-active')}
              onClick={() => onQuickChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="filter-stack">
          {DROPDOWNS.map((field) => (
            <label key={field.key} className="filter-field">
              <span className="filter-field__label">{field.label}</span>
              <select
                className="filter-field__select"
                value={filters[field.key] ?? field.options[0]}
                onChange={(e) => onFilterChange(field.key, e.target.value)}
              >
                {field.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          ))}

          <label className="filter-field">
            <span className="filter-field__label">Сортировка</span>
            <select
              className="filter-field__select"
              value={sort}
              onChange={(e) => onSortChange(e.target.value)}
            >
              <option value="popular">По популярности</option>
              <option value="rating">По рейтингу</option>
              <option value="year">По году</option>
              <option value="title">По названию</option>
            </select>
          </label>
        </div>
      </aside>
    </>
  )
}
