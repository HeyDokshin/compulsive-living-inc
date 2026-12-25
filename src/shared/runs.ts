/** Maps of the island (a byte per cell) in saves: written as runs of equal cells (pure; trails and terrain keep theirs so). */

/** Run-length code for saves: [value, count, value, count…] as a compact string of base-36 pairs. */
export function encodeRuns(data: Uint8Array): string {
  const out: string[] = []
  let i = 0
  while (i < data.length) {
    const v = data[i]!
    let n = 1
    while (i + n < data.length && data[i + n] === v) n++
    out.push(v.toString(36) + ':' + n.toString(36))
    i += n
  }
  return out.join(',')
}

/** The bytes again; null if the text is not that many of them. */
export function decodeRuns(s: string, length: number): Uint8Array | null {
  const out = new Uint8Array(length)
  let i = 0
  if (s)
    for (const part of s.split(',')) {
      const [v, n] = part.split(':')
      const value = parseInt(v ?? '', 36)
      const count = parseInt(n ?? '', 36)
      if (!(value >= 0 && value <= 255) || !(count > 0) || i + count > length) return null
      out.fill(value, i, i + count)
      i += count
    }
  return i === length ? out : null
}
