import parseTorrent from 'parse-torrent'

const url = 'https://archive.org/download/NightOfTheLivingDeadTrailer/NightOfTheLivingDeadTrailer_archive.torrent'
const res = await fetch(url)
console.log('status', res.status, res.headers.get('content-type'), res.url)
const buf = Buffer.from(await res.arrayBuffer())
console.log('bytes', buf.length, JSON.stringify(buf.subarray(0, 60).toString('latin1')))
const t = await parseTorrent(buf)
console.log('keys:', Object.keys(t).join(','))
console.log('infoHash:', t.infoHash)
console.log('infoHashBuffer:', t.infoHashBuffer && t.infoHashBuffer.constructor.name)
console.log('files:', t.files?.length, t.files?.slice(0, 5).map((f) => f.name))
console.log('urlList:', t.urlList)
