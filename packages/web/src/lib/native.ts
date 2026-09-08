// Мост к нативной оболочке Capacitor. В браузере и в Electron все функции
// деградируют до безопасных заглушек, поэтому модуль можно импортировать где угодно.
import { Capacitor, registerPlugin } from '@capacitor/core'

export interface NativeDeviceInfo {
  isTV: boolean
  hasTouchscreen: boolean
  lanIp: string | null
}

interface MovieVibeNativePlugin {
  getDeviceInfo(): Promise<NativeDeviceInfo>
}

const MovieVibeNative = registerPlugin<MovieVibeNativePlugin>('MovieVibeNative')

export const isNativeApp = () => Capacitor.isNativePlatform()

export const nativePlatform = () => Capacitor.getPlatform()

let deviceInfoPromise: Promise<NativeDeviceInfo | null> | null = null

/** Возвращает данные от нативного слоя один раз за сессию, либо null вне APK. */
export function nativeDeviceInfo(): Promise<NativeDeviceInfo | null> {
  if (!isNativeApp()) return Promise.resolve(null)
  if (!deviceInfoPromise) {
    deviceInfoPromise = MovieVibeNative.getDeviceInfo().catch(() => null)
  }
  return deviceInfoPromise
}

/* ------------------------------------------------------------------ */
/* Аппаратная кнопка «Назад» (пульт ТВ и системная кнопка Android)      */
/* ------------------------------------------------------------------ */

type BackHandler = () => boolean

// Стек обработчиков: последний зарегистрированный получает событие первым и
// может «съесть» его, вернув true (так плеер прячет оверлей вместо выхода).
const backHandlers: BackHandler[] = []
let backListenerAttached = false

function runBackHandlers(): boolean {
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    try {
      if (backHandlers[i]()) return true
    } catch {
      // Ошибка в одном обработчике не должна ломать всю цепочку.
    }
  }
  return false
}

async function attachBackListener() {
  if (backListenerAttached || !isNativeApp()) return
  backListenerAttached = true
  const { App } = await import('@capacitor/app')
  await App.addListener('backButton', ({ canGoBack }) => {
    if (runBackHandlers()) return
    if (canGoBack || window.history.length > 1) window.history.back()
    else void App.exitApp()
  })
}

export function registerBackHandler(handler: BackHandler): () => void {
  backHandlers.push(handler)
  void attachBackListener()
  return () => {
    const index = backHandlers.indexOf(handler)
    if (index >= 0) backHandlers.splice(index, 1)
  }
}

/** Подключает обработчик по умолчанию (история → выход). Вызывается один раз при старте. */
export function initBackButton() {
  void attachBackListener()
}

/* ------------------------------------------------------------------ */
/* Экран не должен гаснуть во время воспроизведения                     */
/* ------------------------------------------------------------------ */

type WakeLockSentinel = { release: () => Promise<void> }

let webWakeLock: WakeLockSentinel | null = null

export async function keepScreenOn(): Promise<void> {
  if (isNativeApp()) {
    try {
      const { KeepAwake } = await import('@capacitor-community/keep-awake')
      await KeepAwake.keepAwake()
      return
    } catch {
      // Плагин недоступен — пробуем веб-API ниже.
    }
  }

  const wakeLock = (navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> }
  }).wakeLock
  if (!wakeLock || webWakeLock) return
  try {
    webWakeLock = await wakeLock.request('screen')
  } catch {
    // Браузер отказал (нет жеста пользователя или вкладка неактивна) — не критично.
  }
}

export async function allowScreenSleep(): Promise<void> {
  if (isNativeApp()) {
    try {
      const { KeepAwake } = await import('@capacitor-community/keep-awake')
      await KeepAwake.allowSleep()
    } catch {
      // Игнорируем: экран погаснет сам по системному таймауту.
    }
  }

  if (webWakeLock) {
    const lock = webWakeLock
    webWakeLock = null
    await lock.release().catch(() => undefined)
  }
}
