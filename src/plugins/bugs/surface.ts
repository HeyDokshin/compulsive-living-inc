/** What insects sit on, read off the drawn thing: how thick a trunk or a rock is all round, how high a flower is (pure). */
import type { Solid } from '@sdk'

/** How far from its middle a thing's side is, by the way round it (24 of them) and the height. */
export interface Girth {
  low: number
  high: number
  rows: number
  /** Blocks from the middle, row after row; as thick as this on the whole. */
  r: Float32Array
  mean: number
}
const WAYS = 24
const TURN = Math.PI * 2
/** So many times as thick as the rest is something else. */
const ODD = 1.7

/**
 * Cut the thing across at `rows` heights and measure from its middle outwards: the bark is the first thing met there
 * (branches are further out), a rock's side the last. Null where there is nothing at these heights.
 */
export function girthOf({ position: p, index }: Solid, low: number, high: number, rows: number, met: 'first' | 'last'): Girth | null {
  const r = new Float32Array(WAYS * rows).fill(met === 'first' ? Infinity : 0)
  const step = rows > 1 ? (high - low) / (rows - 1) : 1
  const cut = [0, 0, 0, 0]
  for (let t = 0; t < index.length; t += 3) {
    const [ya0, yb0, yc0] = [p[index[t]! * 3 + 1]!, p[index[t + 1]! * 3 + 1]!, p[index[t + 2]! * 3 + 1]!]
    const least = Math.min(ya0, yb0, yc0)
    const most = Math.max(ya0, yb0, yc0)
    // (nearly all of a tree is its crown)
    if (least > high || most < low) continue
    const c = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3]
    for (let row = Math.max(0, Math.ceil((least - low) / step)); row < rows && low + row * step <= most; row++) {
      const y = low + row * step
      // where the cut goes through the triangle: from (x0, z0) to (x1, z1)
      let n = 0
      for (let k = 0; k < 3 && n < 4; k++) {
        const a = c[k]!
        const b = c[(k + 1) % 3]!
        const [ya, yb] = [p[a + 1]!, p[b + 1]!]
        if (ya === yb || (y - ya) * (y - yb) > 0) continue
        const s = (y - ya) / (yb - ya)
        cut[n++] = p[a]! + (p[b]! - p[a]!) * s
        cut[n++] = p[a + 2]! + (p[b + 2]! - p[a + 2]!) * s
      }
      if (n < 4) continue
      const [x0, z0, x1, z1] = cut as [number, number, number, number]
      for (let w = 0; w < WAYS; w++) {
        const angle = (w / WAYS) * TURN
        const [dx, dz] = [Math.sin(angle), Math.cos(angle)]
        const den = dx * (z1 - z0) - dz * (x1 - x0)
        if (Math.abs(den) < 1e-9) continue
        const far = (x0 * (z1 - z0) - z0 * (x1 - x0)) / den
        const along = (x0 * dz - z0 * dx) / den
        if (far <= 0.02 || along < -1e-6 || along > 1 + 1e-6) continue
        const i = row * WAYS + w
        r[i] = met === 'first' ? Math.min(r[i]!, far) : Math.max(r[i]!, far)
      }
    }
  }
  const got = r.filter((v) => v > 0 && v < Infinity)
  if (got.length < r.length / 2) return null
  const usual = got.sort()[Math.floor(got.length / 2)]!
  // (where there is a hole in it, or a bough goes off, it is as thick as the rest)
  for (let i = 0; i < r.length; i++) if (!(r[i]! > usual * 0.4 && r[i]! < usual * ODD)) r[i] = usual
  const mean = r.reduce((a, b) => a + b, 0) / r.length
  return { low, high, rows, r, mean }
}

/** How far from the middle its side is, this way round (radians: 0 to +z, a quarter to +x) at this height. */
export function sideAt(g: Girth, angle: number, y: number): number {
  const w = ((((angle % TURN) + TURN) % TURN) / TURN) * WAYS
  const w0 = Math.floor(w) % WAYS
  const w1 = (w0 + 1) % WAYS
  const fw = w - Math.floor(w)
  const h = g.rows > 1 ? (Math.min(g.high, Math.max(g.low, y)) - g.low) * ((g.rows - 1) / (g.high - g.low)) : 0
  const h0 = Math.min(g.rows - 1, Math.floor(h))
  const h1 = Math.min(g.rows - 1, h0 + 1)
  const fh = h - h0
  const low = g.r[h0 * WAYS + w0]! * (1 - fw) + g.r[h0 * WAYS + w1]! * fw
  return low + (g.r[h1 * WAYS + w0]! * (1 - fw) + g.r[h1 * WAYS + w1]! * fw - low) * fh
}

/** The top of a thing seen from above: how high it is at places round its middle. */
export interface Crest {
  /** Heights (blocks), a square of `CELLS` across; where nothing is, as high as what is nearest. */
  y: Float32Array
  /** The highest place: a flier sits there. */
  top: { x: number; y: number; z: number }
  /** The middle of its head, and how far its rim is from there. */
  head: { x: number; z: number; r: number }
}
const CELLS = 25
const WIDE = 0.5
const cell = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.round((v / WIDE / 2 + 0.5) * (CELLS - 1))))

export function crestOf({ position: p, index }: Solid): Crest | null {
  const y = new Float32Array(CELLS * CELLS).fill(-Infinity)
  const put = (x: number, h: number, z: number) => {
    if (Math.abs(x) > WIDE || Math.abs(z) > WIDE) return
    const i = cell(z) * CELLS + cell(x)
    if (h > y[i]!) y[i] = h
  }
  for (let t = 0; t < index.length; t += 3) {
    const c = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3] as const
    // (points all over each face: a petal is wider than a cell)
    for (let u = 0; u <= 4; u++)
      for (let v = 0; v <= 4 - u; v++) {
        const w = 4 - u - v
        put(
          (p[c[0]]! * u + p[c[1]]! * v + p[c[2]]! * w) / 4,
          (p[c[0] + 1]! * u + p[c[1] + 1]! * v + p[c[2] + 1]! * w) / 4,
          (p[c[0] + 2]! * u + p[c[1] + 2]! * v + p[c[2] + 2]! * w) / 4,
        )
      }
  }
  let best = -1
  for (let i = 0; i < y.length; i++) if (y[i]! > (best < 0 ? -Infinity : y[best]!)) best = i
  if (best < 0) return null
  // what is off its rim is as high as the rim, and nothing of the rest is much lower than the head: a bug walks on that
  const floor = y[best]! - 0.12
  const head = headOf(y, floor)
  for (let pass = 0; pass < CELLS; pass++) {
    let left = false
    const was = y.slice()
    for (let i = 0; i < y.length; i++) {
      if (was[i]! > -Infinity) continue
      const x = i % CELLS
      const near = [x > 0 ? was[i - 1]! : -Infinity, x < CELLS - 1 ? was[i + 1]! : -Infinity, was[i - CELLS] ?? -Infinity, was[i + CELLS] ?? -Infinity]
      y[i] = Math.max(...near)
      left ||= y[i] === -Infinity
    }
    if (!left) break
  }
  for (let i = 0; i < y.length; i++) y[i] = Math.max(floor, y[i]!)
  return { y, top: { x: place(best % CELLS), y: y[best]!, z: place(Math.floor(best / CELLS)) }, head }
}
const place = (i: number) => (i / (CELLS - 1) - 0.5) * 2 * WIDE

/** What is higher than this is its head: as wide as a disc of so many cells (half a cell less: they reach out over the rim). */
function headOf(y: Float32Array, floor: number): Crest['head'] {
  let [n, x, z] = [0, 0, 0]
  for (let i = 0; i < y.length; i++) {
    if (y[i]! < floor) continue
    n++
    x += place(i % CELLS)
    z += place(Math.floor(i / CELLS))
  }
  return { x: x / n, z: z / n, r: (Math.sqrt(n / Math.PI) - 0.5) * ((2 * WIDE) / (CELLS - 1)) }
}

/** How high it is at (x, z) from its middle, as it was measured. */
export function crestAt({ y }: Crest, x: number, z: number): number {
  const u = Math.min(CELLS - 1.001, Math.max(0, (x / WIDE / 2 + 0.5) * (CELLS - 1)))
  const v = Math.min(CELLS - 1.001, Math.max(0, (z / WIDE / 2 + 0.5) * (CELLS - 1)))
  const i = Math.floor(u)
  const j = Math.floor(v)
  const fu = u - i
  const fv = v - j
  const k = j * CELLS + i
  return (y[k]! * (1 - fu) + y[k + 1]! * fu) * (1 - fv) + (y[k + CELLS]! * (1 - fu) + y[k + CELLS + 1]! * fu) * fv
}
