/**
 * Pure procedural material renderer (no DOM, no three.js) — runs in a worker and in tests.
 *
 * Every pattern is periodic over the tile, so textures repeat without seams at any size. Octaves
 * finer than the texture can show fade out smoothly (band limiting): the same material rendered at
 * 32 px and at 512 px has the same overall look, the larger one simply carries more detail.
 */
import type { BlendMode, LayerDef, MaskDef, MaterialDef } from './schema'
import { clamp01, mod, smoothstep, fbm } from './noise'
import { pattern } from './pattern'

export { fbm, hash2, periodicNoise } from './noise'
export { pattern } from './pattern'

// ---------- colors and blending -----------------------------------------------------------------

/** '#rrggbb' → [r, g, b] in 0…1. */
export function parseHex(c: string): [number, number, number] {
  let h = c.trim().replace('#', '')
  if (h.length === 3) h = h.replace(/./g, (x) => x + x)
  const n = parseInt(h.slice(0, 6), 16)
  if (!Number.isFinite(n)) return [1, 0, 1]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function blendChannel(mode: BlendMode, b: number, s: number): number {
  switch (mode) {
    case 'normal':
      return s
    case 'multiply':
      return b * s
    case 'screen':
      return 1 - (1 - b) * (1 - s)
    case 'overlay':
      return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)
    case 'soft':
      return (1 - 2 * s) * b * b + 2 * s * b
    case 'add':
      return Math.min(1, b + s)
    case 'darken':
      return Math.min(b, s)
    case 'lighten':
      return Math.max(b, s)
  }
}

interface PreparedLayer {
  def: LayerDef
  ramp: Array<[number, number, number]>
  mask?: MaskDef
}

// ---------- the renderer ------------------------------------------------------------------------

/** A material's layers laid over each other: its colors (sRGB 0…1) and height, not lit yet. */
function layerUp(def: MaterialDef, size: number): { r: Float32Array; g: Float32Array; b: Float32Array; height: Float32Array } {
  const n = size * size
  const layers: PreparedLayer[] = def.layers.map((l) => ({ def: l, ramp: l.colors.map(parseHex), mask: l.mask }))
  const r = new Float32Array(n)
  const g = new Float32Array(n)
  const b = new Float32Array(n)
  const height = new Float32Array(n)
  const inv = 1 / size

  for (const L of layers) {
    const l = L.def
    const ramp = L.ramp
    const stops = ramp.length - 1
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let u = (x + 0.5) * inv
        let v = (y + 0.5) * inv
        if (l.warp > 0) {
          const wu = fbm(u, v, 2, 3, 0.5, l.seed + 11, size) - 0.5
          const wv = fbm(u, v, 2, 3, 0.5, l.seed + 23, size) - 0.5
          u = u + wu * l.warp + 1
          v = v + wv * l.warp + 1
          u -= Math.floor(u)
          v -= Math.floor(v)
        }
        let val = clamp01(pattern(l, u, v, size))
        if (l.contrast !== 1) val = Math.pow(val, l.contrast)
        let alpha = l.opacity
        const m = L.mask
        if (m) {
          let mv = pattern(m, u, v, size)
          mv = smoothstep(m.threshold - m.softness, m.threshold + m.softness, mv)
          alpha *= m.invert ? 1 - mv : mv
        }
        if (alpha <= 0) continue
        // ramp lookup
        let cr: number
        let cg: number
        let cb: number
        if (stops === 0) {
          ;[cr, cg, cb] = ramp[0]!
        } else {
          const t = val * stops
          const i = Math.min(stops - 1, Math.floor(t))
          const f = t - i
          const c0 = ramp[i]!
          const c1 = ramp[i + 1]!
          cr = c0[0] + (c1[0] - c0[0]) * f
          cg = c0[1] + (c1[1] - c0[1]) * f
          cb = c0[2] + (c1[2] - c0[2]) * f
        }
        const k = y * size + x
        r[k] = r[k]! + (blendChannel(l.blend, r[k]!, cr) - r[k]!) * alpha
        g[k] = g[k]! + (blendChannel(l.blend, g[k]!, cg) - g[k]!) * alpha
        b[k] = b[k]! + (blendChannel(l.blend, b[k]!, cb) - b[k]!) * alpha
        if (l.relief) height[k] = height[k]! + l.relief * (val - 0.5) * alpha
      }
    }
  }

  return { r, g, b, height }
}

/** The steepest a baked slope is lit as (height over run), and one the game lights: what comes near it is eased off. */
const STEEPEST = 0.5
const STEEPEST_LIT = 1.6

/**
 * Render a material into `size`×`size` RGBA pixels (row 0 = top). Seamless when tiled.
 * `out` is reused when given and large enough.
 */
export function renderMaterial(def: MaterialDef, size: number, out?: Uint8ClampedArray): Uint8ClampedArray {
  const n = size * size
  const pixels = out && out.length >= n * 4 ? out : new Uint8ClampedArray(n * 4)
  const { r, g, b, height } = layerUp(def, size)
  // Bake light and shade from the relief: light from the top left, soft occlusion in the grooves.
  const shading = def.shading
  const occl = def.occlusion
  const lx = -0.45
  const ly = -0.55
  const lz = 0.7
  const ll = Math.hypot(lx, ly, lz)
  const flat = lz / ll
  const reach = Math.max(1, Math.round(size / 24))
  const slope = size / 24 // height units per tile → per texel, independent of resolution
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = y * size + x
      let shade = 1
      if (shading > 0 || occl > 0) {
        const xl = y * size + mod(x - 1, size)
        const xr = y * size + mod(x + 1, size)
        const yu = mod(y - 1, size) * size + x
        const yd = mod(y + 1, size) * size + x
        const gx = (height[xr]! - height[xl]!) * slope * 0.5
        const gy = (height[yd]! - height[yu]!) * slope * 0.5
        // (a wall in the relief is a shaded groove, not a line of ink)
        const soft = 1 / (1 + Math.hypot(gx, gy) / STEEPEST)
        const dx = gx * soft
        const dy = gy * soft
        const nl = Math.hypot(dx, dy, 1)
        const lit = (-dx * lx - dy * ly + lz) / (nl * ll)
        shade = 1 + (lit / flat - 1) * shading
        if (occl > 0) {
          const around =
            (height[y * size + mod(x - reach, size)]! +
              height[y * size + mod(x + reach, size)]! +
              height[mod(y - reach, size) * size + x]! +
              height[mod(y + reach, size) * size + x]!) /
            4
          // (however deep the groove, some light gets into it)
          shade /= 1 + Math.max(0, (around - height[k]!) * occl)
        }
      }
      const o = k * 4
      pixels[o] = Math.round(clamp01(r[k]! * shade) * 255)
      pixels[o + 1] = Math.round(clamp01(g[k]! * shade) * 255)
      pixels[o + 2] = Math.round(clamp01(b[k]! * shade) * 255)
      pixels[o + 3] = 255
    }
  }
  return pixels
}

/** A material as a surface for the game to light: see `renderSurface`. */
export interface Surface {
  /** How its color differs from its average (128 = as the average), and its height (around 128). */
  color: Uint8ClampedArray<ArrayBuffer>
  /** Its normal (x, y around 128) and how open it is (blue: 255, darker in grooves). */
  normal: Uint8ClampedArray<ArrayBuffer>
}

/** Render a material unlit, `size`×`size` (row 0 first): the ground gives it its own color and the sun its light. */
export function renderSurface(def: MaterialDef, size: number): Surface {
  const n = size * size
  const { r, g, b, height } = layerUp(def, size)
  const color = new Uint8ClampedArray(n * 4)
  const normal = new Uint8ClampedArray(n * 4)
  const mean = [0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    mean[0]! += r[i]! / n
    mean[1]! += g[i]! / n
    mean[2]! += b[i]! / n
    mean[3]! += height[i]! / n
  }
  let spread = 0
  for (let i = 0; i < n; i++) spread += (height[i]! - mean[3]!) ** 2 / n
  // two deviations either way fill the range
  spread = Math.max(1e-4, Math.sqrt(spread) * 4)
  const dev = (v: number, m: number) => (128 * v) / Math.max(0.02, m)
  const slope = size / 24
  const reach = Math.max(1, Math.round(size / 48))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = y * size + x
      const o = k * 4
      color[o] = dev(r[k]!, mean[0]!)
      color[o + 1] = dev(g[k]!, mean[1]!)
      color[o + 2] = dev(b[k]!, mean[2]!)
      color[o + 3] = 128 + ((height[k]! - mean[3]!) / spread) * 255
      const gx = (height[y * size + mod(x + 1, size)]! - height[y * size + mod(x - 1, size)]!) * slope * 0.5 * def.shading
      const gy = (height[mod(y + 1, size) * size + x]! - height[mod(y - 1, size) * size + x]!) * slope * 0.5 * def.shading
      const soft = 1 / (1 + Math.hypot(gx, gy) / STEEPEST_LIT)
      const dx = gx * soft
      const dy = gy * soft
      const nl = Math.hypot(dx, dy, 1)
      const around =
        (height[y * size + mod(x - reach, size)]! +
          height[y * size + mod(x + reach, size)]! +
          height[mod(y - reach, size) * size + x]! +
          height[mod(y + reach, size) * size + x]!) /
        4
      normal[o] = 128 - (dx / nl) * 127
      normal[o + 1] = 128 - (dy / nl) * 127
      normal[o + 2] = 255 * (1 - clamp01((around - height[k]!) * def.occlusion))
      normal[o + 3] = 255
    }
  return { color, normal }
}
