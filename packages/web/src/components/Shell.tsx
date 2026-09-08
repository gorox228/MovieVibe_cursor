import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { BottomNav } from './BottomNav'
import { LeftSidebar } from './LeftSidebar'
import { RightSidebar, type QuickFilter } from './RightSidebar'
import { TopHeader } from './TopHeader'
import { useDeviceMode } from '../lib/device-mode'
import { focusFirstIn } from '../lib/spatial-nav'
import { cx } from '../lib/format'
import type { CatalogGenre } from '../lib/genres'

export interface CatalogChromeState {
  query: string
  setQuery: (value: string) => void
  submitSearch: () => void
  density: 'dense' | 'cozy'
  quick: QuickFilter
  setQuick: (value: QuickFilter) => void
  filters: Record<string, string>
  setFilter: (key: string, value: string) => void
  sort: string
  setSort: (value: string) => void
  showFilters?: boolean
  selectedGenres?: CatalogGenre[]
  excludedGenres?: CatalogGenre[]
  genreMatchAny?: boolean
  foundCount?: number
  onGenreToggle?: (slug: string) => void
  onGenreExclude?: (slug: string) => void
  onGenreReset?: () => void
  onGenreMatchAnyChange?: (value: boolean) => void
}

interface ShellProps {
  chrome: CatalogChromeState
  children: ReactNode
}

/** Контент подгружается асинхронно, поэтому пробуем поймать фокус несколько раз. */
const TV_FOCUS_ATTEMPTS = [150, 500, 1200]

export function Shell({ chrome, children }: ShellProps) {
  const [leftOpen, setLeftOpen] = useState(false)
  const [rightOpen, setRightOpen] = useState(false)
  const [density, setDensity] = useState<'dense' | 'cozy'>(chrome.density)
  const showFilters = chrome.showFilters !== false
  const effectiveDensity = density

  const { isTV, isMobile } = useDeviceMode()
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)

  // Без стартового фокуса пульт на ТВ ничего не двигает: стрелкам не от чего отталкиваться.
  useEffect(() => {
    if (!isTV) return
    const timers = TV_FOCUS_ATTEMPTS.map((delay) =>
      window.setTimeout(() => {
        const active = document.activeElement
        if (active && active !== document.body) return
        if (mainRef.current) focusFirstIn(mainRef.current)
      }, delay)
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [isTV, pathname])

  // Ящики нужны только на телефоне: на ТВ боковая панель раскрывается по фокусу.
  useEffect(() => {
    if (!isTV) return
    setLeftOpen(false)
    setRightOpen(false)
  }, [isTV])

  return (
    <div
      className={cx(
        'app-shell',
        `density-${effectiveDensity}`,
        !showFilters && 'app-shell--no-right',
        isTV && 'app-shell--tv',
        isMobile && 'app-shell--mobile'
      )}
    >
      <TopHeader
        query={chrome.query}
        onQueryChange={chrome.setQuery}
        onSubmitSearch={chrome.submitSearch}
        onToggleLeft={() => setLeftOpen(true)}
        onToggleRight={showFilters ? () => setRightOpen(true) : undefined}
      />
      <div className="app-shell__body">
        <LeftSidebar
          open={leftOpen}
          onClose={() => setLeftOpen(false)}
          density={effectiveDensity}
          onDensityChange={setDensity}
        />
        <main className="app-shell__main" ref={mainRef}>
          {children}
        </main>
        {showFilters ? (
          <RightSidebar
            open={rightOpen}
            onClose={() => setRightOpen(false)}
            quick={chrome.quick}
            onQuickChange={chrome.setQuick}
            filters={chrome.filters}
            onFilterChange={chrome.setFilter}
            sort={chrome.sort}
            onSortChange={chrome.setSort}
            selectedGenres={chrome.selectedGenres}
            excludedGenres={chrome.excludedGenres}
            genreMatchAny={chrome.genreMatchAny}
            foundCount={chrome.foundCount}
            onGenreToggle={chrome.onGenreToggle}
            onGenreExclude={chrome.onGenreExclude}
            onGenreReset={chrome.onGenreReset}
            onGenreMatchAnyChange={chrome.onGenreMatchAnyChange}
          />
        ) : null}
      </div>
      {isMobile ? <BottomNav /> : null}
    </div>
  )
}
