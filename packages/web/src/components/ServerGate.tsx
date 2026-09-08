import { useState, type ReactNode } from 'react'
import { isNativeApp } from '../lib/native'
import { needsServerSetup } from '../lib/server-connection'
import { ServerPicker } from './ServerPicker'

/**
 * В браузере и в Electron страницу отдаёт сам сервер MovieVibe, поэтому спрашивать
 * адрес не нужно. В APK при первом запуске показываем экран подключения — иначе
 * все запросы уйдут в http://localhost, где ничего нет.
 */
export function ServerGate({ children }: { children: ReactNode }) {
  const [setupRequired] = useState(() => isNativeApp() && needsServerSetup())
  if (setupRequired) return <ServerPicker standalone />
  return <>{children}</>
}
