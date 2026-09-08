// Оценка как в Zona: живые пиры важнее «красивого» 4K, H.264 стартует без ffmpeg,
// CAM/TS почти всегда отбрасываем, русский звук чуть поднимаем.

const QUALITY_SCORE = {
  '1080p': 40,
  '1080i': 28,
  '720p': 34,
  '2160p': 16,
  '4320p': 8,
  '480p': 12,
  '360p': 4
}

export function scoreRelease(item, preferredQuality) {
  const seeds = Math.max(Number(item.seeders) || 0, 0)
  let score = Math.log2(seeds + 1) * 12

  score += QUALITY_SCORE[item.quality] ?? 6
  if (preferredQuality && item.quality === preferredQuality) score += 22
  if (item.releaseType === 'CAM') score -= 60
  if (item.is3d) score -= 22
  if (item.hasRussian) score += 14
  if (item.codec === 'H.264') score += 10
  if (item.codec === 'HEVC' || item.codec === 'AV1') score -= 4
  if (item.releaseType === 'WEB-DL' || item.releaseType === 'BDRip' || item.releaseType === 'Remux') {
    score += 6
  }

  const gb = item.size ? item.size / 1e9 : 0
  if (gb >= 1.2 && gb <= 10) score += 10
  else if (gb > 20) score -= 18
  else if (gb > 35) score -= 28

  if (item.source === 'rutor' && seeds > 0) score += 6
  return score
}

export function sortByScore(results, preferredQuality) {
  return [...results].sort(
    (a, b) => scoreRelease(b, preferredQuality) - scoreRelease(a, preferredQuality)
  )
}
