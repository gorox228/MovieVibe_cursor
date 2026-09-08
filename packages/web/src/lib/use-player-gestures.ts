import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * Сенсорные жесты плеера для телефонов:
 *  - вертикальный свайп по левой трети — яркость;
 *  - вертикальный свайп по правой трети — громкость;
 *  - горизонтальный свайп — перемотка;
 *  - двойной тап слева/справа — перемотка на фиксированный шаг;
 *  - одиночный тап — показать/скрыть оверлей управления.
 */

export interface GestureFeedback {
  kind: 'volume' | 'brightness' | 'seek'
  label: string
  /** 0..1 для шкалы; для перемотки — прогресс относительно ролика. */
  value: number
}

export interface PlayerGestureOptions {
  enabled: boolean
  targetRef: RefObject<HTMLElement | null>
  /** Абсолютная перемотка выполняется вызывающим кодом. */
  seekBy: (seconds: number) => void
  doubleTapSeconds?: number
  volume: number
  setVolume: (value: number) => void
  brightness: number
  setBrightness: (value: number) => void
  onTap: () => void
  /** Области, где жесты мешают: панель управления, шапка и т.п. */
  ignoreSelector?: string
}

const TAP_MAX_MS = 260
const TAP_MAX_MOVE = 12
const DOUBLE_TAP_MS = 320
const DRAG_THRESHOLD = 14
/** Полная высота экрана = полный диапазон громкости/яркости. */
const DRAG_RANGE_FACTOR = 1
/** Полная ширина экрана = 180 секунд перемотки. */
const SWIPE_SEEK_SECONDS = 180
const FEEDBACK_HIDE_MS = 900

type DragAxis = 'none' | 'vertical' | 'horizontal'

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

export function usePlayerGestures(options: PlayerGestureOptions): GestureFeedback | null {
  const {
    enabled,
    targetRef,
    seekBy,
    doubleTapSeconds = 10,
    volume,
    setVolume,
    brightness,
    setBrightness,
    onTap,
    ignoreSelector
  } = options

  const [feedback, setFeedback] = useState<GestureFeedback | null>(null)

  // Значения в ref, чтобы обработчики не переподписывались на каждое изменение
  // громкости и не теряли состояние прямо посреди свайпа.
  const latest = useRef({ seekBy, setVolume, setBrightness, onTap, volume, brightness, doubleTapSeconds })
  latest.current = { seekBy, setVolume, setBrightness, onTap, volume, brightness, doubleTapSeconds }

  const hideTimer = useRef<number | null>(null)

  useEffect(() => {
    const element = targetRef.current
    if (!enabled || !element) return

    const gesture = {
      active: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      startTime: 0,
      startVolume: 0,
      startBrightness: 1,
      axis: 'none' as DragAxis,
      zone: 'middle' as 'left' | 'middle' | 'right',
      seekAccum: 0
    }
    let lastTapAt = 0

    const showFeedback = (next: GestureFeedback) => {
      setFeedback(next)
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
      hideTimer.current = window.setTimeout(() => setFeedback(null), FEEDBACK_HIDE_MS)
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || gesture.active) return
      // Нажатия по кнопкам плеера не должны считаться жестами по видео.
      if (ignoreSelector && event.target instanceof Element && event.target.closest(ignoreSelector)) return

      const rect = element.getBoundingClientRect()
      const relativeX = (event.clientX - rect.left) / rect.width

      // Захват указателя: палец может уйти за пределы элемента прямо посреди свайпа.
      try {
        element.setPointerCapture(event.pointerId)
      } catch {
        // Некоторые WebView не дают захват — тогда жест просто оборвётся по краю.
      }

      gesture.active = true
      gesture.pointerId = event.pointerId
      gesture.startX = event.clientX
      gesture.startY = event.clientY
      gesture.startTime = event.timeStamp
      gesture.startVolume = latest.current.volume
      gesture.startBrightness = latest.current.brightness
      gesture.axis = 'none'
      gesture.seekAccum = 0
      gesture.zone = relativeX < 0.33 ? 'left' : relativeX > 0.67 ? 'right' : 'middle'
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!gesture.active || event.pointerId !== gesture.pointerId) return

      const dx = event.clientX - gesture.startX
      const dy = event.clientY - gesture.startY

      if (gesture.axis === 'none') {
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return
        gesture.axis = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
      }

      const rect = element.getBoundingClientRect()

      if (gesture.axis === 'horizontal') {
        gesture.seekAccum = (dx / rect.width) * SWIPE_SEEK_SECONDS
        const rounded = Math.round(gesture.seekAccum)
        showFeedback({
          kind: 'seek',
          label: `${rounded >= 0 ? '+' : '−'}${Math.abs(rounded)} с`,
          value: clamp01(0.5 + dx / rect.width / 2)
        })
        return
      }

      // Вверх — больше, поэтому знак инвертирован.
      const delta = (-dy / (rect.height * DRAG_RANGE_FACTOR)) * 1

      if (gesture.zone === 'left') {
        const next = clamp01(gesture.startBrightness + delta)
        latest.current.setBrightness(next)
        showFeedback({ kind: 'brightness', label: `Яркость ${Math.round(next * 100)}%`, value: next })
      } else {
        const next = clamp01(gesture.startVolume + delta)
        latest.current.setVolume(next)
        showFeedback({ kind: 'volume', label: `Громкость ${Math.round(next * 100)}%`, value: next })
      }
    }

    const finish = (event: PointerEvent) => {
      if (!gesture.active || event.pointerId !== gesture.pointerId) return
      gesture.active = false
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)

      if (gesture.axis === 'horizontal') {
        const seconds = Math.round(gesture.seekAccum)
        if (seconds) latest.current.seekBy(seconds)
        return
      }
      if (gesture.axis === 'vertical') return

      const moved = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY)
      const elapsed = event.timeStamp - gesture.startTime
      if (moved > TAP_MAX_MOVE || elapsed > TAP_MAX_MS) return

      const now = event.timeStamp
      if (now - lastTapAt < DOUBLE_TAP_MS && gesture.zone !== 'middle') {
        lastTapAt = 0
        const step = gesture.zone === 'left' ? -latest.current.doubleTapSeconds : latest.current.doubleTapSeconds
        latest.current.seekBy(step)
        showFeedback({
          kind: 'seek',
          label: `${step > 0 ? '+' : '−'}${Math.abs(step)} с`,
          value: gesture.zone === 'left' ? 0 : 1
        })
        return
      }

      lastTapAt = now
      latest.current.onTap()
    }

    const onPointerCancel = (event: PointerEvent) => {
      if (event.pointerId !== gesture.pointerId) return
      gesture.active = false
    }

    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', finish)
    element.addEventListener('pointercancel', onPointerCancel)

    return () => {
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', finish)
      element.removeEventListener('pointercancel', onPointerCancel)
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [enabled, targetRef, ignoreSelector])

  useEffect(() => {
    if (!enabled) setFeedback(null)
  }, [enabled])

  return feedback
}
