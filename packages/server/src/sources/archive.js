import { parseRelease } from './parse.js'

const SEARCH = 'https://archive.org/advancedsearch.php'

// Archive.org раздаёт .torrent для любого элемента коллекции — это легальный источник
// фильмов, перешедших в общественное достояние.
export const archiveSource = {
  id: 'archive',
  name: 'Internet Archive',
  description: 'Фильмы в общественном достоянии с archive.org',
  requiresConfig: false,

  async search({ query, year, signal }) {
    if (!query) return []

    const q = [`title:(${JSON.stringify(query)})`, 'mediatype:(movies)', year ? `year:(${year})` : null]
      .filter(Boolean)
      .join(' AND ')

    const url = new URL(SEARCH)
    url.searchParams.set('q', q)
    url.searchParams.set('rows', '25')
    url.searchParams.set('page', '1')
    url.searchParams.set('output', 'json')
    for (const field of ['identifier', 'title', 'year', 'item_size', 'downloads', 'format']) {
      url.searchParams.append('fl[]', field)
    }

    const response = await fetch(url, { signal, headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`archive.org ответил ${response.status}`)
    const data = await response.json()

    return (data.response?.docs || [])
      .filter((doc) => doc.identifier)
      .map((doc) => {
        const title = Array.isArray(doc.title) ? doc.title[0] : doc.title || doc.identifier
        return {
          id: `archive:${doc.identifier}`,
          source: 'archive',
          sourceName: 'Internet Archive',
          title,
          torrentId: `https://archive.org/download/${doc.identifier}/${doc.identifier}_archive.torrent`,
          size: Number(doc.item_size) || null,
          // У archive.org нет пиров в привычном смысле: сидирует сам архив.
          seeders: null,
          leechers: null,
          downloads: Number(doc.downloads) || 0,
          year: Number(doc.year) || null,
          publishedAt: null,
          ...parseRelease(title)
        }
      })
  }
}
