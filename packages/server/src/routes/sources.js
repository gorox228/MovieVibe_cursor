import { Router } from 'express'
import { describeSources, searchAll } from '../sources/index.js'

export const router = Router()

router.get('/sources', (_req, res) => {
  res.json({ sources: describeSources() })
})

router.get('/sources/search', async (req, res, next) => {
  const query = (req.query.query || '').toString().trim()
  if (!query) return res.status(400).json({ error: 'Пустой поисковый запрос' })
  try {
    const { results, errors } = await searchAll({
      query,
      year: req.query.year ? Number(req.query.year) : undefined,
      type: req.query.type === 'tv' ? 'tv' : 'movie'
    })
    res.json({ results, errors })
  } catch (err) {
    next(err)
  }
})
