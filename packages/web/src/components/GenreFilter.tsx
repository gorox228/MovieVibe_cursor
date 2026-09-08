import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/format'
import { GENRE_COLUMNS, genreButtonLabel, type CatalogGenre } from '../lib/genres'

interface GenreFilterProps {
  selected: CatalogGenre[]
  excluded: CatalogGenre[]
  matchAny: boolean
  foundCount?: number
  onToggle: (slug: string) => void
  onExclude: (slug: string) => void
  onReset: () => void
  onMatchAnyChange: (value: boolean) => void
}

const PANEL_WIDTH = 640
const CARET = 8
const VIEW_PAD = 10

function BanIcon() {
  return (
    <svg className="genre-popover__ban-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.3 11.7 11.7 4.3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function GenreFilter({
  selected,
  excluded,
  matchAny,
  foundCount,
  onToggle,
  onExclude,
  onReset,
  onMatchAnyChange
}: GenreFilterProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: 0, top: 0, caret: 24, width: PANEL_WIDTH })

  const selectedSlugs = new Set(selected.map((item) => item.slug))
  const excludedSlugs = new Set(excluded.map((item) => item.slug))
  const label = genreButtonLabel(selected, excluded)
  const hasFilter = selected.length > 0 || excluded.length > 0

  useLayoutEffect(() => {
    if (!open) return

    const place = () => {
      const trigger = triggerRef.current
      if (!trigger) return
      const rect = trigger.getBoundingClientRect()
      const width = Math.min(PANEL_WIDTH, Math.max(320, window.innerWidth - VIEW_PAD * 2))
      let left = rect.left - width - CARET - 6
      if (left < VIEW_PAD) left = VIEW_PAD

      const panelH = panelRef.current?.offsetHeight || 360
      let top = rect.top + rect.height / 2 - panelH / 2
      top = Math.max(VIEW_PAD, Math.min(top, window.innerHeight - panelH - VIEW_PAD))
      const caret = Math.max(16, Math.min(panelH - 28, rect.top + rect.height / 2 - top - CARET))
      setPos({ left, top, caret, width })
    }

    place()
    const frame = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, selected.length, excluded.length, foundCount, matchAny])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      const node = event.target as Node
      if (triggerRef.current?.contains(node) || panelRef.current?.contains(node)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const foundLabel =
    foundCount == null ? '…' : foundCount.toLocaleString('ru-RU')

  return (
    <div className="filter-field genre-filter">
      <span className="filter-field__label">Жанры</span>
      <button
        ref={triggerRef}
        type="button"
        className={cx('genre-filter__trigger', open && 'is-open', hasFilter && 'is-active')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className="genre-popover"
              role="dialog"
              aria-label="Жанры"
              style={{
                left: pos.left,
                top: pos.top,
                width: pos.width,
                ['--genre-caret' as string]: `${pos.caret}px`
              }}
            >
              <nav className="genre-popover__grid">
                {GENRE_COLUMNS.map((column, columnIndex) => (
                  <div key={columnIndex} className="genre-popover__col">
                    {column.map((group, groupIndex) => (
                      <div key={groupIndex} className="genre-popover__group">
                        {group.map((item) => {
                          const included = selectedSlugs.has(item.slug)
                          const banned = excludedSlugs.has(item.slug)
                          return (
                            <div
                              key={item.slug}
                              className={cx(
                                'genre-popover__row',
                                included && 'is-included',
                                banned && 'is-excluded'
                              )}
                            >
                              <button
                                type="button"
                                className="genre-popover__add"
                                aria-label={`Добавить жанр ${item.label}`}
                                aria-pressed={included}
                                onClick={() => onToggle(item.slug)}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                className="genre-popover__name"
                                aria-pressed={included}
                                onClick={() => onToggle(item.slug)}
                              >
                                {item.label}
                              </button>
                              <button
                                type="button"
                                className="genre-popover__ban"
                                aria-label={`Исключить жанр ${item.label}`}
                                aria-pressed={banned}
                                onClick={() => onExclude(item.slug)}
                              >
                                <BanIcon />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                ))}
              </nav>
              <div className="genre-popover__footer">
                <span className="genre-popover__found">Найдено : {foundLabel}</span>
                <button type="button" className="genre-popover__reset" onClick={onReset}>
                  Сбросить
                </button>
                <label className="genre-popover__any">
                  <input
                    type="checkbox"
                    checked={matchAny}
                    onChange={(event) => onMatchAnyChange(event.target.checked)}
                  />
                  Хотя бы с одним из выбранных жанров
                </label>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
