/**
 * The snow's slabs on the CPU: the same drifts the terrain shader raises (`snowSlab` in
 * terrainMaterial.ts), so things stand on the snow instead of in it and the cell marker lies on top.
 * The formulas mirror the GLSL line for line; the GPU's float32 differs in the last digits only.
 *
 * Pure: no three.js, no allocations, tested in Vitest.
 */

const fract = (v: number) => v - Math.floor(v)

/** vHash: a hash of a 2D point to 0…1 (Dave Hoskins' hash12, as in the shader). */
export function hash12(x: number, y: number): number {
  let px = fract(x * 0.1031)
  let py = fract(y * 0.103)
  const d = px * (py + 33.33) + py * (px + 33.33)
  px += d
  py += d
  return fract((px + py) * px)
}

/** vNoise: smooth value noise. */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let fx = x - ix
  let fy = y - iy
  fx = fx * fx * (3 - 2 * fx)
  fy = fy * fy * (3 - 2 * fy)
  const a = hash12(ix, iy)
  const b = hash12(ix + 1, iy)
  const c = hash12(ix, iy + 1)
  const d = hash12(ix + 1, iy + 1)
  return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy
}

const smoothstep = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** vPatch: soft patches, two octaves. */
export function patch(x: number, y: number): number {
  return smoothstep(0.15, 0.85, noise2(x, y) * 0.7 + noise2(x * 2.3 + 7.1, y * 2.3 + 7.1) * 0.3)
}

/** snowDrift: where the drift is above the snow line, there is snow. */
export function snowDrift(x: number, z: number): number {
  return patch(x * 0.21 + 3.7, z * 0.21 + 3.7) * 0.6 + patch(x * 0.73, z * 0.73) * 0.4
}

export interface SnowLook {
  /** Cover 0…1 (the season's `snow`). */
  snow: number
  /** Thickness of a full slab (blocks). */
  depth: number
  /** Softness of the slab's rim (drift units). */
  edge: number
}

/** How high the snow lies on flat ground at world (x, z), in blocks (0 where there is none). */
export function snowLift(x: number, z: number, s: SnowLook): number {
  if (s.snow <= 0 || s.depth <= 0) return 0
  const line = 1 - s.snow * 1.15
  return s.depth * Math.min(1, s.snow * 1.5) * smoothstep(line, line + s.edge, snowDrift(x, z))
}
