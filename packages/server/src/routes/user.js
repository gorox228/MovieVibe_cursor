import { Router } from 'express'
import { library, history, notices, metrics, subscriptions } from '../store.js'
import { getConfig, updateConfig, publicConfig } from '../config.js'
import { applyLimits } from '../torrent/engine.js'
import { ensureDownloadDir } from '../paths.js'
import { detectJackett, probeJackett } from '../sources/detect-jackett.js'
import { probeRutor } from '../sources/rutor.js'
import { tmdbFetch } from '../tmdb-net.js'
import { clearTmdbCache } from './catalog.js'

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

router.get('/notices', (_req, res) => res.json({ items: notices.list() }))

router.post('/notices/read', (req, res) => {
  notices.markRead(req.body?.id)
  res.json({ items: notices.list() })
})

router.delete('/notices/:id', (req, res) => {
  notices.remove(req.params.id)
  res.json({ ok: true })
})

router.delete('/notices', (_req, res) => {
  notices.clear()
  res.json({ ok: true })
})

router.get('/subscriptions', (_req, res) => res.json({ items: subscriptions.list() }))

router.post('/subscriptions', (req, res) => {
  const item = req.body
  if (!item?.id || !item?.type) return res.status(400).json({ error: 'Нужны поля id и type' })
  res.status(201).json({
    item: subscriptions.add({
      id: item.id,
      type: item.type,
      title: item.title,
      poster: item.poster ?? null,
      year: item.year ?? null,
      addedAt: Date.now(),
      lastNotified: item.lastNotified || null
    })
  })
})

router.delete('/subscriptions/:id', (req, res) => {
  subscriptions.remove(req.params.id)
  res.json({ ok: true })
})

router.get('/metrics', (_req, res) => {
  const items = metrics.list()
  const totals = {}
  for (const item of items) {
    totals[item.name] = (totals[item.name] || 0) + 1
  }
  res.json({
    enabled: Boolean(getConfig().metricsEnabled),
    totals,
    items: items.slice(0, 40)
  })
})

router.post('/metrics', (req, res) => {
  const name = String(req.body?.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Нужно имя события' })
  const allowedAlways = name === 'install'
  if (!getConfig().metricsEnabled && !allowedAlways) return res.json({ ok: false, skipped: true })
  const extra = req.body?.extra && typeof req.body.extra === 'object' ? req.body.extra : {}
  const entry = metrics.add({
    name,
    extra: {
      ttff_ms: extra.ttff_ms,
      reason: extra.reason,
      peers: extra.peers
    },
    at: Date.now()
  })
  res.status(201).json({ item: entry })
})

router.get('/config', (_req, res) => res.json({ config: publicConfig() }))

router.put('/config', (req, res) => {
  const patch = { ...req.body }

  // Замаскированный ключ пришёл обратно без изменений — не затираем настоящий.
  if (patch.sources?.jackett?.apiKey === '********') delete patch.sources.jackett.apiKey
  if (patch.tmdbApiKey === '') delete patch.tmdbApiKey

  if (patch.downloadDir) {
    try {
      patch.downloadDir = ensureDownloadDir(patch.downloadDir)
    } catch (err) {
      return res.status(400).json({ error: `Недоступная папка загрузок: ${err.message}` })
    }
  }

  updateConfig(patch)
  if (patch.tmdbApiKey) clearTmdbCache()
  applyLimits()
  res.json({ config: publicConfig() })
})

router.post('/config/test-tmdb', async (req, res) => {
  const key = req.body?.apiKey || getConfig().tmdbApiKey
  if (!key) return res.status(400).json({ ok: false, error: 'Ключ не задан' })
  try {
    const response = await tmdbFetch(`https://api.themoviedb.org/3/configuration?api_key=${key}`)
    if (!response.ok) return res.json({ ok: false, error: `TMDB ответил ${response.status}` })
    res.json({ ok: true })
  } catch (err) {
    res.json({ ok: false, error: err.message })
  }
})

router.post('/config/test-jackett', async (req, res) => {
  const stored = getConfig().sources.jackett
  const url = req.body?.url || stored.url
  const apiKey =
    req.body?.apiKey && req.body.apiKey !== '********' ? req.body.apiKey : stored.apiKey
  res.json(await probeJackett({ url, apiKey }))
})

router.post('/config/test-rutor', async (req, res) => {
  const stored = getConfig().sources.rutor
  const url = req.body?.url || stored?.url
  res.json(await probeRutor(url))
})

router.post('/config/detect-jackett', (_req, res) => {
  const found = detectJackett()
  if (!found) {
    return res.json({
      ok: false,
      error:
        'Jackett не найден. Установите его (winget install Jackett.Jackett), откройте http://127.0.0.1:9117 и добавьте индексеры.'
    })
  }
  updateConfig({
    sources: {
      jackett: {
        ...getConfig().sources.jackett,
        enabled: true,
        url: found.url,
        apiKey: found.apiKey
      }
    }
  })
  res.json({
    ok: true,
    source: found.source,
    url: found.url,
    config: publicConfig()
  })
})
