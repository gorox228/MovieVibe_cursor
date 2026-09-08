import { Router } from 'express'
import {
  addTorrent,
  findTorrent,
  listTorrents,
  removeTorrent,
  serializeTorrent,
  selectOnly,
  pickMainFile,
  setPlaybackCursor
} from '../torrent/engine.js'
import { getConfig } from '../config.js'

export const router = Router()

router.get('/torrents', (_req, res) => {
  res.json({ torrents: listTorrents() })
})

router.post('/torrents', async (req, res) => {
  const { torrentId, torrentFile, meta } = req.body || {}
  const hasMagnet = torrentId && typeof torrentId === 'string'
  const hasFile = torrentFile && typeof torrentFile === 'string'
  if (!hasMagnet && !hasFile) {
    return res.status(400).json({ error: 'Нужно передать magnet-ссылку, infoHash, URL .torrent или файл раздачи' })
  }
  try {
    const payload = hasFile ? Buffer.from(String(torrentFile).replace(/^data:.*base64,/, ''), 'base64') : torrentId.trim()
    if (hasFile && (!payload.length || payload.length < 16)) {
      return res.status(400).json({ error: 'Файл .torrent пустой или повреждён' })
    }
    const torrent = await addTorrent(payload, { meta })
    const main = pickMainFile(torrent, meta || {})
    if (main) selectOnly(torrent, main.index)
    const serialized = serializeTorrent(torrent)
    const warning =
      serialized.length > 30 * 1e9
        ? `Раздача весит ${(serialized.length / 1e9).toFixed(0)} ГБ. Убедитесь, что на диске хватает места.`
        : null
    res.status(201).json({ torrent: serialized, warning })
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message, code: err.code || 'add_failed' })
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

router.post('/torrents/:infoHash/cursor', (req, res) => {
  const fileIndex = Number(req.body?.fileIndex)
  const torrent = setPlaybackCursor(req.params.infoHash, {
    fileIndex,
    position: Number(req.body?.position) || 0,
    duration: Number(req.body?.duration) || 0
  })
  if (!torrent) return res.status(404).json({ error: 'Раздача или файл не найдены' })
  res.json({ torrent })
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
