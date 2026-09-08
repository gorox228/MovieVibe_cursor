import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.movievibe.app',
  appName: 'MovieVibe',
  // Собранный фронтенд из packages/web переиспользуется как есть.
  webDir: '../web/dist',
  android: {
    // Сервер MovieVibe в локальной сети живёт на http://, а не https://.
    allowMixedContent: true,
    // Без этого нажатия D-Pad и медиа-кнопок пульта не доходят до WebView.
    captureInput: true,
    webContentsDebuggingEnabled: true
  },
  server: {
    // http://localhost вместо https://localhost: иначе запросы к http://192.168.x.x
    // считаются mixed content и блокируются WebView.
    androidScheme: 'http',
    cleartext: true
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 500,
      backgroundColor: '#07090f'
    }
  }
}

export default config
