/// <reference types="node" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const API_TARGET = process.env.VITE_API_TARGET || 'http://127.0.0.1:7777'

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
})
