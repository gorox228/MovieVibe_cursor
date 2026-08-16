import fs from 'node:fs'
import { Router } from 'express'
import { library, history } from '../store.js'
import { getConfig, updateConfig, publicConfig } from '../config.js'
import { applyLimits } from '../torrent/engine.js'

export const router = Router()

router.get('/library', (_req, res) => res.json({ items: library.list() }))

router.post('/library', (req, res) => {
  const item = req.body
  if (!item?.id || !item?.type) return res.status(400).json({ error: 'Нужны поля id и type' })
  res.status(201).json({ item: library.add({ ...item, addedAt: Date.now() }) })
})

router.delete('/library/:id', (req, res) => {
  library.remove(req.params.id)
  res.json({ ok: true })
})

router.get('/history', (_req, res) => res.json({ items: history.list() }))

router.get('/history/:key', (req, res) => res.json({ item: history.get(req.params.key) }))

router.put('/history/:key', (req, res) => {
  const { position, duration, ...rest } = req.body || {}
  res.json({
    item: history.save({
      key: req.params.key,
      position: Number(position) || 0,
      duration: Number(duration) || 0,
      ...rest
    })
  })
})

router.delete('/history/:key', (req, res) => {
  history.remove(req.params.key)
  res.json({ ok: true })
})

router.get('/config', (_req, res) => res.json({ config: publicConfig() }))

router.put('/config', (req, res) => {
  const patch = { ...req.body }

  // Замаскированный ключ пришёл обратно без изменений — не затираем настоящий.
  if (patch.sources?.jackett?.apiKey === '********') delete patch.sources.jackett.apiKey
  if (patch.tmdbApiKey === '') delete patch.tmdbApiKey

  if (patch.downloadDir) {
    try {
      fs.mkdirSync(patch.downloadDir, { recursive: true })
    } catch (err) {
      return res.status(400).json({ error: `Недоступная папка загрузок: ${err.message}` })
    }
  }

  updateConfig(patch)
  applyLimits()
  res.json({ config: publicConfig() })
})

router.post('/config/test-tmdb', async (req, res) => {
  const key = req.body?.apiKey || getConfig().tmdbApiKey
  if (!key) return res.status(400).json({ ok: false, error: 'Ключ не задан' })
  try {
    const response = await fetch(`https://api.themoviedb.org/3/configuration?api_key=${key}`)
    if (!response.ok) return res.json({ ok: false, error: `TMDB ответил ${response.status}` })
    res.json({ ok: true })
  } catch (err) {
    res.json({ ok: false, error: err.message })
  }
})
