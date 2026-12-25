/** The patterns a material's layers are made of (pure; runs in the material worker and in tests): each periodic over the tile. */
import { cellsAt, clamp01, fbm, hash2, mod, periodicNoise, smoothstep } from './noise'
import type { LayerKind } from './schema'

export interface PatternArgs {
  kind: LayerKind
  scale: number
  octaves: number
  roughness: number
  seed: number
  params: Record<string, number>
}

/**
 * A motif value from a signed distance (`d` > 0 inside, in cell units): crisp but antialiased
 * edges about a texel wide; motifs too small for the texture fade to half (no shimmer).
 */
function motif(d: number, cells: number, res: number, soft: number): number {
  const texel = cells / res
  const v = smoothstep(-texel * 1.2, texel * 1.2, d / Math.max(soft, 1e-3))
  const f = fineness(cells, res)
  return 0.5 + (v - 0.5) * f
}

/** Five-pointed star, signed distance (negative inside), outer radius 1. */
function sdStar5(px: number, py: number): number {
  const k1x = 0.809016994375
  const k1y = -0.587785252292
  const k2x = -k1x
  const k2y = k1y
  let x = Math.abs(px)
  let y = py
  let d = 2 * Math.max(k1x * x + k1y * y, 0)
  x -= d * k1x
  y -= d * k1y
  d = 2 * Math.max(k2x * x + k2y * y, 0)
  x -= d * k2x
  y -= d * k2y
  x = Math.abs(x)
  y -= 1
  const rf = 0.45
  const bax = rf * -k1y - 0
  const bay = rf * k1x - 1
  const h = clamp01((x * bax + y * bay) / (bax * bax + bay * bay))
  return Math.hypot(x - bax * h, y - bay * h) * Math.sign(y * bax - x * bay)
}

/** Heart, signed distance (negative inside), roughly 1 tall from y 0 up. */
function sdHeart(px: number, py: number): number {
  const x = Math.abs(px)
  const y = py
  if (y + x > 1) return Math.hypot(x - 0.25, y - 0.75) - Math.SQRT2 / 4
  const a = Math.hypot(x, y - 1)
  const m = 0.5 * Math.max(x + y, 0)
  const b = Math.hypot(x - m, y - m)
  return Math.min(a, b) * Math.sign(x - y)
}

/** 1 while `features` across the tile get ≥ 6 texels each in a `res` texture, fading to 0 by 3. */
function fineness(features: number, res: number): number {
  return clamp01((res / features - 3) / 3)
}

/** Pattern value in [0, 1] at tile coordinates (u, v); v grows downwards (texture rows). */
export function pattern(a: PatternArgs, u0: number, v0: number, res: number): number {
  const p = a.params
  // `across: 1` turns any pattern a quarter (boards standing up, upright stripes)
  const u = p.across ? v0 : u0
  const v = p.across ? u0 : v0
  const n = Math.max(1, Math.round(a.scale))
  switch (a.kind) {
    case 'fill':
      return 1
    case 'noise':
      return fbm(u, v, n, a.octaves, a.roughness, a.seed, res)
    case 'ridged':
      return 1 - Math.abs(fbm(u, v, n, a.octaves, a.roughness, a.seed, res) * 2 - 1)
    case 'cells': {
      // stones or tiles: each cell its own value, darker towards the seams (`dome`: round-backed all the way up)
      const c = cellsAt(u, v, n, a.seed, p.jitter ?? 0.9)
      const reach = p.edge ?? 0.12
      const edge = p.dome ? Math.sqrt(clamp01((c.f2 - c.f1 - p.dome) / reach)) : smoothstep(0, reach, c.f2 - c.f1)
      return clamp01(c.id * (1 - (p.seams ?? 0.6)) + edge * (p.seams ?? 0.6))
    }
    case 'cracks': {
      // thin dark lines where cells meet (0 in the crack)
      const c = cellsAt(u, v, n, a.seed, p.jitter ?? 1)
      return smoothstep(0, (p.width ?? 0.04) * n * 0.25 + 0.02, c.f2 - c.f1)
    }
    case 'pebbles': {
      // stones pressed into the ground: no two of one size, each worn flat its own way and lying at its own tilt
      const c = cellsAt(u, v, n, a.seed, p.jitter ?? 0.8)
      // (`share`: how many of the cells have one)
      if (c.id > (p.share ?? 1)) return 0
      const turn = c.id * 40
      const r = (p.size ?? 0.38) * (0.7 + 0.6 * c.id) * (1 + 0.16 * Math.sin(3 * c.angle + turn) + 0.1 * Math.sin(5 * c.angle + turn * 1.7))
      const q = c.f1 / r
      if (q >= 1) return 0
      const dome = Math.pow(1 - q * q, 0.45)
      const lean = 1 + 0.3 * q * Math.cos(c.angle - turn)
      return clamp01(dome * lean * (0.45 + 0.55 * c.id))
    }
    case 'blades': {
      // short tapered strokes lying every way (grass, straw): those on top hide the ones below
      const reach = Math.max(1, Math.ceil(p.length ?? 1.4))
      const x = u * n
      const y = v * n
      const cx = Math.floor(x)
      const cy = Math.floor(y)
      let top = -1
      let out = 0
      for (let gy = cy - reach; gy <= cy + reach; gy++)
        for (let gx = cx - reach; gx <= cx + reach; gx++) {
          const wx = mod(gx, n)
          const wy = mod(gy, n)
          const rank = hash2(wx, wy, a.seed)
          if (rank <= top || rank > (p.fill ?? 1)) continue
          const turn = ((p.angle ?? 0) + (hash2(wx, wy, a.seed + 13) - 0.5) * (p.spread ?? 1)) * Math.PI * 2
          const long = (p.length ?? 1.4) * (0.6 + 0.4 * hash2(wx, wy, a.seed + 29))
          const dx = x - gx - hash2(wx, wy, a.seed + 41)
          const dy = y - gy - hash2(wx, wy, a.seed + 53)
          const t = (dx * Math.cos(turn) + dy * Math.sin(turn)) / long
          if (t < 0 || t > 1) continue
          // bent to one side, thinning to its tip
          const side = dy * Math.cos(turn) - dx * Math.sin(turn) - (hash2(wx, wy, a.seed + 67) - 0.5) * (p.bend ?? 0.5) * t * t
          const half = ((p.width ?? 0.22) / 2) * (1 - t * t * 0.85)
          if (Math.abs(side) > half) continue
          top = rank
          // darker at its root, lighter to the tip, a crease along the middle
          out = (0.3 + 0.7 * t) * (0.62 + 0.38 * hash2(wx, wy, a.seed + 83)) * (1 - 0.22 * (side > 0 ? 1 : 0))
        }
      return 0.5 + (out - 0.5) * fineness(n * 1.5, res)
    }
    case 'strata': {
      // horizontal layers of rock, wavy, each band its own shade
      const bands = Math.max(1, Math.round(p.bands ?? n))
      const wob = (fbm(u, v, Math.max(1, Math.round(p.waves ?? 2)), 3, 0.5, a.seed + 5, res) - 0.5) * (p.wobble ?? 0.6)
      const y = v * bands + wob
      const band = Math.floor(y)
      const shade = hash2(mod(band, bands), 0, a.seed)
      const edge = smoothstep(0, p.soft ?? 0.15, y - band) * smoothstep(0, p.soft ?? 0.15, band + 1 - y)
      const fine = fbm(u, v, n * 2, a.octaves, a.roughness, a.seed + 9, res)
      return clamp01(shade * 0.65 + fine * 0.35) * (0.75 + 0.25 * edge)
    }
    case 'wood': {
      // grain along u: rings bent by noise
      const rings = p.rings ?? 6
      const bend = (fbm(u, v, n, a.octaves, a.roughness, a.seed, res, p.aspect ?? 4) - 0.5) * (p.wobble ?? 2)
      const t = v * rings + bend
      const ring = t - Math.floor(t)
      // it darkens slowly through the summer and turns pale again in the spring: quick, but never a step (a step in
      // the height is a black line in the light)
      const spring = Math.max(p.soft ?? 0.22, (3 * rings) / res)
      const late = ring < 1 - spring ? Math.pow(ring / (1 - spring), p.sharp ?? 2.5) : 0.5 + 0.5 * Math.cos(((ring - 1 + spring) / spring) * Math.PI)
      return clamp01(late * 0.7 + fbm(u, v, n * 4, 3, 0.5, a.seed + 3, res, 8) * 0.3)
    }
    case 'boards': {
      // planks in rows (across v), staggered ends, a gap between
      const rows = Math.max(1, Math.round(p.rows ?? 4))
      const y = v * rows
      const row = Math.floor(y)
      // never thinner than a texel and a bit, or small textures lose the seams between boards
      const gap = Math.max(p.gap ?? 0.06, (1.2 * rows) / res)
      const lengths = Math.max(1, Math.round(p.lengths ?? 1))
      const x = u * lengths + hash2(mod(row, rows), 1, a.seed) * (p.stagger ?? 1)
      const board = Math.floor(x)
      // how far from the board's edge (rows): a gap, then the edge rounded off
      const ends = lengths > 1 ? (Math.min(x - board, board + 1 - x) * rows) / lengths : 1
      const inside = Math.min(y - row, row + 1 - y, ends) - gap / 2
      if (inside <= 0) return 0
      const id = hash2(mod(board, lengths), mod(row, rows), a.seed + 31)
      const grain = fbm(u, v, n, a.octaves, a.roughness, a.seed + row * 17, res, 0.25)
      return clamp01((0.25 + 0.75 * (id * 0.55 + grain * 0.45)) * smoothstep(-0.02, Math.max(p.round ?? 0.05, (2 * rows) / res), inside))
    }
    case 'grain': {
      // fine single-octave noise: sand, dust — `scale` grains across, but never finer than the texture
      const k = Math.min(n, Math.max(1, Math.floor(res / 2)))
      // fewer grains than asked: their contrast fades, so the average look stays the same
      return 0.5 + (periodicNoise(u * k, v * k, k, k, a.seed) - 0.5) * Math.min(1, (k / n) * 2)
    }
    case 'fibers':
      // threads: noise stretched along u
      return fbm(u, v, n, a.octaves, a.roughness, a.seed, res, p.stretch ?? 6)
    case 'twill': {
      // diagonal ribs of a twill weave (denim): n threads across, each a soft rounded ridge
      const t = (u + v) * n + (fbm(u, v, Math.max(1, Math.round(n / 4)), 2, 0.5, a.seed, res) - 0.5) * (p.wobble ?? 0.6)
      // too many ribs for the texture: they fade to grey instead of turning into moiré
      const rib = 0.5 + 0.5 * Math.cos((t - Math.floor(t)) * Math.PI * 2) * fineness(n * 1.5, res)
      const yarn = fbm(u, v, n * 2, 2, 0.5, a.seed + 7, res, p.stretch ?? 0.25)
      return clamp01(rib * 0.75 + yarn * 0.25)
    }
    case 'weave': {
      // plain weave: threads over and under in a checker, each bulging in the middle
      const x = u * n
      const y = v * n
      const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
      const along = over ? y - Math.floor(y) : x - Math.floor(x)
      const across = over ? x - Math.floor(x) : y - Math.floor(y)
      const bulge = 0.5 + (Math.sin(across * Math.PI) * (0.75 + 0.25 * Math.sin(along * Math.PI)) - 0.5) * fineness(n * 2, res)
      const slub = fbm(u, v, n, 2, 0.5, a.seed + (over ? 1 : 2), res, over ? 0.25 : 4)
      return clamp01(bulge * 0.8 + slub * 0.2)
    }
    case 'stripes': {
      // straight bands: level (turns 0) or at an angle (whole turns per tile, so they tile)
      const turns = Math.max(0, Math.round(p.turns ?? 0))
      const t = (u * turns + v) * n
      const band = 0.5 + 0.5 * Math.cos((t - Math.floor(t)) * Math.PI * 2)
      return motif(band - (1 - (p.width ?? 0.5)), n * Math.max(1, turns), res, 0.25)
    }
    case 'waves': {
      const t = v * n + Math.sin(u * Math.PI * 2 * Math.max(1, Math.round(p.waves ?? 2))) * (p.amp ?? 0.35)
      const band = 0.5 + 0.5 * Math.cos((t - Math.floor(t)) * Math.PI * 2)
      return motif(band - (1 - (p.width ?? 0.45)), n * 2, res, 0.2)
    }
    case 'zigzag': {
      const x = u * Math.max(1, Math.round(p.teeth ?? n))
      const t = v * n + Math.abs(x - Math.floor(x) - 0.5) * (p.amp ?? 1)
      const band = 0.5 + 0.5 * Math.cos((t - Math.floor(t)) * Math.PI * 2)
      return motif(band - (1 - (p.width ?? 0.45)), n * 2, res, 0.2)
    }
    case 'checker': {
      const x = u * n
      const y = v * n
      const dx = Math.abs(x - Math.round(x))
      const dy = Math.abs(y - Math.round(y))
      const edge = Math.min(dx, dy) // distance to the nearest grid line (cells)
      const on = (Math.floor(x) + Math.floor(y)) % 2 === 0 ? 1 : -1
      return 0.5 + 0.5 * on * Math.min(1, edge / ((1.5 * n) / res + 1e-6)) * fineness(n * 2, res)
    }
    case 'dots':
    case 'stars':
    case 'hearts':
    case 'flowers': {
      // a motif per cell, rows staggered; each motif turned and sized a little differently
      const rows = n
      const y = v * rows
      const row = Math.floor(y)
      const x = u * n + (row % 2 === 1 ? (p.stagger ?? 0.5) : 0)
      const col = Math.floor(x)
      const id = hash2(mod(col, n), mod(row, rows), a.seed)
      let lx = x - col - 0.5
      let ly = y - row - 0.5
      const tilt = ((p.tilt ?? 0.4) * (id - 0.5) * Math.PI) / 2
      const c = Math.cos(tilt)
      const s = Math.sin(tilt)
      ;[lx, ly] = [lx * c - ly * s, lx * s + ly * c]
      const size = (p.size ?? 0.32) * (1 + (p.vary ?? 0.25) * (id - 0.5))
      let d: number
      if (a.kind === 'dots') d = Math.hypot(lx, ly) - size
      else if (a.kind === 'stars') d = sdStar5(lx / size, -ly / size) * size
      else if (a.kind === 'hearts') d = sdHeart(lx / (size * 1.6), -ly / (size * 1.6) + 0.5) * size * 1.6
      else {
        const r = Math.hypot(lx, ly)
        const th = Math.atan2(ly, lx)
        d = r - size * (0.55 + 0.45 * Math.abs(Math.cos(th * 2.5)))
      }
      return motif(-d, n, res, 1)
    }
    case 'marble': {
      const w = fbm(u, v, Math.max(1, Math.round(p.swirl ?? 3)), a.octaves, a.roughness, a.seed, res) * (p.warp ?? 4)
      const t = (u + v * 0.5) * n + w
      const vein = Math.abs(Math.sin(t * Math.PI))
      return clamp01(1 - Math.pow(vein, p.sharp ?? 0.18))
    }
    case 'terrazzo': {
      // chips of stone set in a matrix: each chip its own shade
      const c = cellsAt(u, v, n, a.seed, 1)
      const size = (p.size ?? 0.26) * (0.6 + 0.6 * c.id)
      const inside = 1 - smoothstep(size * 0.85, size, c.f1)
      return inside * (0.25 + 0.75 * c.id)
    }
    case 'scales': {
      // overlapping rounded scales, row over row
      // each scale is a disc hanging from its row's top; the row below lies over it
      const y = v * n
      const row = Math.floor(y)
      let r = 1
      for (const k of [row + 1, row]) {
        const x = u * n + (mod(k, 2) ? 0.5 : 0)
        const d = Math.hypot(x - Math.floor(x) - 0.5, y - k) / 1.5
        if (d < 0.5) {
          r = d
          break
        }
      }
      const rim = smoothstep(0.38, 0.5, r) * (1 - smoothstep(0.5, 0.56, r))
      return clamp01(0.55 * (1 - Math.min(1, r)) + rim * 0.9) * fineness(n * 2, res) + (1 - fineness(n * 2, res)) * 0.5
    }
    case 'herringbone': {
      // short boards slanting one way in odd columns, the other in even ones
      const cols = n
      const x = u * cols
      const col = Math.floor(x)
      const dir = col % 2 === 0 ? 1 : -1
      const t = v * cols * 2 + (x - col) * dir * 2
      const plank = t - Math.floor(t)
      const gap = Math.min(plank, 1 - plank)
      const id = hash2(mod(col, cols), mod(Math.floor(t), cols * 4), a.seed)
      const edge = smoothstep(0, (1.5 * cols * 2) / res + 0.03, gap)
      return clamp01((0.35 + 0.65 * id) * edge)
    }
    case 'timber': {
      // a frame of beams (0) round panels of infill (1): `scale` panels across, `rows` down, posts and
      // rails on every edge, a brace corner to corner in some panels (`braces`: their share), leaning
      // one way or the other
      const cols = n
      const rows = Math.max(1, Math.round(p.rows ?? n))
      const x = u * cols
      const y = v * rows
      const col = Math.floor(x)
      const row = Math.floor(y)
      const fx = x - col
      const fy = y - row
      let d = Math.min(fx, 1 - fx, fy, 1 - fy)
      const h = hash2(mod(col, cols), mod(row, rows), a.seed)
      const braces = p.braces ?? 0.5
      if (h < braces) {
        const t = h < braces / 2 ? fy : 1 - fy
        d = Math.min(d, Math.abs(fx - t) * Math.SQRT1_2)
      }
      // the beam's half width, never under a texel and a bit
      const w = Math.max((p.width ?? 0.14) / 2, (0.8 * Math.max(cols, rows)) / res)
      const edge = (0.6 * Math.max(cols, rows)) / res
      const infill = smoothstep(w - edge, w + edge, d)
      const grain = fbm(u, v, cols * 2, a.octaves, a.roughness, a.seed + 3, res, 0.25)
      return clamp01(infill * (0.85 + 0.15 * grain) + (1 - infill) * 0.12 * grain)
    }
    case 'knit': {
      // rows of V stitches: two slanted loops per cell
      const cols = n
      const rows = Math.max(1, Math.round(n * (p.rowsPerCol ?? 1.3)))
      const x = u * cols
      const y = v * rows
      const lx = x - Math.floor(x) - 0.5
      const ly = y - Math.floor(y)
      const side = lx < 0 ? -1 : 1
      const along = ly - Math.abs(lx) * 1.1
      const loop = 0.5 + (0.5 - smoothstep(0.18, 0.5, Math.hypot(Math.abs(lx) - 0.25, along - 0.35) * 1.6)) * fineness(rows * 2, res)
      const fuzz = fbm(u, v, cols * 4, 2, 0.5, a.seed + (side > 0 ? 1 : 2), res)
      return clamp01(loop * 0.85 + fuzz * 0.15)
    }
  }
  return 0
}
