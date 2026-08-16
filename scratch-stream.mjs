const API = 'http://127.0.0.1:7777/api'
const torrentId =
  'https://archive.org/download/NightOfTheLivingDeadTrailer/NightOfTheLivingDeadTrailer_archive.torrent'

const added = await (
  await fetch(`${API}/torrents`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ torrentId })
  })
).json()

const t = added.torrent
console.log('добавлено:', t.name, '| основной файл:', t.mainFileIndex, t.files[t.mainFileIndex]?.name)

const url = `${API}/stream/${t.infoHash}/${t.mainFileIndex}`

const head = await fetch(url, { headers: { Range: 'bytes=0-1023' } })
console.log('статус:', head.status)
console.log('Content-Range:', head.headers.get('content-range'))
console.log('Content-Type:', head.headers.get('content-type'))
console.log('Content-Length:', head.headers.get('content-length'))
const chunk = Buffer.from(await head.arrayBuffer())
console.log('получено байт:', chunk.length)
console.log('сигнатура mp4:', chunk.subarray(4, 12).toString('latin1'))

// Перемотка в середину файла: проверяем, что WebTorrent докачивает нужные куски по запросу.
const size = t.files[t.mainFileIndex].length
const middle = Math.floor(size / 2)
const started = Date.now()
const seek = await fetch(url, { headers: { Range: `bytes=${middle}-${middle + 65535}` } })
const seekChunk = Buffer.from(await seek.arrayBuffer())
console.log(
  `перемотка на ${middle}: статус ${seek.status}, байт ${seekChunk.length}, за ${Date.now() - started} мс`
)

await fetch(`${API}/torrents/${t.infoHash}?deleteFiles=true`, { method: 'DELETE' })
console.log('раздача удалена')
