import { spawn } from 'node:child_process'

export function ffmpegBin() {
  return process.env.FFMPEG_PATH || 'ffmpeg'
}

export function probeFfmpeg() {
  return new Promise((resolve) => {
    const child = spawn(ffmpegBin(), ['-version'], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout?.on('data', (chunk) => {
      out += chunk.toString()
    })
    child.on('error', () => resolve({ ok: false, version: null }))
    child.on('close', (code) => {
      const first = out.split('\n')[0]?.trim() || null
      resolve({ ok: code === 0, version: first })
    })
  })
}
