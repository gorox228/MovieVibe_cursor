import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { nativeDeviceInfo } from './native'

export type DeviceMode = 'tv' | 'mobile' | 'desktop'
export type DeviceModePreference = 'auto' | DeviceMode

export interface DeviceModeState {
  mode: DeviceMode
  isTV: boolean
  isMobile: boolean
  isDesktop: boolean
  /** Есть ли сенсорный ввод — на ТВ-боксе с мышью это false. */
  isTouch: boolean
  preference: DeviceModePreference
  setPreference: (value: DeviceModePreference) => void
}

const PREFERENCE_KEY = 'movievibe.device-mode'
const MOBILE_MAX_WIDTH = 860

function readPreference(): DeviceModePreference {
  try {
    const raw = window.localStorage.getItem(PREFERENCE_KEY)
    if (raw === 'tv' || raw === 'mobile' || raw === 'desktop' || raw === 'auto') return raw
  } catch {
    // Хранилище недоступно — остаёмся на автоопределении.
  }
  return 'auto'
}

function writePreference(value: DeviceModePreference) {
  try {
    if (value === 'auto') window.localStorage.removeItem(PREFERENCE_KEY)
    else window.localStorage.setItem(PREFERENCE_KEY, value)
  } catch {
    // Игнорируем: выбор не переживёт перезапуск.
  }
}

export function hasTouchInput(): boolean {
  return navigator.maxTouchPoints > 0 || 'ontouchstart' in window
}

/**
 * Синхронная эвристика для первого кадра: точный ответ приходит от нативного
 * слоя чуть позже (см. nativeDeviceInfo). WebView на Android TV не добавляет
 * "Mobile" в user-agent и не сообщает о тач-экране — этого хватает, чтобы не
 * мигать телефонной вёрсткой на телевизоре.
 */
function guessMode(): DeviceMode {
  const ua = navigator.userAgent
  const tvHints = /\b(TV|SmartTV|GoogleTV|Android TV|AFT[A-Z]{1,3}|BRAVIA|AQUAOS|HbbTV|NetCast|Web0S|Tizen)\b/i
  if (tvHints.test(ua)) return 'tv'

  const isAndroid = /Android/i.test(ua)
  if (isAndroid && !/Mobile/i.test(ua) && !hasTouchInput()) return 'tv'

  if (/Android|iPhone|iPod|iPad|Windows Phone/i.test(ua) || (hasTouchInput() && window.innerWidth <= MOBILE_MAX_WIDTH)) {
    return window.innerWidth <= MOBILE_MAX_WIDTH ? 'mobile' : 'desktop'
  }

  return 'desktop'
}

const Ctx = createContext<DeviceModeState | null>(null)

export function DeviceModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<DeviceModePreference>(readPreference)
  const [detected, setDetected] = useState<DeviceMode>(guessMode)
  const [isTouch, setIsTouch] = useState(hasTouchInput)

  // Нативный слой знает точно: UiModeManager + флаги leanback.
  useEffect(() => {
    let cancelled = false
    void nativeDeviceInfo().then((info) => {
      if (cancelled || !info) return
      setDetected(info.isTV ? 'tv' : 'mobile')
      setIsTouch(info.hasTouchscreen)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // В браузере поворот экрана и ресайз окна могут менять режим.
  useEffect(() => {
    const onResize = () => setDetected((prev) => (prev === 'tv' ? prev : guessMode()))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const mode = preference === 'auto' ? detected : preference

  // Стили и модуль D-Pad-навигации ориентируются на этот атрибут.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.device = mode
    root.dataset.pointer = isTouch ? 'touch' : 'pointer'
    return () => {
      delete root.dataset.device
      delete root.dataset.pointer
    }
  }, [mode, isTouch])

  const value = useMemo<DeviceModeState>(
    () => ({
      mode,
      isTV: mode === 'tv',
      isMobile: mode === 'mobile',
      isDesktop: mode === 'desktop',
      isTouch,
      preference,
      setPreference: (next: DeviceModePreference) => {
        writePreference(next)
        setPreferenceState(next)
      }
    }),
    [mode, isTouch, preference]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useDeviceMode(): DeviceModeState {
  const value = useContext(Ctx)
  if (value) return value

  // Заглушка для компонентов, отрисованных вне провайдера (например, в тестах).
  const mode = guessMode()
  return {
    mode,
    isTV: mode === 'tv',
    isMobile: mode === 'mobile',
    isDesktop: mode === 'desktop',
    isTouch: hasTouchInput(),
    preference: 'auto',
    setPreference: () => undefined
  }
}
