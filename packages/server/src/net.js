import os from 'node:os'
import { isLoopbackHost } from './auth.js'

export function lanAddresses() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      const family = net.family === 4 || net.family === 'IPv4'
      if (family && !net.internal) out.push(net.address)
    }
  }
  return out
}

export function printBindInfo(host, port) {
  console.log(`[movievibe] сервер запущен на http://${host}:${port}`)
  if (isLoopbackHost(host)) return
  const ips = lanAddresses()
  if (!ips.length) return
  console.log('[movievibe] доступ по сети:')
  for (const ip of ips) console.log(`  http://${ip}:${port}`)
}
