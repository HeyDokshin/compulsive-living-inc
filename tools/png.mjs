/** PNG files as plain pixels and back: only what the browser and these tools write (8 bits, RGB or RGBA, not interlaced), and how far apart two are. */
import { crc32, deflateSync, inflateSync } from 'node:zlib'

const MARK = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

/** @typedef {{ width: number, height: number, data: Uint8Array }} Picture `data` is RGBA, the top row first. */

/** @param {Buffer} file @returns {Picture} */
export function readPng(file) {
  if (!file.subarray(0, 8).equals(MARK)) throw new Error('not a PNG file')
  /** @type {Buffer[]} */
  const parts = []
  let width = 0
  let height = 0
  let channels = 0
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at)
    const kind = file.toString('latin1', at + 4, at + 8)
    const body = file.subarray(at + 8, at + 8 + size)
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      channels = body[9] === 2 ? 3 : body[9] === 6 ? 4 : 0
      if (body[8] !== 8 || !channels || body[12]) throw new Error(`a PNG of another kind: ${body[8]} bits, colour ${body[9]}, interlaced ${body[12]}`)
    } else if (kind === 'IDAT') parts.push(body)
    at += size + 12
  }
  const raw = inflateSync(Buffer.concat(parts))
  const line = width * channels
  const data = new Uint8Array(width * height * 4)
  let above = new Uint8Array(line)
  let row = new Uint8Array(line)
  for (let y = 0; y < height; y++) {
    const from = y * (line + 1)
    const filter = raw[from]
    for (let i = 0; i < line; i++) {
      const a = i < channels ? 0 : (row[i - channels] ?? 0)
      const b = above[i] ?? 0
      const c = i < channels ? 0 : (above[i - channels] ?? 0)
      let guess = 0
      if (filter === 1) guess = a
      else if (filter === 2) guess = b
      else if (filter === 3) guess = (a + b) >> 1
      else if (filter === 4) {
        const pa = Math.abs(b - c)
        const pb = Math.abs(a - c)
        const pc = Math.abs(a + b - 2 * c)
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      row[i] = (raw[from + 1 + i] ?? 0) + guess
    }
    for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 4
      for (let k = 0; k < 3; k++) data[to + k] = row[x * channels + k] ?? 0
      data[to + 3] = channels === 4 ? (row[x * 4 + 3] ?? 0) : 255
    }
    ;[above, row] = [row, above]
  }
  return { width, height, data }
}

/** @param {Picture} picture */
export function writePng({ width, height, data }) {
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  /** @param {string} kind @param {Buffer} body */
  const chunk = (kind, body) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length, 0)
    out.write(kind, 4, 'latin1')
    body.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([MARK, chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** A point is far off from here on. */
const FAR = 8
/** How much brighter the picture of the difference is than the difference. */
export const LOUD = 8

/**
 * Two pictures of one size: the numbers, and the difference as a picture.
 * @param {Picture} a
 * @param {Picture} b
 * @returns {{ mean: number, max: number, far: number, picture: Picture | null, size?: string }}
 */
export function compare(a, b) {
  if (a.width !== b.width || a.height !== b.height)
    return { size: `${a.width}×${a.height} and ${b.width}×${b.height}`, mean: 255, max: 255, far: 1, picture: null }
  const points = a.width * a.height
  const data = new Uint8Array(points * 4)
  let sum = 0
  let max = 0
  let far = 0
  for (let i = 0; i < data.length; i += 4) {
    let most = 0
    for (let k = 0; k < 3; k++) {
      const d = Math.abs((a.data[i + k] ?? 0) - (b.data[i + k] ?? 0))
      sum += d
      if (d > most) most = d
      data[i + k] = Math.min(255, d * LOUD)
    }
    data[i + 3] = 255
    if (most > max) max = most
    if (most > FAR) far++
  }
  return { mean: sum / (points * 3), max, far: far / points, picture: { width: a.width, height: a.height, data } }
}
