/// <reference types="node" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const API_TARGET = process.env.VITE_API_TARGET || 'http://127.0.0.1:7777'

/*
  В Android-сборке страница грузится с http://localhost, а сервер MovieVibe живёт
  на произвольном адресе в локальной сети, который пользователь вводит сам.
  Перечислить его в CSP заранее невозможно, поэтому для сетевых директив
  разрешаем любой http/https. script-src при этом остаётся жёстким.
*/
const MOBILE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: http: https:",
  "media-src 'self' data: blob: http: https:",
  "connect-src 'self' data: blob: http: https: ws: wss:",
  'frame-src https://www.youtube.com'
].join('; ')

function mobileCsp(): Plugin {
  return {
    name: 'movievibe-mobile-csp',
    transformIndexHtml(html) {
      return html.replace(
        /<meta http-equiv="Content-Security-Policy"[^>]*>/,
        `<meta http-equiv="Content-Security-Policy" content="${MOBILE_CSP}" />`
      )
    }
  }
}

// mode === 'mobile' включается скриптом build:mobile (vite build --mode mobile).
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'mobile' ? [mobileCsp()] : [])],
  // Приложение упаковывается в Electron и грузится с file://, поэтому пути относительные.
  base: './',
  server: {
    // Electron loads http://127.0.0.1:5173 — bind IPv4 explicitly (localhost may be ::1 only).
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
        // Видео и SSE не должны буферизоваться прокси.
        ws: false,
        configure: (proxy) => {
          proxy.on('proxyRes', (proxyRes) => {
            proxyRes.headers['x-accel-buffering'] = 'no'
          })
        }
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
}))
