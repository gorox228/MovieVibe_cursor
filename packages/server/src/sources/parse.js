const QUALITY_PATTERNS = [
  [/\b(4320p|8k)\b/i, '4320p'],
  [/\b(2160p|4k|uhd)\b/i, '2160p'],
  [/\b1080p\b/i, '1080p'],
  [/\b1080i\b/i, '1080i'],
  [/\b720p\b/i, '720p'],
  [/\b480p\b/i, '480p'],
  [/\b360p\b/i, '360p']
]

const SOURCE_PATTERNS = [
  [/\b(remux)\b/i, 'Remux'],
  [/\b(bd ?rip|bluray|blu-ray|bdremux)\b/i, 'BDRip'],
  [/\b(web-?dl|webdl)\b/i, 'WEB-DL'],
  [/\b(web-?rip)\b/i, 'WEBRip'],
  [/\b(hdtv)\b/i, 'HDTV'],
  [/\b(dvdrip|dvd-?9|dvd-?5)\b/i, 'DVDRip'],
  [/\b(cam|ts|tc|telesync)\b/i, 'CAM']
]

const CODEC_PATTERNS = [
  [/\b(av1)\b/i, 'AV1'],
  [/\b(x265|h\.?265|hevc)\b/i, 'HEVC'],
  [/\b(x264|h\.?264|avc)\b/i, 'H.264'],
  [/\b(xvid|divx)\b/i, 'XviD']
]

function firstMatch(patterns, title) {
  for (const [pattern, label] of patterns) {
    if (pattern.test(title)) return label
  }
  return null
}

const QUALITY_RANK = { '4320p': 6, '2160p': 5, '1080p': 4, '1080i': 3, '720p': 2, '480p': 1, '360p': 0 }

export function parseRelease(title = '') {
  const quality = firstMatch(QUALITY_PATTERNS, title)
  return {
    quality,
    qualityRank: quality ? QUALITY_RANK[quality] ?? -1 : -1,
    releaseType: firstMatch(SOURCE_PATTERNS, title),
    codec: firstMatch(CODEC_PATTERNS, title),
    hdr: /\b(hdr10\+?|hdr|dolby ?vision|dv)\b/i.test(title),
    is3d: /\b3d\b/i.test(title),
    hasRussian: /\b(rus|russian|многоголос|дублирован|дубляж|укр|line|перевод)\b/i.test(title)
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes < 0) return null
  const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`
}
