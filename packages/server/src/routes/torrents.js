import { Router } from 'express'
import {
  addTorrent,
  findTorrent,
  listTorrents,
  removeTorrent,
  serializeTorrent,
  selectOnly,
  pickMainFile
} from '../torrent/engine.js'
import { getConfig } from '../config.js'

export const router = Router()

router.get('/torrents', (_req, res) => {
  res.json({ torrents: listTorrents() })
})

router.post('/torrents', async (req, res) => {
  const { torrentId, meta } = req.body || {}
  if (!torrentId || typeof torrentId !== 'string') {
    return res.status(400).json({ error: 'Нужно передать magnet-ссылку, infoHash или URL .torrent' })
  }
  try {
    const torrent = await addTorrent(torrentId.trim(), { meta })
    const main = pickMainFile(torrent)
    if (main) selectOnly(torrent, main.index)
    res.status(201).json({ torrent: serializeTorrent(torrent) })
  } catch (err) {
    res.status(502).json({ error: err.message })
  }
})

router.get('/torrents/:infoHash', (req, res) => {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) return res.status(404).json({ error: 'Раздача не найдена' })
  res.json({ torrent: serializeTorrent(torrent) })
})

router.post('/torrents/:infoHash/select', (req, res) => {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) return res.status(404).json({ error: 'Раздача не найдена' })
  const index = Number(req.body?.fileIndex)
  if (!torrent.files[index]) return res.status(400).json({ error: 'Неверный индекс файла' })
  selectOnly(torrent, index)
  res.json({ torrent: serializeTorrent(torrent) })
})

router.post('/torrents/:infoHash/pause', (req, res) => {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) return res.status(404).json({ error: 'Раздача не найдена' })
  torrent.pause()
  res.json({ torrent: serializeTorrent(torrent) })
})

router.post('/torrents/:infoHash/resume', (req, res) => {
  const torrent = findTorrent(req.params.infoHash)
  if (!torrent) return res.status(404).json({ error: 'Раздача не найдена' })
  torrent.resume()
  res.json({ torrent: serializeTorrent(torrent) })
})

router.delete('/torrents/:infoHash', async (req, res) => {
  const deleteFiles =
    req.query.deleteFiles !== undefined
      ? req.query.deleteFiles === 'true'
      : getConfig().deleteFilesOnRemove
  await removeTorrent(req.params.infoHash, { deleteFiles })
  res.json({ ok: true })
})
