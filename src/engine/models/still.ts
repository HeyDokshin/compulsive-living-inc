import { BufferAttribute, BufferGeometry, Mesh, type Group, type Material } from 'three'
import { leafShadow } from './leafMaterial'

/** A thing that stands where it is put (world units, radians: first leant back by `rotX`, then turned by `rotY`). */
export interface StillThing {
  model: string
  palette?: Record<string, string>
  x: number
  y: number
  z: number
  rotY?: number
  rotX?: number
  scale?: number
}

export interface StillPart {
  geo: BufferGeometry
  at: Omit<StillThing, 'model' | 'palette'>
  scale: number
}

/** One geometry of many, each where it stands. They draw with one material, so they have the same attributes. */
export function mergeStill(parts: readonly StillPart[]): BufferGeometry {
  const out = new BufferGeometry()
  let points = 0
  let corners = 0
  for (const p of parts) {
    points += p.geo.getAttribute('position').count
    corners += p.geo.index!.count
  }
  const index = new Uint32Array(corners)
  for (const name of Object.keys(parts[0]!.geo.attributes)) {
    const n = parts[0]!.geo.getAttribute(name).itemSize
    const data = new Float32Array(points * n)
    let o = 0
    for (const { geo, at, scale } of parts) {
      const a = geo.getAttribute(name)
      const moved = name === 'position'
      const turned = moved || name === 'normal'
      const k = moved ? scale : 1
      const c = Math.cos(at.rotY ?? 0)
      const s = Math.sin(at.rotY ?? 0)
      const cx = Math.cos(at.rotX ?? 0)
      const sx = Math.sin(at.rotX ?? 0)
      for (let i = 0; i < a.count; i++, o += n) {
        if (!turned) {
          for (let j = 0; j < n; j++) data[o + j] = a.getComponent(i, j)
          continue
        }
        const x = a.getX(i) * k
        const y = a.getY(i) * k
        const z = a.getZ(i) * k
        const y1 = y * cx - z * sx
        const z1 = y * sx + z * cx
        data[o] = x * c + z1 * s + (moved ? at.x : 0)
        data[o + 1] = y1 + (moved ? at.y : 0)
        data[o + 2] = -x * s + z1 * c + (moved ? at.z : 0)
      }
    }
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  let from = 0
  let o = 0
  for (const { geo } of parts) {
    const a = geo.index!
    for (let i = 0; i < a.count; i++) index[o++] = a.getX(i) + from
    from += geo.getAttribute('position').count
  }
  out.setIndex(new BufferAttribute(index, 1))
  out.computeBoundingSphere()
  return out
}

/** One see-through thing on its own: such are drawn far to near, so they can't be merged. */
export function sortedMesh(geometry: BufferGeometry, material: Material, at: StillPart['at'], scale: number): Mesh {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(at.x, at.y, at.z)
  mesh.rotation.set(at.rotX ?? 0, at.rotY ?? 0, 0, 'YXZ')
  mesh.scale.setScalar(scale * (at.scale ?? 1))
  mesh.receiveShadow = true
  return mesh
}

/** Put them into `group`, one mesh per material (each see-through one by itself); the geometries made go to `merged`. */
export function addStill(
  group: Group,
  things: readonly StillThing[],
  merged: BufferGeometry[],
  geometryOf: (t: StillThing, cb: (geo: BufferGeometry, scale: number, material: Material) => void) => void,
): void {
  const byMaterial = new Map<Material, StillPart[]>()
  for (const t of things)
    geometryOf(t, (geo, scale, material) => {
      if (material.transparent) {
        group.add(sortedMesh(geo, material, t, scale))
        return
      }
      const parts = byMaterial.get(material)
      const part = { geo, at: t, scale: scale * (t.scale ?? 1) }
      if (parts) parts.push(part)
      else byMaterial.set(material, [part])
    })
  for (const [material, parts] of byMaterial) {
    const geo = mergeStill(parts)
    merged.push(geo)
    const mesh = new Mesh(geo, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    const shadow = leafShadow(material)
    if (shadow) mesh.customDepthMaterial = shadow
    group.add(mesh)
  }
}
