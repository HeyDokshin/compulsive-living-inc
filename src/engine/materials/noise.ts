/**
 * Hashing and noise that repeats over the tile (pure; runs in the material worker and in tests): value noise,
 * fractal noise that fades out octaves finer than the texture can show, and cells.
 */

/** Integer hash → [0, 1). */
export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const mod = (a: number, p: number) => ((a % p) + p) % p
export const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smoothstep = (a: number, b: number, v: number) => {
  if (b <= a) return v < a ? 0 : 1
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Value noise with lattice period (px, py): x in [0, px) wraps. Range [0, 1]. */
export function periodicNoise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = fade(x - x0)
  const fy = fade(y - y0)
  const ax = mod(x0, px)
  const bx = mod(x0 + 1, px)
  const ay = mod(y0, py)
  const by = mod(y0 + 1, py)
  const a = hash2(ax, ay, seed)
  const b = hash2(bx, ay, seed)
  const c = hash2(ax, by, seed)
  const d = hash2(bx, by, seed)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/**
 * Fractal noise over the tile (u, v in [0, 1)), `scale` features across it. Octaves whose features
 * would be smaller than ~3 texels of a `res`-sized texture fade out; amplitude is normalized over
 * all octaves, so dropping fine ones only quiets the surface, it never shifts its brightness.
 */
export function fbm(u: number, v: number, scale: number, octaves: number, roughness: number, seed: number, res: number, aspect = 1): number {
  const limit = res / 3
  let sum = 0
  let norm = 0
  let amp = 1
  let f = Math.max(1, Math.round(scale))
  for (let o = 0; o < octaves; o++) {
    const fy = Math.max(1, Math.round(f * aspect))
    const w = Math.max(f, fy) <= limit / 2 ? 1 : clamp01(2 - Math.max(f, fy) / (limit / 2))
    if (w > 0) sum += (periodicNoise(u * f, v * fy, f, fy, seed + o * 1013) - 0.5) * amp * w
    norm += amp
    amp *= roughness
    f *= 2
  }
  return 0.5 + sum / Math.max(1e-6, norm)
}

/** Distances to the nearest two jittered points of a periodic n×n cell grid, the nearest one's random id and which way it lies (radians). */
export const worley = { f1: 0, f2: 0, id: 0, angle: 0 }
export function cellsAt(u: number, v: number, n: number, seed: number, jitter: number): typeof worley {
  const x = u * n
  const y = v * n
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  let f1 = 9
  let f2 = 9
  let id = 0
  let ox = 0
  let oy = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx
      const gy = cy + dy
      const wx = mod(gx, n)
      const wy = mod(gy, n)
      const px = gx + 0.5 + (hash2(wx, wy, seed) - 0.5) * jitter
      const py = gy + 0.5 + (hash2(wx, wy, seed + 71) - 0.5) * jitter
      const d = Math.hypot(px - x, py - y)
      if (d < f1) {
        f2 = f1
        f1 = d
        id = hash2(wx, wy, seed + 151)
        ox = x - px
        oy = y - py
      } else if (d < f2) f2 = d
    }
  }
  worley.f1 = f1
  worley.f2 = f2
  worley.id = id
  worley.angle = Math.atan2(oy, ox)
  return worley
}
