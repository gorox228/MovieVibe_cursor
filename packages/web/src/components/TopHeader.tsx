interface TopHeaderProps {
  query: string
  onQueryChange: (value: string) => void
  onSubmitSearch: () => void
  onToggleLeft: () => void
  onToggleRight: () => void
}

export function TopHeader({
  query,
  onQueryChange,
  onSubmitSearch,
  onToggleLeft,
  onToggleRight
}: TopHeaderProps) {
  return (
    <header className="top-header">
      <div className="top-header__brand-block">
        <button
          type="button"
          className="icon-btn lg:hidden"
          onClick={onToggleLeft}
          aria-label="Открыть меню"
        >
          ☰
        </button>
        <a href="#/" className="brand" aria-label="MovieVibe — главная">
          <span className="brand__mark" aria-hidden />
          <span className="brand__name">MovieVibe</span>
        </a>
      </div>

      <form
        className="search-bar"
        onSubmit={(e) => {
          e.preventDefault()
          onSubmitSearch()
        }}
      >
        <span className="search-bar__icon" aria-hidden>
          ⌕
        </span>
        <input
          className="search-bar__input"
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="фильмы, сериалы, актёры"
          aria-label="Поиск"
        />
      </form>

      <div className="top-header__actions">
        <button
          type="button"
          className="icon-btn xl:hidden"
          onClick={onToggleRight}
          aria-label="Фильтры"
        >
          ⚙
        </button>
        <button type="button" className="login-btn">
          Войти
        </button>
      </div>
    </header>
  )
}
