const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 }

const minLevel = LEVELS[String(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info

function write(level, message, extra) {
  if (LEVELS[level] < minLevel) return
  const line = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(extra && typeof extra === 'object' ? extra : extra ? { extra } : {})
  }
  const text = JSON.stringify(line)
  if (level === 'error') console.error(text)
  else if (level === 'warn') console.warn(text)
  else console.log(text)
}

export const log = {
  debug: (message, extra) => write('debug', message, extra),
  info: (message, extra) => write('info', message, extra),
  warn: (message, extra) => write('warn', message, extra),
  error: (message, extra) => write('error', message, extra)
}
