/**
 * Blue noise: a square of thresholds 0…255 in which neighbours differ as much as they can, so what is cut by
 * it (a dither before 8 bits, a fade through a screen of holes) has no clumps and no visible pattern, and the
 * eye takes the grain for an even tone. Made by void-and-cluster (Ulichney, 1993): pixels are ranked by taking
 * them out of the tightest cluster and putting them into the largest void, on a torus, so the square tiles.
 * No three.js here, and no `Math.random`: the same seed gives the same square.
 */

/** How far a pixel is felt by its neighbours (pixels), and how far that is summed. */
const SIGMA = 1.5
const REACH = 4

export function blueNoise(size: number, seed = 1): Uint8Array {
  const n = size * size
  const kernel = new Float32Array((REACH * 2 + 1) ** 2)
  for (let dy = -REACH; dy <= REACH; dy++)
    for (let dx = -REACH; dx <= REACH; dx++) kernel[(dy + REACH) * (REACH * 2 + 1) + dx + REACH] = Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA))

  /** Which pixels are marked, and how crowded each pixel is by the marked ones. */
  const marked = new Uint8Array(n)
  const energy = new Float32Array(n)
  const put = (i: number, on: boolean) => {
    marked[i] = on ? 1 : 0
    const x = i % size
    const y = (i - x) / size
    const sign = on ? 1 : -1
    for (let dy = -REACH; dy <= REACH; dy++) {
      const row = ((y + dy + size * REACH) % size) * size
      for (let dx = -REACH; dx <= REACH; dx++) energy[row + ((x + dx + size * REACH) % size)]! += sign * kernel[(dy + REACH) * (REACH * 2 + 1) + dx + REACH]!
    }
  }
  /** The marked pixel in the tightest cluster, or the unmarked one in the largest void. */
  const find = (cluster: boolean): number => {
    let best = -1
    let at = cluster ? -Infinity : Infinity
    for (let i = 0; i < n; i++) {
      if (!!marked[i] !== cluster) continue
      const e = energy[i]!
      if (cluster ? e > at : e < at) {
        at = e
        best = i
      }
    }
    return best
  }

  // a tenth of the pixels at random, then evened out: the tightest moves to the largest void until that is itself
  let s = seed >>> 0 || 1
  const start = Math.max(1, Math.floor(n / 10))
  for (let made = 0; made < start;) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    const i = Math.floor((s / 4294967296) * n)
    if (marked[i]) continue
    put(i, true)
    made++
  }
  for (let guard = 0; guard < n * 4; guard++) {
    const c = find(true)
    put(c, false)
    const v = find(false)
    put(v, true)
    if (v === c) break
  }
  const first = marked.slice()

  const rank = new Int32Array(n)
  // the first pixels, last to first: out of the tightest cluster
  for (let count = start; count > 0;) {
    const c = find(true)
    put(c, false)
    rank[c] = --count
  }
  // up to half: into the largest void
  for (let i = 0; i < n; i++) if (first[i]) put(i, true)
  const half = Math.floor(n / 2)
  let count = start
  while (count < half) {
    const v = find(false)
    put(v, true)
    rank[v] = count++
  }
  // the rest: now the unmarked are the few, and the tightest cluster of those is filled first
  energy.fill(0)
  for (let i = 0; i < n; i++) marked[i] = marked[i] ? 0 : 1
  const few = marked.slice()
  marked.fill(0)
  for (let i = 0; i < n; i++) if (few[i]) put(i, true)
  while (count < n) {
    const c = find(true)
    put(c, false)
    rank[c] = count++
  }

  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = Math.floor((rank[i]! * 256) / n)
  return out
}
