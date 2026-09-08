// Пространственная навигация для пульта Android TV.
//
// Работает поверх обычного DOM-фокуса и геометрии элементов, поэтому не требует
// оборачивать каждую карточку и кнопку в специальный компонент: достаточно, чтобы
// элемент был кликабельным (<a>, <button>, input) или имел tabindex.
//
// Контейнер с атрибутом data-spatial-nav="off" забирает стрелки себе — так плеер
// использует Left/Right для перемотки, а не для перемещения фокуса.

export type SpatialDirection = 'up' | 'down' | 'left' | 'right'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ')

const KEY_TO_DIRECTION: Record<string, SpatialDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right'
}

/** Насколько сильнее штрафуется смещение поперёк направления движения. */
const CROSS_AXIS_PENALTY = 3
/** Допуск в пикселях: соседние элементы часто имеют общую границу. */
const EDGE_TOLERANCE = 8

function isTvMode(): boolean {
  return document.documentElement.dataset.device === 'tv'
}

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('inert') || element.closest('[inert]')) return false
  if (element.closest('[aria-hidden="true"]')) return false

  const rect = element.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return false

  // Элементы за пределами вьюпорта допустимы (их прокрутят), а вот скрытые — нет.
  const style = window.getComputedStyle(element)
  return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0'
}

function collectCandidates(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible)
}

/**
 * Стоимость перехода к кандидату. null — кандидат не в ту сторону.
 * Чем меньше значение, тем «естественнее» переход.
 */
function transitionCost(from: DOMRect, to: DOMRect, direction: SpatialDirection): number | null {
  const horizontal = direction === 'left' || direction === 'right'

  let forward: number
  if (direction === 'right') forward = to.left - from.right
  else if (direction === 'left') forward = from.left - to.right
  else if (direction === 'down') forward = to.top - from.bottom
  else forward = from.top - to.bottom

  if (forward < -EDGE_TOLERANCE) return null

  // Центр кандидата обязан быть впереди, иначе фокус «залипает» на перекрывающих блоках.
  const fromCenter = horizontal ? from.left + from.width / 2 : from.top + from.height / 2
  const toCenter = horizontal ? to.left + to.width / 2 : to.top + to.height / 2
  if (direction === 'right' || direction === 'down') {
    if (toCenter <= fromCenter) return null
  } else if (toCenter >= fromCenter) {
    return null
  }

  const fromStart = horizontal ? from.top : from.left
  const fromEnd = horizontal ? from.bottom : from.right
  const toStart = horizontal ? to.top : to.left
  const toEnd = horizontal ? to.bottom : to.right

  const overlap = Math.min(fromEnd, toEnd) - Math.max(fromStart, toStart)
  const crossAxisGap =
    overlap > 0 ? 0 : Math.min(Math.abs(toStart - fromEnd), Math.abs(fromStart - toEnd))

  return Math.max(forward, 0) + crossAxisGap * CROSS_AXIS_PENALTY
}

function focusElement(element: HTMLElement) {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

/** Прямоугольник, от которого считаем движение, когда ничего не сфокусировано. */
function originRect(direction: SpatialDirection): DOMRect {
  const atStart = direction === 'down' || direction === 'right'
  const x = atStart ? 0 : window.innerWidth
  const y = atStart ? 0 : window.innerHeight
  return new DOMRect(x, y, 0, 0)
}

/**
 * Перемещает фокус в заданном направлении.
 * Возвращает true, если фокус действительно сместился.
 */
export function moveFocus(direction: SpatialDirection, root: ParentNode = document): boolean {
  const active = document.activeElement
  const current = active instanceof HTMLElement && active !== document.body ? active : null
  const currentRect = current ? current.getBoundingClientRect() : originRect(direction)

  let best: HTMLElement | null = null
  let bestCost = Number.POSITIVE_INFINITY

  for (const candidate of collectCandidates(root)) {
    if (candidate === current) continue
    const cost = transitionCost(currentRect, candidate.getBoundingClientRect(), direction)
    if (cost === null || cost >= bestCost) continue
    best = candidate
    bestCost = cost
  }

  if (!best) return false
  focusElement(best)
  return true
}

/** Ставит фокус на первый подходящий элемент внутри контейнера. */
export function focusFirstIn(root: ParentNode = document): boolean {
  const [first] = collectCandidates(root)
  if (!first) return false
  focusElement(first)
  return true
}

function shouldIgnore(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return true

  const target = event.target
  if (!(target instanceof HTMLElement)) return false

  // Внутри полей ввода стрелки двигают каретку и меняют значение.
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLSelectElement) return true
  if (target.isContentEditable) return true

  // Плеер и другие «захватывающие» области обрабатывают стрелки сами.
  return Boolean(target.closest('[data-spatial-nav="off"]'))
}

function onKeyDown(event: KeyboardEvent) {
  if (!isTvMode()) return

  const direction = KEY_TO_DIRECTION[event.key]
  if (!direction || shouldIgnore(event)) return

  if (moveFocus(direction)) event.preventDefault()
}

/** Подключает глобальную навигацию пультом. Возвращает функцию отписки. */
export function initSpatialNavigation(): () => void {
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
