/**
 * The fine grass: round where the camera looks, blades folded along a midrib with dry tips and small ones between them;
 * everywhere else the coarse copies the regions draw. Both hold the same places, and the shader shows a plant in one of
 * them: whichever side of the circle (`uClose`) it stands on. So nothing is worked out as the camera glides — only each
 * block of the way the plants within reach are put together anew.
 */
import type { PluginApi } from '@sdk'
import type { Plots } from './plots'

type Three = PluginApi['render']['three']
type InstancedMesh = InstanceType<Three['InstancedMesh']>
type Geometry = NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>
type Material = ConstructorParameters<Three['InstancedMesh']>[1]

/** Plants within the circle and this much further are kept ready (blocks): the way the focus goes before they are picked again. */
const AHEAD = 1
/** Room for this many plants at first; it doubles as needed. */
const ROOM = 128

/** All the plants of one kind in a plot (`plots.ts`), row by row from the least z: their matrices (16 numbers each) and tints (3). */
export interface Places {
  at: Float32Array
  tint: Float32Array
  count: number
}

/** The first plant (of `p`, in rows by whole z) whose row is not under `z`. */
export function firstFrom(p: Places, z: number): number {
  let lo = 0
  let hi = p.count
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (Math.floor(p.at[mid * 16 + 14]!) < z) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The indices of the plants within `reach` of (x, z), into `out`; returns how many there are (more than fit are only counted). */
export function within(p: Places, x: number, z: number, reach: number, out: Int32Array): number {
  let n = 0
  const last = z + reach
  for (let i = firstFrom(p, Math.floor(z - reach)); i < p.count; i++) {
    const pz = p.at[i * 16 + 14]!
    if (Math.floor(pz) > last) break
    if (Math.hypot(p.at[i * 16 + 12]! - x, pz - z) > reach) continue
    if (n < out.length) out[n] = i
    n++
  }
  return n
}

interface Fine {
  /** By the plot they stand in. */
  places: Array<Places | undefined>
  geometry: Geometry
  material: Material
  mesh: InstancedMesh | null
}

/** How the island is cut into plots. */
type Cut = Pick<Plots, 'side' | 'cols' | 'rows'>

export class CloseUp {
  private kinds = new Map<number, Fine>()
  private cut: Cut = { side: 1, cols: 0, rows: 0 }
  private picked = new Int32Array(ROOM)
  private x = Infinity
  private z = Infinity
  /** How far round there they were picked. */
  private reach = 0
  private snow = -1

  constructor(private api: PluginApi) {}

  /** The kinds drawn fine, by number; their geometries and materials stay the caller's. None of them stands anywhere yet. */
  set(kinds: ReadonlyMap<number, Pick<Fine, 'geometry' | 'material'>>, cut: Cut): void {
    this.clear()
    this.cut = cut
    for (const [k, { geometry, material }] of kinds) this.kinds.set(k, { places: [], geometry, material, mesh: null })
  }

  /** Where the plants of a kind stand in a plot (none: undefined). */
  put(kind: number, plot: number, places: Places | undefined): void {
    this.kinds.get(kind)!.places[plot] = places
    // (one out of sight of the close-up changes nothing in it)
    const { side, cols } = this.cut
    const x = (plot % cols) * side
    const z = Math.floor(plot / cols) * side
    const away = Math.max(x - this.x, this.x - x - side, z - this.z, this.z - z - side)
    if (away <= this.reach) this.x = this.z = Infinity
  }

  /** Every frame: the plants round (x, z), `radius` blocks of them (0: none). */
  show(on: boolean, x: number, z: number, radius: number): void {
    const { ground } = this.api.render
    if (!on || radius <= 0) {
      for (const k of this.kinds.values()) if (k.mesh) k.mesh.visible = false
      return
    }
    const snow = ground.snowVersion
    if (snow !== this.snow || Math.hypot(x - this.x, z - this.z) > AHEAD) {
      this.snow = snow
      this.x = x
      this.z = z
      this.reach = radius + AHEAD
      for (const k of this.kinds.values()) this.pick(k, this.reach)
    }
    for (const k of this.kinds.values()) if (k.mesh) k.mesh.visible = k.mesh.count > 0
  }

  private pick(k: Fine, reach: number): void {
    const { side, cols, rows } = this.cut
    let d = 0
    for (let r = Math.max(0, Math.floor((this.z - reach) / side)); r <= Math.min(rows - 1, Math.floor((this.z + reach) / side)); r++)
      for (let c = Math.max(0, Math.floor((this.x - reach) / side)); c <= Math.min(cols - 1, Math.floor((this.x + reach) / side)); c++) {
        const places = k.places[c + r * cols]
        if (places) d = this.add(k, places, reach, d)
      }
    if (!k.mesh) return
    k.mesh.count = d
    k.mesh.instanceMatrix.needsUpdate = true
    k.mesh.instanceColor!.needsUpdate = true
  }

  /** Those of a plot within reach, after the `d` there are; returns how many there are now. */
  private add(k: Fine, places: Places, reach: number, d: number): number {
    let n = within(places, this.x, this.z, reach, this.picked)
    if (!n) return d
    if (n > this.picked.length) {
      this.picked = new Int32Array(Math.max(n, this.picked.length * 2))
      n = within(places, this.x, this.z, reach, this.picked)
    }
    const mesh = this.room(k, d + n)
    const to = mesh.instanceMatrix.array as Float32Array
    const tint = mesh.instanceColor!.array as Float32Array
    for (let j = 0; j < n; j++) {
      const i = this.picked[j]!
      if (this.api.render.ground.snowBuries(places.at[i * 16 + 12]!, places.at[i * 16 + 14]!)) continue
      for (let a = 0; a < 16; a++) to[d * 16 + a] = places.at[i * 16 + a]!
      for (let a = 0; a < 3; a++) tint[d * 3 + a] = places.tint[i * 3 + a]!
      d++
    }
    return d
  }

  /** The kind's mesh, with room for `n` (what is in it stays). */
  private room(k: Fine, n: number): InstancedMesh {
    const old = k.mesh
    if (old && old.instanceMatrix.count >= n) return old
    const T = this.api.render.three
    let room = ROOM
    while (room < n) room *= 2
    const mesh = new T.InstancedMesh(k.geometry, k.material, room)
    mesh.name = 'plants'
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(room * 3), 3)
    // (it is always where the camera looks)
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = true
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array)
      mesh.instanceColor.array.set(old.instanceColor!.array)
      this.drop(old)
    }
    this.api.render.add(mesh)
    return (k.mesh = mesh)
  }

  private drop(mesh: InstancedMesh): void {
    this.api.render.remove(mesh)
    mesh.dispose()
  }

  clear(): void {
    for (const k of this.kinds.values()) if (k.mesh) this.drop(k.mesh)
    this.kinds.clear()
    this.x = this.z = Infinity
  }
}
