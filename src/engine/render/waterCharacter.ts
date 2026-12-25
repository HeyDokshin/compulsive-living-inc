/**
 * The island's visual water field: the river drains to the sea, bends follow connected columns,
 * and flow bends around geometry that actually intersects the waterline. Coordinates are local
 * island blocks; textures cover the island even when it is rendered at a world offset.
 */
import type { WaterKind } from '../world/places'

export interface WaterObstacle {
  x: number
  z: number
  radius: number
  low: number
  high: number
  /** Optional convex waterline outline in world XZ, in boundary order. */
  outline?: readonly { x: number; z: number }[]
}

export interface WaterCharacter {
  sizeX: number
  sizeZ: number
  /** Samples per block, defaults to one for older mods. */
  resolution?: number
  /** R: stillness, GB: signed velocity (128 = zero), A: velocity strength. */
  data: Uint8Array
  /** Nearest exposed liquid level (R = y+1), kind (G: 85 pond, 170 river, 255 sea), actual wet cell (B).
   * Covers the neighboring dry bank as well, so both surfaces share the water type and height. */
  shore?: Uint8Array
  /** Older maps leave B unused. */
  waveMask?: boolean
  seaLevel?: number
  /** Signed distance to a water-crossing obstacle, encoded as distance + 0.25 in [0,1]. */
  contact?: Uint8Array
}

interface FieldOptions {
  /** Top of the actual liquid cell before the 1/8-block surface inset, or zero. */
  levelAt(x: number, z: number): number
  groundAt(x: number, z: number): number
  seaLevel?: number
  obstacles?: readonly WaterObstacle[]
}

export interface WaterFlow {
  x: number
  z: number
  strength: number
}

const NONE = 0xffffffff
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
const SEA = 255,
  RIVER = 170,
  POND = 85
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const smooth = (v: number) => {
  const x = clamp(v, 0, 1)
  return x * x * (3 - 2 * x)
}

/** Uniform potential flow around a circular obstruction, with a finite, slowing downstream wake.
 * Zero normal velocity at the solid surface. This is a visual field, not fluid gameplay physics. */
export function aroundObstacle(vx: number, vz: number, dx: number, dz: number, radius: number): [number, number] {
  const d = Math.hypot(dx, dz)
  if (d < radius) return [0, 0]
  const speed = Math.hypot(vx, vz)
  if (speed < 1e-5 || d < 1e-5 || radius <= 0) return [vx, vz]
  const nx = dx / d,
    nz = dz / d
  const radial = vx * nx + vz * nz
  const along = (dx * vx + dz * vz) / speed
  const across = Math.abs(dx * vz - dz * vx) / speed
  const reach = Math.max(0.6, radius * 2.8)
  const near = 1 - smooth((d - radius) / reach)
  const k = (radius / d) ** 2 * near
  const wake = along > radius ? Math.exp(-(along - radius) / (radius * 2.5 + 0.15)) * (1 - smooth(across / (radius + (along - radius) * 0.24))) : 0
  const slow = 1 - 0.88 * wake * near
  return [(vx + k * (vx - 2 * radial * nx)) * slow, (vz + k * (vz - 2 * radial * nz)) * slow]
}

/** Signed distance to the actual section used for the capillary ridge. */
export function obstacleDistance(rock: WaterObstacle, x: number, z: number): number {
  const outline = rock.outline
  if (!outline || outline.length < 3) return Math.hypot(x - rock.x, z - rock.z) - rock.radius
  let inside = false,
    d2 = Infinity
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[j]!,
      b = outline[i]!
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
    const dx = b.x - a.x,
      dz = b.z - a.z,
      len = dx * dx + dz * dz
    const t = len > 1e-10 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / len, 0, 1) : 0
    d2 = Math.min(d2, (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2)
  }
  return Math.sqrt(d2) * (inside ? -1 : 1)
}

const code = (k: WaterKind | null) => (k === 'sea' ? SEA : k === 'river' ? RIVER : k === 'pond' ? POND : 0)
function putVelocity(data: Uint8Array, o: number, vx: number, vz: number) {
  const len = Math.hypot(vx, vz)
  const inv = 1 / Math.max(1, len)
  data[o + 1] = Math.round(128 + vx * inv * 127)
  data[o + 2] = Math.round(128 + vz * inv * 127)
  data[o + 3] = Math.round(Math.min(1, len) * 255)
}

export function waterCharacter(sizeX: number, sizeZ: number, kindAt: (x: number, z: number) => WaterKind | null, options?: FieldOptions): WaterCharacter {
  const steps = waterCharacterSteps(sizeX, sizeZ, kindAt, options)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/** The same in small steps (a row of samples or a stone each), so that a whole island need not be worked out within one frame. */
export function* waterCharacterSteps(
  sizeX: number,
  sizeZ: number,
  kindAt: (x: number, z: number) => WaterKind | null,
  options?: FieldOptions,
): Generator<void, WaterCharacter> {
  const n = sizeX * sizeZ
  const kinds = new Uint8Array(n)
  const levels = new Uint8Array(n)
  const down = new Uint32Array(n).fill(NONE)
  const base = new Uint8Array(n * 4)
  const queue: number[] = []
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < sizeX && z < sizeZ
  const kind = (x: number, z: number) => (inside(x, z) ? kinds[x + z * sizeX]! : SEA)

  for (let z = 0; z < sizeZ; z++) {
    yield
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      kinds[i] = code(kindAt(x, z))
      levels[i] = options ? clamp(options.levelAt(x, z), 0, 255) : 0
    }
  }
  for (let z = 0; z < sizeZ; z++) {
    yield
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX,
        k = kinds[i]!
      base[i * 4 + 1] = base[i * 4 + 2] = 128
      if (k === POND) base[i * 4] = 255
      if (k === RIVER && SIDES.some(([dx, dz]) => kind(x + dx, z + dz) === SEA)) {
        down[i] = 0
        queue.push(i)
      }
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!,
      x = i % sizeX,
      z = (i - x) / sizeX
    for (const [dx, dz] of SIDES) {
      const j = x + dx + (z + dz) * sizeX
      if (!inside(x + dx, z + dz) || kinds[j] !== RIVER || down[j] !== NONE) continue
      down[j] = down[i]! + 1
      queue.push(j)
    }
  }
  // Only use connected cardinal neighbors; a channel across a strip of land no longer
  // pulls the direction through the bank. Include the upstream side to round bends.
  for (let z = 0; z < sizeZ; z++) {
    yield
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX,
        o = i * 4
      if (kinds[i] !== RIVER) continue
      if (down[i] === NONE) {
        base[o] = 255
        continue
      }
      let fx = 0,
        fz = 0
      for (const [dx, dz] of SIDES) {
        const k = kind(x + dx, z + dz)
        const d = k === SEA ? -1 : k === RIVER ? down[x + dx + (z + dz) * sizeX]! : NONE
        if (d === NONE) continue
        const w = Math.sign(down[i]! - d)
        fx += dx * w
        fz += dz * w
      }
      const len = Math.hypot(fx, fz)
      if (len > 1e-6) putVelocity(base, o, fx / len, fz / len)
    }
  }

  if (!options) return { sizeX, sizeZ, data: base }
  const shore = new Uint8Array(n * 4)
  for (let z = 0; z < sizeZ; z++) {
    yield
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX,
        o = i * 4
      let best = levels[i]! > 0 && kinds[i] ? i : -1
      if (best < 0) {
        const ground = options.groundAt(x, z)
        let distance = Infinity
        for (let dz = -2; dz <= 2; dz++)
          for (let dx = -2; dx <= 2; dx++) {
            if (!inside(x + dx, z + dz)) continue
            const j = x + dx + (z + dz) * sizeX
            if (!levels[j] || !kinds[j]) continue
            const h = Math.abs(ground - levels[j]!)
            if (h > 1.25) continue
            const d = dx * dx + dz * dz + 2 * h * h
            if (d < distance) {
              distance = d
              best = j
            }
          }
      }
      if (best >= 0) {
        shore[o] = levels[best]!
        // A dead end physically cut off from the sea behaves like a pond.
        shore[o + 1] = base[best * 4] === 255 ? POND : kinds[best]!
        shore[o + 2] = best === i ? 255 : 0
      }
    }
  }
  // Desktop quality: six samples per block. Cap at a 2048² map on large custom islands.
  const resolution = Math.max(1, Math.min(6, Math.floor(2048 / Math.max(sizeX, sizeZ))))
  const stride = sizeX * resolution,
    rows = sizeZ * resolution
  const data = new Uint8Array(stride * rows * 4)
  const contact = new Uint8Array(stride * rows).fill(255)
  const vx = new Float32Array(stride * rows),
    vz = new Float32Array(stride * rows)
  // Record an ambient sea drift only near obstacles; open sea keeps its existing swell.
  for (let z = 0; z < rows; z++) {
    yield
    for (let x = 0; x < stride; x++) {
      const cx = Math.floor(x / resolution),
        cz = Math.floor(z / resolution),
        i = x + z * stride
      const o = (cx + cz * sizeX) * 4
      data[i * 4] = base[o]!
      vx[i] = (base[o + 1]! - 128) / 127
      vz[i] = (base[o + 2]! - 128) / 127
    }
  }
  for (const rock of options.obstacles ?? []) {
    if (!(rock.radius > 0) || !Number.isFinite(rock.x + rock.z + rock.radius + rock.low + rock.high)) continue
    yield
    const reach = rock.radius + Math.max(0.75, rock.radius * 2.8)
    for (let z = Math.max(0, Math.floor((rock.z - reach) * resolution)); z < Math.min(rows, Math.ceil((rock.z + reach) * resolution)); z++)
      for (let x = Math.max(0, Math.floor((rock.x - reach) * resolution)); x < Math.min(stride, Math.ceil((rock.x + reach) * resolution)); x++) {
        const px = (x + 0.5) / resolution,
          pz = (z + 0.5) / resolution
        const dx = px - rock.x,
          dz = pz - rock.z,
          d = Math.hypot(dx, dz)
        if (d > reach) continue
        const j = Math.floor(px) + Math.floor(pz) * sizeX,
          level = levels[j]! - 0.125
        if (!kinds[j] || !levels[j] || level < rock.low || level > rock.high) continue
        const i = x + z * stride
        const distance = obstacleDistance(rock, px, pz)
        contact[i] = Math.min(contact[i]!, Math.round(clamp(distance + 0.25, 0, 1) * 255))
        if (kinds[j] === SEA) {
          const strength = 0.32 * (1 - smooth(distance / (reach - rock.radius)))
          if (Math.hypot(vx[i]!, vz[i]!) < strength) {
            vx[i] = 0.58 * strength
            vz[i] = 0.81 * strength
          }
        }
        const localRadius = rock.outline ? Math.min(rock.radius, Math.max(0.025, d - distance)) : rock.radius
        const v = distance < 0 ? [0, 0] : aroundObstacle(vx[i]!, vz[i]!, dx, dz, localRadius)
        vx[i] = v[0]!
        vz[i] = v[1]!
      }
  }
  for (let z = 0; z < rows; z++) {
    yield
    for (let x = 0; x < stride; x++) {
      const px = (x + 0.5) / resolution,
        pz = (z + 0.5) / resolution
      const cx = Math.floor(px),
        cz = Math.floor(pz),
        i = x + z * stride
      let fx = vx[i]!,
        fz = vz[i]!
      // Damp the component normal to a nearby dry bank, without damping the
      // tangential flow along it. In a one-cell channel the centre is unaffected.
      if (fx < 0 && kind(cx - 1, cz) === 0) fx *= smooth((px - cx) * 2)
      if (fx > 0 && kind(cx + 1, cz) === 0) fx *= smooth((cx + 1 - px) * 2)
      if (fz < 0 && kind(cx, cz - 1) === 0) fz *= smooth((pz - cz) * 2)
      if (fz > 0 && kind(cx, cz + 1) === 0) fz *= smooth((cz + 1 - pz) * 2)
      // Never let overlapping wakes reintroduce water velocity inside a solid.
      if (contact[i]! < 64) fx = fz = 0
      putVelocity(data, i * 4, fx, fz)
    }
  }
  return { sizeX, sizeZ, resolution, data, shore, contact, waveMask: true, seaLevel: options.seaLevel }
}

const sample = (m: WaterCharacter, x: number, z: number, channel: number) => {
  const res = m.resolution ?? 1,
    w = m.sizeX * res,
    h = m.sizeZ * res
  const px = clamp(x * res - 0.5, 0, w - 1),
    pz = clamp(z * res - 0.5, 0, h - 1)
  const ix = Math.floor(px),
    iz = Math.floor(pz),
    tx = px - ix,
    tz = pz - iz
  const ix1 = Math.min(w - 1, ix + 1),
    iz1 = Math.min(h - 1, iz + 1)
  const at = (a: number, b: number) => m.data[(a + b * w) * 4 + channel]!
  return (at(ix, iz) * (1 - tx) + at(ix1, iz) * tx) * (1 - tz) + (at(ix, iz1) * (1 - tx) + at(ix1, iz1) * tx) * tz
}

/** Same bilinear sample and signed velocity decoding as the water shader. */
export function sampleWaterFlow(m: WaterCharacter, x: number, z: number): WaterFlow {
  if (x < 0 || z < 0 || x >= m.sizeX || z >= m.sizeZ) return { x: 0, z: 0, strength: 0 }
  const fx = (sample(m, x, z, 1) - 128) / 127,
    fz = (sample(m, x, z, 2) - 128) / 127
  const len = Math.hypot(fx, fz)
  return len < 0.008 ? { x: 0, z: 0, strength: 0 } : { x: fx / len, z: fz / len, strength: Math.min(1, len, sample(m, x, z, 3) / 255) }
}

export const stillAt = (m: WaterCharacter, x: number, z: number) => sample(m, x + 0.5, z + 0.5, 0) / 255
export const flowAt = (m: WaterCharacter, x: number, z: number) => sampleWaterFlow(m, x + 0.5, z + 0.5)
