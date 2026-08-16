import WebTorrent from 'webtorrent'

const client = new WebTorrent()
client.on('error', (e) => console.log('client error:', e.message))

const magnet =
  'magnet:?xt=urn:btih:6ab794ae5513b704fb73ff2f7f874e346a337c5b&dn=NightOfTheLivingDeadTrailer&tr=http%3A%2F%2Fbt1.archive.org%3A6969%2Fannounce&tr=http%3A%2F%2Fbt2.archive.org%3A6969%2Fannounce'

const t = client.add(magnet, { path: './scratch-dl', deselect: true })
t.on('error', (e) => console.log('torrent error:', e.message))
t.on('infoHash', () => console.log('infoHash event ok:', t.infoHash))
t.on('metadata', () => console.log('metadata ok'))
t.on('ready', () => {
  console.log('READY', t.name, t.files.length)
  client.destroy(() => process.exit(0))
})

setTimeout(() => {
  console.log('timeout, peers:', t.numPeers)
  client.destroy(() => process.exit(1))
}, 45000)
