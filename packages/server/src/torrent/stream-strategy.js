// Последовательная качка окна вокруг курсора: сначала заголовок файла и ближайшие куски,
// остальное — фоном. Так поток стартует за секунды, а не после полной загрузки.

const HEADER_PIECES = 2
const CRITICAL_BYTES = 4 * 1024 * 1024
const AHEAD_BYTES = 16 * 1024 * 1024
const READY_BYTES = 2 * 1024 * 1024

function pieceIndexForByte(torrent, file, byteOffset) {
  const abs = file.offset + Math.max(0, Math.min(byteOffset, Math.max(file.length - 1, 0)))
  const index = Math.floor(abs / torrent.pieceLength)
  return Math.min(file._endPiece, Math.max(file._startPiece, index))
}

export function selectForPlayback(torrent, file, { byteOffset = 0 } = {}) {
  if (!torrent?.pieces?.length || !file) return

  if (torrent.pieces.length > 0) {
    torrent.deselect(0, torrent.pieces.length - 1)
  }
  for (const item of torrent.files) item.deselect()

  // Весь файл выбран, strategy=sequential тянет от начала выделения.
  file.select(1)

  const playPiece = pieceIndexForByte(torrent, file, byteOffset)
  const criticalSpan = Math.max(1, Math.ceil(CRITICAL_BYTES / torrent.pieceLength))
  const aheadSpan = Math.max(criticalSpan, Math.ceil(AHEAD_BYTES / torrent.pieceLength))
  const criticalEnd = Math.min(file._endPiece, playPiece + criticalSpan - 1)
  const aheadEnd = Math.min(file._endPiece, playPiece + aheadSpan - 1)

  torrent.select(playPiece, aheadEnd, 10)
  torrent.critical(playPiece, criticalEnd)

  if (playPiece > file._startPiece) {
    const headerEnd = Math.min(file._endPiece, file._startPiece + HEADER_PIECES - 1)
    torrent.critical(file._startPiece, headerEnd)
    torrent.select(file._startPiece, headerEnd, 12)
  }
}

function consecutiveBuffered(torrent, file, byteOffset = 0) {
  if (!torrent?.bitfield || !file || !file.length) return 0
  const { pieceLength, lastPieceLength, pieces, bitfield } = torrent
  const start = pieceIndexForByte(torrent, file, byteOffset)
  let bytes = 0

  for (let index = start; index <= file._endPiece; index += 1) {
    if (!bitfield.get(index)) break
    const len = index === pieces.length - 1 ? lastPieceLength : pieceLength
    bytes += len
  }

  if (start === file._startPiece) {
    const skip = file.offset % pieceLength
    bytes = Math.max(0, bytes - skip)
  }

  return Math.min(bytes, Math.max(0, file.length - byteOffset))
}

export function bufferSnapshot(torrent, file, byteOffset = 0) {
  const ahead = consecutiveBuffered(torrent, file, byteOffset)
  return {
    fileIndex: torrent.files.indexOf(file),
    byteOffset,
    bufferAhead: ahead,
    bufferReady: ahead >= READY_BYTES || (file.length > 0 && ahead >= file.length),
    readyBytes: READY_BYTES
  }
}
