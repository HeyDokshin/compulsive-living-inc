import { DataTexture, LinearFilter, RepeatWrapping } from 'three'
import type { Entity } from '../types'
import type { VoxelWorld } from '../world/VoxelWorld'

// One channel per outdoor lamp. Each row stores the highest elevation encountered
// before that distance, so the ground behind a wall is dark but the roof can stay lit.
// A thing (a blocker: a house, a tree, a bench) is only known by the ground it takes and its height. It shades what
// is behind it, never itself: its walls stand somewhere inside that ground, and would all be "behind" its edge.
// And a lamp that hangs on a thing, or is one, is not shut in by it.
export const RAYS = 128,
  RINGS = 48
const footprintStart = (center: number, size: number) => Math.floor(center - size / 2 + 0.001)
const dx = Float32Array.from({ length: RAYS }, (_, i) => Math.cos((i * Math.PI * 2) / RAYS))
const dz = Float32Array.from({ length: RAYS }, (_, i) => Math.sin((i * Math.PI * 2) / RAYS))
/** The sine of how high something `up` over the lamp stands, `away` from it. */
const elevation = (up: number, away: number) => {
  const h = up - 0.08
  return h / Math.sqrt(away * away + h * h)
}
export class LampHorizon {
  readonly pixels = new Uint8Array(RAYS * RINGS * 4)
  readonly texture = new DataTexture(this.pixels, RAYS, RINGS)
  private readonly last = new Float32Array(16).fill(NaN)
  private readonly heights = new Map<number, number>()
  private readonly roofs = new Map<number, number>()
  /** Whose roof it is: the number of the blocker (from 1). */
  private readonly owners = new Map<number, number>()
  private revision = NaN
  private chunks?: VoxelWorld['chunks']
  constructor() {
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.wrapS = RepeatWrapping
  }
  invalidate() {
    this.revision = NaN
  }
  update(world: VoxelWorld, blockers: Iterable<Entity>, solid: (id: number) => boolean, lights: Float32Array, count: number) {
    if (count === 0) return false
    let key = world.sizeX * 4099 + world.sizeZ
    for (const chunk of world.chunks) key = (key * 31 + chunk.version) | 0
    // Include relocated houses even if the blocker component was not replaced.
    for (const { transform: t, blocker: b } of blockers) {
      if (!t || !b) continue
      const w = b.w ?? 1,
        d = b.d ?? 1
      key = Math.imul(key, 31) + footprintStart(t.x, w) * 173 + footprintStart(t.z, d) * 233 + w * 17 + d * 41
      key = (Math.imul(key, 31) + Math.round((t.y + (b.h ?? 3)) * 1024)) | 0
    }
    if (key !== this.revision || this.chunks !== world.chunks) {
      this.chunks = world.chunks
      this.revision = key
      this.last.fill(NaN)
      this.heights.clear()
      this.roofs.clear()
      this.owners.clear()
      let id = 0
      for (const { transform: t, blocker: b } of blockers) {
        if (!t || !b) continue
        id++
        const w = b.w ?? 1,
          d = b.d ?? 1,
          top = t.y + (b.h ?? 3),
          x0 = footprintStart(t.x, w),
          z0 = footprintStart(t.z, d)
        for (let i = Math.max(0, x0); i < Math.min(world.sizeX, x0 + w); i++)
          for (let j = Math.max(0, z0); j < Math.min(world.sizeZ, z0 + d); j++) {
            const k = i + j * world.sizeX
            if (top <= (this.roofs.get(k) ?? 0)) continue
            this.roofs.set(k, top)
            this.owners.set(k, id)
          }
      }
    }
    let changed = false
    for (let i = 0; i < count; i++) {
      const o = i * 4,
        x = lights[o]!,
        y = lights[o + 1]!,
        z = lights[o + 2]!,
        reach = lights[o + 3]!
      if (this.last[o] === x && this.last[o + 1] === y && this.last[o + 2] === z && this.last[o + 3] === reach) continue
      changed = true
      this.last.set(lights.subarray(o, o + 4), o)
      const lampU = Math.floor(x),
        lampV = Math.floor(z)
      const own = this.owners.get(lampU + lampV * world.sizeX) ?? 0
      for (let a = 0; a < RAYS; a++) {
        let highest = -1
        /** The thing the ray is in now, and how high it stands: it counts once the ray is out of it. */
        let inside = 0,
          behind = -1
        for (let j = 0; j < RINGS; j++) {
          const r = ((j + 0.5) * reach) / RINGS
          const u = Math.floor(x + r * dx[a]!),
            v = Math.floor(z + r * dz[a]!)
          if (u >= 0 && v >= 0 && u < world.sizeX && v < world.sizeZ && (u !== lampU || v !== lampV)) {
            const k = u + v * world.sizeX
            const thing = this.owners.get(k) ?? 0
            if (thing !== inside) {
              highest = Math.max(highest, behind)
              behind = -1
              inside = thing
            }
            let ground = this.heights.get(k)
            if (ground === undefined) {
              ground = world.surfaceY(u, v, solid)
              this.heights.set(k, ground)
            }
            highest = Math.max(highest, elevation(ground - y, r))
            if (thing !== 0 && thing !== own) behind = Math.max(behind, elevation(this.roofs.get(k)! - y, r))
          }
          this.pixels[(j * RAYS + a) * 4 + i] = Math.round(127.5 * (highest + 1))
        }
      }
    }
    if (changed) this.texture.needsUpdate = true
    return changed
  }
}
export const HORIZON_GLSL = `
uniform sampler2D uLampHorizon;
uniform float uLampOcclusion;
float outdoorVisibility(vec3 toLamp, float reach, int slot) {
 float r = length(toLamp.xz);
 if (uLampOcclusion <= 0.0 || r < 0.32) return 1.0;
 float a=atan(-toLamp.z,-toLamp.x)*0.15915494309+0.5/${RAYS}.0;
 float v=max(0.0,(r-0.18)/reach-0.5/${RINGS}.0);
 float horizon=texture2D(uLampHorizon,vec2(a,v))[slot]*2.0-1.0;
 float elevation=-toLamp.y/length(toLamp);
 return mix(1.0,smoothstep(-0.035,0.006,elevation-horizon),uLampOcclusion);
}`
