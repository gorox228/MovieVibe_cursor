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

const DUB_STUDIOS = [
  [/\blost[\s._-]?films?\b/i, 'LostFilm'],
  [/\bnew[\s._-]?studio\b/i, 'NewStudio'],
  [/\bbaibako\b/i, 'BaibaKo'],
  [/\bkuraj[\s._-]?bambey|\bkuraj\b/i, 'Kuraj-Bambey'],
  [/\btv[\s._-]?shows?\b/i, 'TVShows'],
  [/\bcold[\s._-]?films?\b/i, 'ColdFilm'],
  [/\balex[\s._-]?films?\b/i, 'AlexFilm'],
  [/\bjaskier\b/i, 'Jaskier'],
  [/\bhd[\s._-]?rezka\b/i, 'HDrezka'],
  [/\bmegogo\b/i, 'MEGOGO'],
  [/\bitunes\b/i, 'iTunes'],
  [/\bnetflix\b/i, 'Netflix'],
  [/\bidea[\s._-]?films?\b/i, 'IdeaFilm'],
  [/\bsound[\s._-]?films?\b/i, 'SoundFilm'],
  [/\bnova[\s._-]?media|\bnm[\s._-]?studio\b/i, 'Novamedia'],
  [/\boctopus\b/i, 'Octopus'],
  [/\bkubik[\s._-]?v[\s._-]?kubike|\bkubik\b/i, 'Kubik'],
  [/\bsoft[\s._-]?box\b/i, 'SoftBox'],
  [/\bviruse?[\s._-]?project\b/i, 'ViruseProject'],
  [/\bhot[\s._-]?corn\b/i, 'HotCorn'],
  [/\bkerob\b/i, 'Kerob'],
  [/\bleo[\s._-]?transfer\b/i, 'Leo Transfer'],
  [/\bglory[\s._-]?film\b/i, 'GloryFilm'],
  [/\bневафильм|nevafilm/i, 'Невафильм'],
  [/\bпифагор|pythagor/i, 'Пифагор'],
  [/\bкупикод|kupikod/i, 'КупиКод'],
  [/\bсыендук|syenduk/i, 'Сыендук'],
  [/\bams\b/i, 'AMS'],
  [/\bfiliza\b/i, 'Filiza']
]

const DUB_TYPES = [
  [/\b(official\s*)?dub(?:le|bing)?\b|\bдубляж\b|\bдублирован/i, 'Дубляж'],
  [/\bмво\b|\bmvo\b|многоголос/i, 'Многоголосый'],
  [/\bдвo\b|\bdvo\b|двухголос|двуголос/i, 'Двухголосый'],
  [/\bavo\b|авторск/i, 'Авторский'],
  [/\bline\b|одноголос|закадр/i, 'Закадр'],
  [/\b(original|оригинал)\b/i, 'Оригинал'],
  [/\bukr|украин/i, 'Украинский'],
  [/\b(rus|russian|рус(?:ский)?|лицензи)/i, 'Русский'],
  [/\b(eng|english|англ)/i, 'Английский'],
  [/\bmulti(?:audio)?\b|dual.?audio|мультиязыч|несколько дорожек/i, 'Мультизвук']
]

function firstMatch(patterns, title) {
  for (const [pattern, label] of patterns) {
    if (pattern.test(title)) return label
  }
  return null
}

const QUALITY_RANK = { '4320p': 6, '2160p': 5, '1080p': 4, '1080i': 3, '720p': 2, '480p': 1, '360p': 0 }

export function parseDub(title = '') {
  const studio = firstMatch(DUB_STUDIOS, title)
  const kind = firstMatch(DUB_TYPES, title)
  const dubLabel = studio || kind || null
  if (!dubLabel) return { dubKey: null, dubLabel: null }
  return {
    dubKey: dubLabel.toLowerCase(),
    dubLabel
  }
}

export function parseRelease(title = '') {
  const quality = firstMatch(QUALITY_PATTERNS, title)
  const dub = parseDub(title)
  const hasRussian =
    /[а-яё]/i.test(title) ||
    /\b(rus|russian|многоголос|дублирован|дубляж|укр|line|перевод|lostfilm|newstudio|baibako|kuraj|tvshows|coldfilm|alexfilm)\b/i.test(
      title
    )
  return {
    quality,
    qualityRank: quality ? QUALITY_RANK[quality] ?? -1 : -1,
    releaseType: firstMatch(SOURCE_PATTERNS, title),
    codec: firstMatch(CODEC_PATTERNS, title),
    hdr: /\b(hdr10\+?|hdr|dolby ?vision|dv)\b/i.test(title),
    is3d: /\b3d\b/i.test(title),
    hasRussian,
    dubKey: dub.dubKey || (hasRussian ? 'русский' : null),
    dubLabel: dub.dubLabel || (hasRussian ? 'Русский' : null)
  }
}
