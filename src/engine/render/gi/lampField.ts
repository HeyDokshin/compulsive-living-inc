/**
 * Light of lamps bounced off what stands around them: the red wall by a floor lamp warms the floor
 * at its foot, a lantern on a house lights the grass, and the grass tints the wall above it.
 *
 * The same probes as the sun's bounce (`irradiance.ts`), kept apart from it: the sun's share is per
 * unit of sunlight and turns with the sun; this one holds the lamps' own light and changes only
 * where a lamp came on, went out or moved. A change recomputes the probes that can see what that
 * lamp lights (its reach plus a ray's reach) and leaves the rest as they were.
 *
 * Per probe: rgb = the light sent back by the surfaces its rays hit (each lit by every lamp it can
 * see, falling off like the lamps' real light), a = the share of it that came up from floors and
 * ground, so a floor is not lit by its own bounce.
 *
 * Pure (no three.js): baked in a worker, tested in Vitest.
 */
import { fillInvalid, sphereDirections, type GiBaker, type GiGrid, type GiVolume } from './irradiance'

/** Numbers per lamp: x, y, z (world blocks from the world's corner), r, g, b (colour × brightness), reach. */
export const LAMP_SIZE = 7

export interface LampParams {
  /** Blocks per probe across (x and z); up and down it is always one block. */
  cell: number
  /** Rays per probe, and how far (blocks) one looks for a lit surface. */
  rays: number
  reach: number
  /** Probe layers kept above the highest solid block. */
  above: number
  /** Stored bounce = real bounce / range (8 bits hold 0…1). */
  range: number
  /** How fast a lamp's light falls off with distance (as `render.lamps.decay`). */
  decay: number
}

/** A lamp set into the face of a thing (a lantern on a wall) still lights what is before it: this close to the lamp nothing hides it. */
const NEAR = 1.2
const LUMA = [0.2126, 0.7152, 0.0722] as const

export class LampField {
  /** Probes recomputed by the last update. */
  touched = 0
  private readonly grid: GiGrid
  private readonly dirs: Float32Array
  /** Per probe: 1 = in the open (not inside a block or a box). */
  private readonly open: Uint8Array
  /** What the open probes hold: bounce r, g, b and the part of it from below. */
  private readonly r: Float32Array
  private readonly g: Float32Array
  private readonly b: Float32Array
  private readonly low: Float32Array
  private readonly tint: [number, number, number] = [0, 0, 0]

  constructor(
    private readonly baker: GiBaker,
    private readonly p: LampParams,
  ) {
    const grid = (this.grid = baker.grid(p))
    const n = grid.nx * grid.ny * grid.nz
    this.dirs = sphereDirections(p.rays)
    this.open = new Uint8Array(n)
    this.r = new Float32Array(n)
    this.g = new Float32Array(n)
    this.b = new Float32Array(n)
    this.low = new Float32Array(n)
    const { cell, nx, ny, nz, y0 } = grid
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++)
          if (!baker.occAt(Math.floor((i + 0.5) * cell), y0 + j, Math.floor((k + 0.5) * cell))) this.open[i + j * nx + k * nx * ny] = 1
  }

  /**
   * The probes for these lamps (`count` of them, `LAMP_SIZE` numbers each). `dirty` lists where lamps
   * changed since the last update (x, y, z, reach per change: both where a lamp was and where it is
   * now): only probes that could see their light are computed again. null: all of them.
   */
  update(lamps: Float32Array, count: number, dirty: Float32Array | null, dirtyCount: number): GiVolume {
    const { cell, nx, ny, nz, y0 } = this.grid
    const { rays, reach } = this.p
    const { r, g, b, low, open, dirs, baker, tint } = this
    const height = baker.height
    const s = 2 / rays
    this.touched = 0
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const pi = i + j * nx + k * nx * ny
          if (!open[pi]) continue
          const px = (i + 0.5) * cell
          const py = y0 + j + 0.5
          const pz = (k + 0.5) * cell
          if (dirty && !near(dirty, dirtyCount, px, py, pz, reach + cell)) continue
          this.touched++
          let br = 0
          let bg = 0
          let bb = 0
          let below = 0
          for (let d = 0; d < (count > 0 ? rays : 0); d++) {
            const h = baker.march(px, py, pz, dirs[d * 3]!, dirs[d * 3 + 1]!, dirs[d * 3 + 2]!, reach)
            if (h.face < 0) continue
            const face = h.face
            const nX = face === 0 ? 1 : face === 1 ? -1 : 0
            const nY = face === 2 ? 1 : face === 3 ? -1 : 0
            const nZ = face === 4 ? 1 : face === 5 ? -1 : 0
            // just off the face, so the way to a lamp starts in the open
            const hx = h.x + nX * 0.01
            const hy = h.y + nY * 0.01
            const hz = h.z + nZ * 0.01
            if (hy >= height) continue
            baker.tint(h, tint)
            let lr = 0
            let lg = 0
            let lb = 0
            for (let l = 0; l < count; l++) {
              const o = l * LAMP_SIZE
              const dx = lamps[o]! - hx
              const dy = lamps[o + 1]! - hy
              const dz = lamps[o + 2]! - hz
              const far = lamps[o + 6]!
              const d2 = dx * dx + dy * dy + dz * dz
              if (d2 >= far * far) continue
              const dist = Math.sqrt(d2)
              const cos = dist > 1e-4 ? (nX * dx + nY * dy + nZ * dz) / dist : 0
              if (cos <= 0) continue
              if (dist > NEAR) {
                const v = baker.march(hx, hy, hz, dx / dist, dy / dist, dz / dist, dist)
                if (v.face >= 0 && Math.hypot(lamps[o]! - v.x, lamps[o + 1]! - v.y, lamps[o + 2]! - v.z) > NEAR) continue
              }
              const k2 = falloff(dist, far, this.p.decay) * cos
              lr += lamps[o + 3]! * k2
              lg += lamps[o + 4]! * k2
              lb += lamps[o + 5]! * k2
            }
            lr *= tint[0]
            lg *= tint[1]
            lb *= tint[2]
            br += lr
            bg += lg
            bb += lb
            if (face === 2) below += lr * LUMA[0] + lg * LUMA[1] + lb * LUMA[2]
          }
          const all = br * LUMA[0] + bg * LUMA[1] + bb * LUMA[2]
          // a hemisphere's worth of bounced light reaches a surface: about half the rays face it
          r[pi] = br * s
          g[pi] = bg * s
          b[pi] = bb * s
          low[pi] = all > 1e-6 ? below / all : 0
        }
    // probes inside things borrow from their open neighbours, anew each time
    const n = nx * ny * nz
    const chans = [r.slice(), g.slice(), b.slice(), low.slice()]
    fillInvalid(open.slice(), chans, nx, ny, nz)
    const data = new Uint8Array(n * 4)
    const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
    const range = this.p.range
    for (let i = 0; i < n; i++) {
      data[i * 4] = q(chans[0]![i]! / range)
      data[i * 4 + 1] = q(chans[1]![i]! / range)
      data[i * 4 + 2] = q(chans[2]![i]! / range)
      data[i * 4 + 3] = q(chans[3]![i]!)
    }
    return { data, nx, ny, nz, origin: [0, y0, 0], cell: [cell, 1, cell] }
  }
}

/** Is (x, y, z) within any change's reach plus `more` blocks? */
function near(dirty: Float32Array, n: number, x: number, y: number, z: number, more: number): boolean {
  for (let i = 0; i < n; i++) {
    const dx = dirty[i * 4]! - x
    const dy = dirty[i * 4 + 1]! - y
    const dz = dirty[i * 4 + 2]! - z
    const far = dirty[i * 4 + 3]! + more
    if (dx * dx + dy * dy + dz * dz <= far * far) return true
  }
  return false
}

/** A lamp's light at `dist` blocks: as three.js point lights fall off (`decay`, nothing at `reach`). */
export function falloff(dist: number, reach: number, decay: number): number {
  const edge = Math.max(0, 1 - (dist / reach) ** 4)
  return (edge * edge) / Math.max(dist ** decay, 0.01)
}

/** The field of one world, made anew when the world or the way it is baked changes (in the worker, or on the main thread without one). */
export class LampBaker {
  private baker: GiBaker | null = null
  private field: LampField | null = null
  private key = ''

  setWorld(baker: GiBaker): void {
    this.baker = baker
    this.field = null
  }

  bake(lamps: Float32Array, count: number, dirty: Float32Array | null, dirtyCount: number, p: LampParams): GiVolume {
    if (!this.baker) throw new Error('no world to bake')
    const key = `${p.cell}|${p.rays}|${p.reach}|${p.above}|${p.range}|${p.decay}`
    const fresh = !this.field || key !== this.key
    if (fresh) this.field = new LampField(this.baker, p)
    this.key = key
    return this.field!.update(lamps, count, fresh ? null : dirty, dirtyCount)
  }
}
