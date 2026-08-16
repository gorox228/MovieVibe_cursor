// Русские субтитры часто лежат в cp1251 без BOM, поэтому кодировку определяем сами.
function decode(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8')
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer.subarray(2))
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('windows-1251').decode(buffer)
  }
}

function normalizeTimestamp(value) {
  const trimmed = value.trim().replace(',', '.')
  // VTT требует часы, а SRT иногда пишет m:ss.mmm
  const parts = trimmed.split(':')
  if (parts.length === 2) return `00:${trimmed}`
  return trimmed
}

function srtToVtt(text) {
  const body = text
    .replace(/\r\n/g, '\n')
    .replace(/^\uFEFF/, '')
    .replace(
      /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/g,
      (_, from, to) => `${normalizeTimestamp(from)} --> ${normalizeTimestamp(to)}`
    )
  return `WEBVTT\n\n${body.trim()}\n`
}

function assTime(value) {
  const [h, m, rest] = value.trim().split(':')
  const [s, cs = '00'] = rest.split('.')
  return `${String(h).padStart(2, '0')}:${m}:${s}.${cs.padEnd(3, '0')}`
}

function assToVtt(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const formatLine = lines.find((l) => l.trim().toLowerCase().startsWith('format:') && l.includes('Start'))
  const fields = formatLine
    ? formatLine.split(':')[1].split(',').map((f) => f.trim().toLowerCase())
    : ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']

  const startIdx = fields.indexOf('start')
  const endIdx = fields.indexOf('end')
  const textIdx = fields.indexOf('text')

  const cues = []
  for (const line of lines) {
    if (!line.trim().toLowerCase().startsWith('dialogue:')) continue
    const values = line.slice(line.indexOf(':') + 1).split(',')
    const start = values[startIdx]
    const end = values[endIdx]
    // текст может содержать запятые, поэтому склеиваем хвост обратно
    const payload = values.slice(textIdx).join(',')
    if (!start || !end) continue
    const clean = payload
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N|\\n/gi, '\n')
      .trim()
    if (!clean) continue
    cues.push(`${assTime(start)} --> ${assTime(end)}\n${clean}`)
  }
  return `WEBVTT\n\n${cues.join('\n\n')}\n`
}

export function toVtt(buffer, extension) {
  const text = decode(buffer)
  if (extension === '.vtt') return text.startsWith('WEBVTT') ? text : `WEBVTT\n\n${text}`
  if (extension === '.ass' || extension === '.ssa') return assToVtt(text)
  return srtToVtt(text)
}
