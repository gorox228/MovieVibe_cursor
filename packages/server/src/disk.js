import fs from 'node:fs'

export function diskUsage(dir) {
  try {
    const stats = fs.statfsSync(dir)
    const block = Number(stats.bsize)
    return {
      path: dir,
      free: Number(stats.bavail) * block,
      total: Number(stats.blocks) * block
    }
  } catch (err) {
    return { path: dir, free: null, total: null, error: err.message }
  }
}
