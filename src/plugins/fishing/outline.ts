/**
 * A fish's shadow from its own model (pure: tested without three.js). The models are drawn side
 * on — length along x (tail at 0, head at the end), height in the layers — so the side outline,
 * how tall the fish is along its length, gives the shape of its shadow from above: a round carp, a
 * long thin pike, the fan of a tail. The edge fades out, as a shadow under water does.
 */

/**
 * How tall (voxels) the fish's body is at each column along its length, tail first — fins
 * (`fin`, the palette characters they use) left out, since from above a back fin hides on the back; but where
 * there is only fin (the tail, beyond the body) it counts `tail` × its height: a tail fans out flat.
 * Empty columns are dropped.
 */
export function sideProfile(layers: readonly (readonly string[])[], fin = 'ft', tail = 0.45): number[] {
  let width = 0
  for (const rows of layers) for (const row of rows) width = Math.max(width, row.length)
  const out: number[] = []
  for (let x = 0; x < width; x++) {
    const body = span(layers, x, (c) => !fin.includes(c))
    const all = span(layers, x, () => true)
    if (body > 0) out.push(body)
    else if (all > 0) out.push(all * tail)
  }
  return out
}

/** Lowest to highest filled layer of column x, counting the voxels `take` says yes to (0 if none). */
function span(layers: readonly (readonly string[])[], x: number, take: (c: string) => boolean): number {
  let lo = Infinity
  let hi = -Infinity
  for (let y = 0; y < layers.length; y++)
    for (const row of layers[y]!) {
      const c = row[x]
      if (c !== undefined && c !== '.' && c !== ' ' && take(c)) {
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
      }
    }
  return hi >= lo ? hi - lo + 1 : 0
}

/** The share of the length over which the snout rounds off. */
const SNOUT = 0.2

export interface OutlineMesh {
  /** x along the fish (−0.5 tail … 0.5 head, plus the fade), y 0, z across. */
  position: Float32Array
  /** 0 at the faded rim, 1 inside. */
  alpha: Float32Array
  index: Uint16Array
}

/**
 * The shadow as a flat mesh one unit long: across, `width` × the profile's height relative to the
 * fish's length (a side view is taller than the fish is wide from above), smoothed, with a rim
 * fading out over `feather` (units of the length) all round.
 */
export function outlineMesh(profile: readonly number[], width: number, feather: number): OutlineMesh {
  const n = profile.length
  const pos: number[] = []
  const alpha: number[] = []
  const index: number[] = []
  if (!n) return { position: new Float32Array(0), alpha: new Float32Array(0), index: new Uint16Array(0) }
  const vert = (x: number, z: number, a: number) => {
    pos.push(x, 0, z)
    alpha.push(a)
    return alpha.length - 1
  }
  // a fish taller than it is long (a seahorse, a sunfish) casts a shadow no wider than it is long
  const fit = Math.min(1, n / (Math.max(...profile) * width))
  const half = (i: number) => {
    // a little smoothing: the voxel steps would show as a saw edge
    const a = profile[Math.max(0, i - 1)]!
    const b = profile[i]!
    const c = profile[Math.min(n - 1, i + 1)]!
    // and a round snout: the last stretch of the body narrows to the nose
    const snout = Math.min(1, Math.sqrt((n - i - 0.25) / (n * SNOUT)))
    return ((((a + 2 * b + c) / 4) * width * fit) / n / 2) * snout
  }
  // five across each column: rim, edge, middle, edge, rim
  const cols: number[] = []
  for (let i = 0; i < n; i++) {
    const x = -0.5 + (i + 0.5) / n
    const h = half(i)
    cols.push(vert(x, -h - feather, 0), vert(x, -h, 1), vert(x, 0, 1), vert(x, h, 1), vert(x, h + feather, 0))
  }
  for (let i = 0; i + 1 < n; i++) {
    const a = cols[i * 5]!
    const b = cols[(i + 1) * 5]!
    // wound to face up (+y)
    for (let k = 0; k < 4; k++) index.push(a + k, b + k + 1, b + k, a + k, a + k + 1, b + k + 1)
  }
  // the two ends: a faded point beyond the tail and the snout
  const cap = (col: number, x: number, flip: boolean) => {
    const tip = vert(x, 0, 0)
    const c = cols[col * 5]!
    for (let k = 0; k < 4; k++) flip ? index.push(c + k, c + k + 1, tip) : index.push(c + k + 1, c + k, tip)
  }
  cap(0, -0.5 - feather, false)
  cap(n - 1, 0.5 + feather, true)
  return { position: Float32Array.from(pos), alpha: Float32Array.from(alpha), index: Uint16Array.from(index) }
}
