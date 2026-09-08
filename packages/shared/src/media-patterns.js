// Разбор сезона/серии из имени файла или раздачи — общий набор шаблонов для клиента и сервера.

export function parseEpisode(text = '') {
  const source = String(text).replace(/\\/g, '/')
  const patterns = [
    /\b[Ss](\d{1,2})[.\-_ ]?[Ee](\d{1,3})\b/,
    /\b(\d{1,2})x(\d{2,3})\b/,
    /сезон[\s._-]*(\d{1,2})[\s._-]*(?:серия|эпизод|эп\.?)[\s._-]*(\d{1,3})/i
  ]
  for (const pattern of patterns) {
    const match = source.match(pattern)
    if (match) return { season: Number(match[1]), episode: Number(match[2]) }
  }
  const episodeOnly = source.match(/\b(?:episode|ep|эпизод|серия)[\s._-]*(\d{1,3})\b/i)
  if (episodeOnly) return { season: 1, episode: Number(episodeOnly[1]) }
  return { season: null, episode: null }
}

export function isJunkName(name = '') {
  return /(?:^|[\\/._\s-])(sample|trailer|отрывок|extra|extras|bonus|промо)(?:[\\/._\s-]|$)/i.test(name)
}
