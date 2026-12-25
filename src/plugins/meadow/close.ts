/**
 * The fine grass: round where the camera looks, blades folded along a midrib with dry tips and small ones between them;
 * everywhere else the coarse copies the regions draw. Both hold the same places, and the shader shows a plant in one of
 * them: whichever side of the circle (`uClose`) it stands on. So nothing is worked out as the camera glides — only each
 * block of the way the plants within reach are put together anew.
 */
import type { PluginApi } from '@sdk'

type Three = PluginApi['render']['three']
type InstancedMesh = InstanceType<Three['InstancedMesh']>
type Geometry = NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>
type Material = ConstructorParameters<Three['InstancedMesh']>[1]

/** Plants within the circle and this much further are kept ready (blocks): the way the focus goes before they are picked again. */
const AHEAD = 1.5
/** Room for this many plants at first; it doubles as needed. */
const ROOM = 128

/** All the plants of one kind on the island, row by row from the least z: their matrices (16 numbers each) and tints (3). */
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
  places: Places
  geometry: Geometry
  material: Material
  mesh: InstancedMesh | null
}

export class CloseUp {
  private kinds: Fine[] = []
  private picked = new Int32Array(ROOM)
  private x = Infinity
  private z = Infinity
  private snow = -1

  constructor(private api: PluginApi) {}

  /** The kinds drawn fine; their geometries and materials stay the caller's. */
  set(kinds: ReadonlyArray<Omit<Fine, 'mesh'>>): void {
    this.clear()
    for (const k of kinds) this.kinds.push({ ...k, mesh: null })
  }

  /** Every frame: the plants round (x, z), `radius` blocks of them (0: none). */
  show(on: boolean, x: number, z: number, radius: number): void {
    const { ground } = this.api.render
    if (!on || radius <= 0) {
      for (const k of this.kinds) if (k.mesh) k.mesh.visible = false
      return
    }
    const snow = ground.snowVersion
    if (snow !== this.snow || Math.hypot(x - this.x, z - this.z) > AHEAD) {
      this.snow = snow
      this.x = x
      this.z = z
      for (const k of this.kinds) this.pick(k, radius + AHEAD)
    }
    for (const k of this.kinds) if (k.mesh) k.mesh.visible = k.mesh.count > 0
  }

  private pick(k: Fine, reach: number): void {
    let n = within(k.places, this.x, this.z, reach, this.picked)
    if (n > this.picked.length) {
      this.picked = new Int32Array(Math.max(n, this.picked.length * 2))
      n = within(k.places, this.x, this.z, reach, this.picked)
    }
    if (!k.mesh || k.mesh.instanceMatrix.count < n) this.make(k, n)
    const mesh = k.mesh!
    const to = mesh.instanceMatrix.array as Float32Array
    const tint = mesh.instanceColor!.array as Float32Array
    const { places } = k
    let d = 0
    for (let j = 0; j < n; j++) {
      const i = this.picked[j]!
      if (this.api.render.ground.snowBuries(places.at[i * 16 + 12]!, places.at[i * 16 + 14]!)) continue
      for (let a = 0; a < 16; a++) to[d * 16 + a] = places.at[i * 16 + a]!
      for (let a = 0; a < 3; a++) tint[d * 3 + a] = places.tint[i * 3 + a]!
      d++
    }
    mesh.count = d
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
  }

  private make(k: Fine, n: number): void {
    const T = this.api.render.three
    if (k.mesh) this.drop(k.mesh)
    let room = ROOM
    while (room < n) room *= 2
    const mesh = new T.InstancedMesh(k.geometry, k.material, room)
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(room * 3), 3)
    // (it is always where the camera looks)
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = true
    this.api.render.add(mesh)
    k.mesh = mesh
  }

  private drop(mesh: InstancedMesh): void {
    this.api.render.remove(mesh)
    mesh.dispose()
  }

  clear(): void {
    for (const k of this.kinds) if (k.mesh) this.drop(k.mesh)
    this.kinds.length = 0
    this.x = this.z = Infinity
  }
}
