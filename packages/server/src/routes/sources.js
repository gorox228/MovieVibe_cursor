import { Router } from 'express'
import { describeSources, searchAll } from '../sources/index.js'

export const router = Router()

router.get('/sources', (_req, res) => {
  res.json({ sources: describeSources() })
})

router.get('/sources/search', async (req, res, next) => {
  const query = (req.query.query || '').toString().trim()
  const original = (req.query.original || '').toString().trim()
  const imdbId = (req.query.imdbId || '').toString().trim()
  if (!query && !original && !imdbId) return res.status(400).json({ error: 'Пустой поисковый запрос' })
  try {
    const year = req.query.year ? Number(req.query.year) : undefined
    const type = req.query.type === 'tv' ? 'tv' : 'movie'
    const { results, errors } = await searchAll({
      query: query || original,
      original: original || undefined,
      imdbId: imdbId || undefined,
      year,
      type
    })
    res.json({ results, errors })
  } catch (err) {
    next(err)
  }
})
