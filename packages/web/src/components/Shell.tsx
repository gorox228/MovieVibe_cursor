import { useState, type ReactNode } from 'react'
import { LeftSidebar } from './LeftSidebar'
import { RightSidebar, type QuickFilter } from './RightSidebar'
import { TopHeader } from './TopHeader'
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

export function Shell({ chrome, children }: ShellProps) {
  const [leftOpen, setLeftOpen] = useState(false)
  const [rightOpen, setRightOpen] = useState(false)
  const [density, setDensity] = useState<'dense' | 'cozy'>(chrome.density)
  const showFilters = chrome.showFilters !== false
  const effectiveDensity = density

  return (
    <div className={cx('app-shell', `density-${effectiveDensity}`, !showFilters && 'app-shell--no-right')}>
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
        <main className="app-shell__main">{children}</main>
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
    </div>
  )
}
